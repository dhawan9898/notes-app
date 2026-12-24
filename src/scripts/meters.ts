// Declarative progress UI. Pages mark up what they need with data attributes; this module fills them from the stores.
//   [data-item="KEY"]              gets data-done when the lesson/lab KEY is completed
//   [data-toggle="KEY"]            click toggles completion of KEY
//   [data-meter="lessons|labs|problems"] [data-prefix="a,b"]   progress of everything whose id starts with a prefix
//        children: [data-fill] (bar, scaleX), [data-ring-fg] (svg circle), [data-text] ("3/12" or "25%" with data-format="pct"), [data-n-done], [data-n-total]
//   [data-continue="all|TRACK|path"] [data-prefix]   link to the lesson to read next (within a track, or within the prefixes) ([data-continue-label], [data-continue-title]);
//        also filled when present: [data-continue-note] (minutes and how far the reader got), [data-continue-verb]; the link's data-tint becomes the topic's
//                                  "all" follows the reader's plan (settings.goal) while it has unread lessons; on a track page the module holding the next lesson opens
//   [data-plan-label] [data-plan-none] [data-plan-some]   the reader's plan name, and blocks shown when there is no plan / a plan
//   [data-expand-all]              button that opens or closes every <details class="module"> on the page
//   [data-week]                    the last seven days as bars of minutes read; [data-due] [data-due-list] [data-due-all]   problems marked for review
//   [data-stat="today-min|done|total|percent|streak|hours|solved|solved-total|labs-done"]   numbers
//   [data-status="PROBLEM-ID"]     gets data-state = solved | attempted | todo
//   [data-filter-status] / [data-filter-q] / [data-filterable] [data-search]   status and text filters on lists
//   [data-facet=NAME][data-value=V] chips filter [data-filterable] rows by their data-facet-NAME (labs: data-facet-env, data-facet-track)
import { progress, setDone, isDone, streak, totalMinutes, lastDays } from './lib/progress';
import { practice, status as problemStatus } from './lib/practice';
import { lessons, labs, problems, starts } from './lib/manifest';
import { goal, settings } from './lib/settings';
import { $, $$, esc, href } from './lib/ui';

const TINT: Record<string, string> = { c: 'c', dsa: 'dsa', linux: 'linux', networking: 'net' };

const startsWithAny = (id: string, prefixes: string[]) => prefixes.some((p) => id.startsWith(p));

function meter(el: HTMLElement) {
  const kind = el.dataset.meter!, prefixes = (el.dataset.prefix ?? '').split(',').filter((p) => p !== undefined);
  const wanted = (id: string) => !el.dataset.prefix || startsWithAny(id, prefixes);
  let ids: string[];
  if (kind === 'problems') ids = problems.filter((p) => wanted(p.i)).map((p) => p.i);
  else ids = (kind === 'labs' ? labs : lessons).filter((x) => wanted(x.i)).map((x) => x.i);
  const done = kind === 'problems' ? ids.filter((i) => problemStatus(i) === 'solved').length : ids.filter((i) => i in progress.get().done).length;
  const p = ids.length ? done / ids.length : 0;
  el.style.setProperty('--p', String(p)); el.dataset.complete = p >= 1 ? '1' : '0';
  $$('[data-fill]', el).forEach((f) => (f.style.transform = `scaleX(${p})`));
  $$('[data-ring-fg]', el).forEach((c) => { const len = 2 * Math.PI * Number(c.getAttribute('r')); c.style.strokeDasharray = String(len); c.style.strokeDashoffset = String(len * (1 - p)); });
  $$('[data-text]', el).forEach((t) => (t.textContent = t.dataset.format === 'pct' ? `${Math.round(p * 100)}%` : `${done}/${ids.length}`));
  $$('[data-n-done]', el).forEach((t) => (t.textContent = String(done)));
  $$('[data-n-total]', el).forEach((t) => (t.textContent = String(ids.length)));
}

function items() {
  const done = progress.get().done;
  $$('[data-item]').forEach((el) => el.toggleAttribute('data-done', el.dataset.item! in done));
  $$('[data-toggle]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.toggle! in done)));
}

/** The reader's plan from the Get started page, if any. */
function plan() {
  const g = goal(); if (!g) return undefined;
  return starts[`${g.area}:${g.level}`];
}

function continueLinks() {
  const p = progress.get(), pl = plan();
  $$<HTMLAnchorElement>('[data-continue]').forEach((a) => {
    const scope = a.dataset.continue!;
    let prefixes = (a.dataset.prefix ?? '').split(',').filter(Boolean), fromPlan = false;
    if (scope === 'all' && !prefixes.length && pl && lessons.some((l) => startsWithAny(l.i, pl.p) && !(l.i in p.done))) { prefixes = pl.p; fromPlan = true; }
    // in prefix order (a path can mix tracks), then lesson order inside each module
    const pool = prefixes.length ? prefixes.flatMap((pre) => lessons.filter((l) => l.i.startsWith(pre))) : lessons.filter((l) => scope === 'all' || l.r === scope);
    // the link is built from the lesson id: a stored path belongs to the device that wrote it (website or app)
    const last = p.last && !(p.last.id in p.done) ? pool.find((l) => l.i === p.last!.id) : undefined;
    const next = last ?? pool.find((l) => !(l.i in p.done));
    const label = $('[data-continue-label]', a), title = $('[data-continue-title]', a);
    a.hidden = false;
    if (next) {
      a.href = href(next.u);
      if (label) label.textContent = last ? 'Continue reading' : Object.keys(p.done).length ? (fromPlan ? 'Next in your plan' : 'Up next') : fromPlan ? 'Your first lesson' : 'Start here';
      if (title) title.textContent = next.t;
      a.classList.remove('all-done');
      const note = $('[data-continue-note]', a), verb = $('[data-continue-verb]', a), read = p.scroll[next.i] ?? 0;
      if (note) { a.dataset.tint = TINT[next.r]; note.textContent = last && read > 0.02 ? `${Math.round(read * 100)}% read, about ${Math.max(1, Math.round(next.m * (1 - read)))} min left` : `${next.m} min`; }
      if (verb) verb.textContent = last ? 'Resume' : 'Start';
      // track page: open the module that holds the next lesson so the reader sees where they are
      if (scope !== 'all' && scope !== 'path') $$('[data-item]').find((e) => e.dataset.item === next.i)?.closest('details')?.setAttribute('open', '');
    } else if (pool.length) { a.removeAttribute('href'); a.classList.add('all-done'); if (label) label.textContent = 'All done'; if (title) title.textContent = 'Revisit any lesson from the list'; }
    else a.hidden = true;
  });
}

function stats() {
  const p = progress.get(), validDone = lessons.filter((l) => l.i in p.done);
  const doneMin = validDone.reduce((a, l) => a + l.m, 0), left = lessons.filter((l) => !(l.i in p.done)).reduce((a, l) => a + l.m, 0);
  const solved = problems.filter((x) => problemStatus(x.i) === 'solved').length;
  const set = (k: string, v: string) => $$(`[data-stat="${k}"]`).forEach((e) => (e.textContent = v));
  set('done', String(validDone.length)); set('total', String(lessons.length)); set('percent', String(lessons.length ? Math.round((validDone.length / lessons.length) * 100) : 0));
  set('streak', String(streak(Object.values(practice.get().p).flatMap((r) => (r.solved ? [r.solved] : [])))));
  set('today-min', String(Math.round((lastDays(1)[0]?.seconds ?? 0) / 60)));
  set('hours', (totalMinutes() / 60).toFixed(1)); set('left', left >= 90 ? `${Math.round(left / 60)} h` : `${left} min`); set('read-min', String(doneMin));
  set('solved', String(solved)); set('solved-total', String(problems.length));
  set('labs-done', String(labs.filter((l) => l.i in p.done).length)); set('labs-total', String(labs.length));
  for (const df of ['Easy', 'Medium', 'Hard'] as const) set(`solved-${df.toLowerCase()}`, String(problems.filter((x) => x.df === df && problemStatus(x.i) === 'solved').length));
  $$('[data-overall]').forEach((e) => {
    const pct = lessons.length ? validDone.length / lessons.length : 0;
    $$('[data-ring-fg]', e).forEach((c) => { const len = 2 * Math.PI * Number(c.getAttribute('r')); c.style.strokeDasharray = String(len); c.style.strokeDashoffset = String(len * (1 - pct)); });
  });
}

function statuses() { $$('[data-status]').forEach((el) => (el.dataset.state = problemStatus(el.dataset.status!))); }

/** The last seven days, as bars relative to the longest of them (at least a quarter of an hour, so that one minute is not a full bar). */
function week() {
  const days = lastDays(7), top = Math.max(15 * 60, ...days.map((d) => d.seconds));
  $$('[data-week]').forEach((el) => {
    if (!el.children.length) el.innerHTML = days.map(() => '<li><span aria-hidden="true"><i></i></span><b></b></li>').join('');
    days.forEach((d, i) => {
      const li = el.children[i] as HTMLElement, min = Math.round(d.seconds / 60);
      li.querySelector('b')!.textContent = d.date.toLocaleDateString('en-US', { weekday: 'narrow' });
      li.setAttribute('aria-label', `${d.date.toLocaleDateString('en-US', { weekday: 'long' })}: ${min} min`); li.title = `${min} min`;
      li.querySelector('i')!.style.transform = `scaleY(${d.seconds / top})`;
    });
  });
}
/** Problems the reader marked "Review again", longest ago first. */
function due() {
  const box = $('[data-due]'); if (!box) return;
  const all = problems.filter((x) => problemStatus(x.i) === 'review').sort((a, b) => (practice.get().p[a.i].review ?? 0) - (practice.get().p[b.i].review ?? 0));
  box.hidden = !all.length;
  $('[data-due-all]', box)!.hidden = all.length <= 3;
  $('[data-due-list]', box)!.innerHTML = all.slice(0, 3).map((x) => `<a class="row prow" data-state="review" data-tint="${TINT[x.r]}" href="${esc(href(x.u))}"><span class="state" aria-hidden="true"></span><span class="row-main"><span class="row-text"><strong class="row-title">${esc(x.t)}</strong></span><span class="diff d-${x.df.toLowerCase()}">${x.df}</span></span></a>`).join('');
}

/* ---------- list filters ---------- */
const filter = { status: 'all', q: '' };
const facets: Record<string, string> = {};
function applyFilter() {
  const rows = $$('[data-filterable]');
  if (!rows.length) return;
  const done = progress.get().done;
  rows.forEach((row) => {
    const isDoneRow = (row.dataset.item ?? row.dataset.filterKey ?? '') in done;
    const facetOk = Object.entries(facets).every(([k, v]) => !v || row.getAttribute(`data-facet-${k}`) === v);
    row.hidden = !(facetOk && (filter.status === 'all' || (filter.status === 'done') === isDoneRow) && (!filter.q || (row.dataset.search || '').includes(filter.q)));
  });
  $$('[data-filter-group]').forEach((g) => (g.hidden = $$('[data-filterable]', g).every((r) => r.hidden)));
  const none = $('[data-filter-empty]'); if (none) none.hidden = rows.some((r) => !r.hidden);
}
function bindFilters() {
  $$('[data-filter-status]').forEach((b) => b.addEventListener('click', () => {
    filter.status = b.dataset.filterStatus!; $$('[data-filter-status]').forEach((x) => x.classList.toggle('on', x === b));
    if (filter.status !== 'all') $$<HTMLDetailsElement>('details.module').forEach((d) => (d.open = true));
    applyFilter();
  }));
  $$('[data-facet]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.facet!; facets[k] = b.dataset.value ?? '';
    $$(`[data-facet="${k}"]`).forEach((x) => x.classList.toggle('on', x === b)); applyFilter();
  }));
  const q = $<HTMLInputElement>('[data-filter-q]');
  q?.addEventListener('input', () => { filter.q = q.value.trim().toLowerCase(); applyFilter(); });
  // a link to an entry that the text filter hides clears the filter
  addEventListener('hashchange', () => { const t = document.getElementById(decodeURIComponent(location.hash.slice(1))); if (q && t?.hidden) { q.value = filter.q = ''; applyFilter(); t.scrollIntoView(); } });
}

function planBlocks() {
  const pl = plan();
  $$('[data-plan-label]').forEach((e) => (e.textContent = pl ? pl.label : ''));
  $$('[data-plan-none]').forEach((e) => (e.hidden = !!pl));
  $$('[data-plan-some]').forEach((e) => (e.hidden = !pl));
}

let waiting: ReturnType<typeof setTimeout> | undefined;
function render() { clearTimeout(waiting); waiting = undefined; items(); $$('[data-meter]').forEach(meter); continueLinks(); planBlocks(); stats(); week(); due(); statuses(); applyFilter(); }

/* ---------- expand / collapse every module on a track page ---------- */
$$('[data-expand-all]').forEach((b) => b.addEventListener('click', () => {
  const mods = $$<HTMLDetailsElement>('details.module'), open = !mods.every((d) => d.open);
  mods.forEach((d) => (d.open = open)); b.textContent = open ? 'Collapse all' : 'Expand all';
}));

document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-toggle]');
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const id = b.dataset.toggle!; setDone(id, !isDone(id));
}, true);

bindFilters(); render();
// reading position and time change on every frame of a scroll: those are drawn together, a few times a second at most
progress.subscribe((deferred) => { if (!deferred) render(); else waiting ??= setTimeout(render, 400); });
practice.subscribe(() => render()); settings.subscribe(() => render());
