// The C playground: the shared editor, a list of examples, Run with standard input, and the code kept in this browser.
import { createEditor } from './lib/editor';
import { showFailure, reload, APP_PART_MISSING } from './lib/failure';
import { playground as store, isWritten } from './lib/playground';
import { addVersions, same, type Version } from './lib/versions';
import { renderVersions } from './lib/versions-list';
import { showRun, runProgress, RUN_STAGES } from './lib/stages';
import { $, $$, toast, scrollBehavior } from './lib/ui';

type Example = { title: string; blurb: string; code: string; stdin: string };
const examples: Example[] = JSON.parse(document.getElementById('pg-data')!.textContent || '[]');
const root = $('[data-playground]')!;
const stdin = $<HTMLTextAreaElement>('[data-pg-stdin]')!, out = $('[data-pg-out]')!, status = $('[data-pg-status]')!, runBtn = $<HTMLButtonElement>('[data-pg-run]')!;
/** Marks the example in use. On a phone the examples are one scrolling row, so it is brought into view there. */
function mark(i: number) {
  $$('[data-ex]').forEach((b) => {
    const on = Number(b.dataset.ex) === i;
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    const row = b.closest('ul');
    if (on && row) row.scrollLeft += b.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - b.clientWidth) / 2;
  });
}

type Text = { code: string; stdin: string };
let known: Text;                                              // what this page last saw stored
const sameText = (a: Text, b: Text) => same(a.code, b.code) && a.stdin === b.stdin;
const isExample = (t: Text) => examples.some((e) => sameText(e, t));

/** Saves what is in the editor. What it replaces is kept when `why` is given, or when it was changed somewhere else. */
function save(why?: Version['why'], defer = false, example?: number) {
  const next = { code: ed.get(), stdin: stdin.value }, prev = known;
  known = next;
  return store.update((s) => {
    const old = { code: s.code, stdin: s.stdin };
    if (isWritten(s) && !sameText(old, next) && !isExample(old) && (why || !sameText(old, prev))) s.kept = addVersions(s.kept, [{ ts: s.ts ?? Date.now(), text: old.code, stdin: old.stdin, why: why ?? 'elsewhere' }]);
    s.code = next.code; s.stdin = next.stdin; s.ts = Date.now(); if (example !== undefined) s.example = example;
  }, { defer });
}
let dismissUndo: () => void = () => {};                        // the Undo message would cover the symbol keys while typing
const onInput = () => { dismissUndo(); dismissUndo = () => {}; save(undefined, true); };
const ed = createEditor(root, { symbols: $('.symbols'), onInput, onRun: () => runBtn.click() });

const s0 = store.get();
const first = isWritten(s0) ? { code: s0.code, stdin: s0.stdin } : { code: examples[0]?.code ?? '', stdin: examples[0]?.stdin ?? '' };
ed.set(first.code); stdin.value = first.stdin; mark(s0.example);
root.querySelector('[data-ed-ta]')?.setAttribute('aria-describedby', 'pg-ed-hint');
known = isWritten(s0) ? { code: s0.code, stdin: s0.stdin } : { code: ed.get(), stdin: stdin.value };
stdin.addEventListener('input', onInput);

/** Puts other code in the editor. The code it replaces is kept and can be put back. */
function swap(next: Text, why: Version['why'], message = '', example?: number) {
  const prev = { code: ed.get(), stdin: stdin.value }, prevExample = store.get().example;
  if (!sameText(prev, known)) save();
  ed.set(next.code); stdin.value = next.stdin; out.hidden = true;
  if (example !== undefined) mark(example);
  const saved = save(why, false, example);
  if (!saved) toast('Could not save: storage is full or blocked', undefined, 9000);
  else if (message && !sameText(prev, { code: ed.get(), stdin: stdin.value })) dismissUndo = toast(message, { label: 'Undo', run: () => { swap(prev, 'restored', '', prevExample); mark(prevExample); } }, 10000);
}
const load = (i: number) => { const e = examples[i]; if (e) swap(e, 'loaded', `Loaded "${e.title}"`, i); };
$$('[data-ex]').forEach((b) => b.addEventListener('click', () => load(Number(b.dataset.ex))));
$('[data-pg-reset]')!.addEventListener('click', () => load(store.get().example));

const keptBox = $('[data-pg-kept]')!;
const renderKept = () => renderVersions(keptBox, store.get().kept ?? [], (v) => swap({ code: v.text, stdin: v.stdin ?? '' }, 'restored', 'Restored an earlier version'));
renderKept(); store.subscribe(renderKept);

let active: { cancel: () => void } | null = null, starting = false;
runBtn.addEventListener('click', async () => {
  if (active) { active.cancel(); return; }
  if (starting) return;
  starting = true;
  store.flush();                                             // a program that freezes or crashes the page must not take the code with it
  let r: typeof import('./runner');
  try { r = await import('./runner'); }
  catch { starting = false; showFailure(out, 'Could not run', APP_PART_MISSING, reload); return; }
  if (r.isBusy()) { starting = false; return; }
  runBtn.classList.add('running'); runBtn.querySelector('span')!.textContent = 'Stop'; status.textContent = 'Starting…';
  showRun(out, RUN_STAGES, 'Starting…'); out.hidden = false; out.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
  try { const h = r.run(ed.get(), { stdin: stdin.value, onStatus: (m) => { status.textContent = m; runProgress(out, m); } }); active = h; r.renderResult(out, await h.promise); }
  catch (e) { if ((e as Error).message === 'Cancelled') out.hidden = true; else r.renderError(out, (e as Error).message, () => runBtn.click()); }
  finally { starting = false; active = null; runBtn.classList.remove('running'); runBtn.querySelector('span')!.textContent = 'Run'; status.textContent = ''; }
});
