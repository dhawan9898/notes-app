// The search box: instant results over the build-time index, kept offline. Used by the search sheet (every page) and the search page.
// Recent searches are stored on this device.
import { search, KIND_LABEL, type Entry } from './search';
import { createStore, isObj } from './store';
import { esc, href, base } from './ui';

const recent = createStore<{ q: string[] }>({ key: 'dn:recent-searches', version: 1, empty: () => ({ q: [] }), check: (d): d is { q: string[] } => isObj(d) && Array.isArray(d.q) && d.q.every((x) => typeof x === 'string') });
const TRACK: Record<string, string> = { c: 'C', dsa: 'DSA', linux: 'Linux', networking: 'Networking' };
let loading: Promise<Entry[]> | null = null;
let panels = 0;                                                             // for ids that stay unique
/** The index, or a rejection when it cannot be loaded (which is not the same as "nothing found"). The next call tries again. */
const load = () => (loading ??= fetch(href('/search-index.json')).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Entry[]>; }).catch((e) => { loading = null; throw e; }));

/** Runs the search panel inside `root`. `inUrl` keeps the query in the address (the search page). */
export function mountSearch(root: HTMLElement, { inUrl = false } = {}) {
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const input = $<HTMLInputElement>('[data-search-input]'), list = $('[data-results]'), hint = $('[data-search-hint]'), recentBox = $('[data-recent]'), suggest = $('[data-suggest]'), failed = $('[data-search-fail]'), count = $('[data-search-count]');
  // The focus stays in the box; the arrows move the "active" result, which the box points at (aria-activedescendant).
  const id = `search-results-${++panels}`;
  list.id = id; input.setAttribute('aria-controls', id);
  let active = -1;
  const options = () => Array.from(list.querySelectorAll<HTMLAnchorElement>('a'));
  function select(i: number) {
    const all = options();
    active = all.length ? (i + all.length) % all.length : -1;
    all.forEach((a, n) => a.setAttribute('aria-selected', String(n === active)));
    if (active < 0) input.removeAttribute('aria-activedescendant'); else input.setAttribute('aria-activedescendant', all[active].id);
  }
  /** Puts the results on the page, the first one active, and says how many there are. */
  function show(html: string) {
    list.innerHTML = html;
    const n = options().length;
    list.hidden = !n;
    select(0);
    const said = n ? `${n} ${n === 1 ? 'result' : 'results'}` : '';
    if (count.textContent !== said) count.textContent = said;
  }

  function renderRecent() {
    const q = recent.get().q;
    recentBox.hidden = !q.length || !!input.value.trim();
    recentBox.querySelector('ul')!.innerHTML = q.map((s) => `<li><button type="button" class="chip" data-r="${esc(s)}">${esc(s)}</button></li>`).join('');
  }
  async function run() {
    const q = input.value.trim();
    if (inUrl) history.replaceState(null, '', q ? `?q=${encodeURIComponent(q)}` : location.pathname);
    renderRecent();
    suggest.hidden = q.length > 0; failed.hidden = true;
    if (q.length < 2) { show(''); hint.hidden = false; hint.textContent = 'Type at least two letters.'; return; }
    let data: Entry[];
    try { data = await load(); }
    catch { if (input.value.trim() === q) { show(''); hint.hidden = true; failed.hidden = false; } return; }
    if (input.value.trim() !== q) return;                                  // the reader kept typing
    const res = search(data, q, 40);
    hint.hidden = res.length > 0; hint.textContent = res.length ? '' : `Nothing found for "${q}". Try fewer or different words.`;
    show(res.map((e, i) => `<li role="presentation"><a class="result" role="option" id="${id}-${i}" href="${esc(base() + e.u)}" data-k="${e.k}"><span class="result-kind k-${e.k}">${KIND_LABEL[e.k]}</span><span class="result-text"><strong>${esc(e.t)}</strong><span>${esc([e.r ? TRACK[e.r] : '', e.m, e.d, e.k === 'g' || e.k === 'a' || e.k === 'l' || e.k === 'b' ? (e.s ?? '') : ''].filter(Boolean).join(' · ').slice(0, 140))}</span></span></a></li>`).join(''));
  }
  list.addEventListener('click', (e) => { const a = (e.target as HTMLElement).closest('a'); const q = input.value.trim(); if (a && q.length >= 2) recent.update((s) => { s.q = [q, ...s.q.filter((x) => x !== q)].slice(0, 6); }); if (a) root.closest('dialog')?.close(); });    // a result can be on this very page
  root.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-r]'); if (b) { input.value = b.dataset.r!; void run(); input.focus(); } });
  $('[data-clear-recent]').addEventListener('click', () => { recent.reset(); renderRecent(); });
  $('[data-search-retry]').addEventListener('click', () => void run());
  input.addEventListener('input', () => void run());
  // Up and Down move through the results (round the ends), Enter opens the active one
  input.addEventListener('keydown', (e) => {
    if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const all = options();
    if (!all.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); select(active + (e.key === 'ArrowDown' ? 1 : -1)); all[active].scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); all[Math.max(active, 0)].click(); }
  });
  if (inUrl) input.value = new URLSearchParams(location.search).get('q') ?? '';
  load().catch(() => { /* shown when something is searched */ });
  void run();
}
