// Filters for the problem list: search, track, module, difficulty, status. The choice is kept for the session; ?track= and ?module= preselect.
import { practice, status } from './lib/practice';
import { $, $$ } from './lib/ui';

const rows = $$('[data-pr]');
const f = { q: '', track: '', diff: '', status: '', module: '', kind: '' };
const KEY = 'dn:practice-filters';
const empty = $('[data-pl-empty]')!, search = $<HTMLInputElement>('[data-pl-q]')!, moduleSel = $<HTMLSelectElement>('[data-pl-module]')!;
const total = $('[data-pl-total]')!, active = $('[data-pl-active]')!, label = $('[data-pl-label]')!;
// on phones the chips are folded behind the "Filters" button
const toggle = $('[data-pl-toggle]')!, panel = $('[data-pl-panel]')!;
/** The words on the chosen chip. */
const chosen = (attr: string, value: string) => $$(`[${attr}]`).find((b) => b.getAttribute(attr) === value)?.textContent ?? value;

/** Says above the list which filters are on and how many problems are left. */
function summarize(shown: number) {
  const names = [
    f.module || (f.track && chosen('data-pl-track', f.track)), f.diff,
    f.status && chosen('data-pl-status', f.status), f.kind && chosen('data-pl-kind', f.kind), f.q && `“${f.q}”`,
  ].filter(Boolean);
  total.textContent = String(shown);
  $('[data-pl-noun]')!.textContent = shown === 1 ? 'problem that goes' : 'problems that go';
  active.hidden = !names.length;
  const text = names.length ? `${names.join(' · ')} · ${shown} ${shown === 1 ? 'problem' : 'problems'} ·` : '';
  if (label.textContent !== text) label.textContent = text;
  const n = [f.track, f.module, f.diff, f.status, f.kind].filter(Boolean).length;
  $('[data-pl-count]')!.textContent = n ? ` (${n})` : '';
}

function apply() {
  let shown = 0;
  for (const r of rows) {
    const st = status(r.dataset.id!);
    const hit = (!f.q || r.dataset.search!.includes(f.q)) && (!f.track || r.dataset.track === f.track) && (!f.diff || r.dataset.diff === f.diff) && (!f.status || st === f.status) && (!f.module || r.dataset.module === f.module) && (!f.kind || r.dataset.kind === f.kind);
    r.hidden = !hit; if (hit) shown++;
  }
  empty.hidden = shown > 0;
  summarize(shown);
  // only offer modules of the chosen track
  Array.from(moduleSel.options).forEach((o) => { if (o.value) o.hidden = !!f.track && o.dataset.track !== f.track; });
  try { sessionStorage.setItem(KEY, JSON.stringify(f)); } catch { /* ignore */ }
}
function chips(attr: string, key: 'track' | 'diff' | 'status' | 'kind') {
  const all = $$(`[${attr}]`);
  const mark = () => all.forEach((b) => b.classList.toggle('on', b.getAttribute(attr) === f[key]));
  all.forEach((b) => b.addEventListener('click', () => { f[key] = b.getAttribute(attr)!; if (key === 'track' && moduleSel.selectedOptions[0]?.hidden) { f.module = ''; moduleSel.value = ''; } mark(); apply(); }));
  return mark;
}
const marks = [chips('data-pl-track', 'track'), chips('data-pl-diff', 'diff'), chips('data-pl-status', 'status'), chips('data-pl-kind', 'kind')];
search.addEventListener('input', () => { f.q = search.value.trim().toLowerCase(); apply(); });
moduleSel.addEventListener('change', () => { f.module = moduleSel.value; apply(); });
toggle.addEventListener('click', () => toggle.setAttribute('aria-expanded', String(panel.classList.toggle('open'))));
$('[data-pl-clear]')!.addEventListener('click', () => {
  Object.assign(f, { q: '', track: '', diff: '', status: '', module: '', kind: '' });
  search.value = ''; moduleSel.value = ''; marks.forEach((m) => m());
  if (location.search) history.replaceState(null, '', location.pathname);   // or a reload would filter again
  apply();
  search.focus({ preventScroll: true });                                     // the button that had the focus is gone
});

try { Object.assign(f, JSON.parse(sessionStorage.getItem(KEY) || '{}')); } catch { /* ignore */ }
const qs = new URLSearchParams(location.search);
if (qs.has('track') || qs.has('module')) { f.track = qs.get('track') ?? ''; f.module = qs.get('module') ?? ''; f.q = ''; f.diff = ''; f.status = ''; f.kind = ''; }
search.value = f.q; moduleSel.value = f.module; marks.forEach((m) => m());
// a filter hidden under "More filters" is in use: show it, so the reader can see why the list is short
const more = $<HTMLDetailsElement>('[data-pl-more]'); if (more && (f.status || f.kind || f.module)) more.open = true;
apply();
practice.subscribe(apply);
