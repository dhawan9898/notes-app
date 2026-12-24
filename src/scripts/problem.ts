// The problem page: code problems get a function-only editor with Run / Submit; questions get a notes box and self-assessment.
// Both share the frame: tabs, hints, solution, saved state, and the phone layout.
import { getDraft, setDraft, addSubmission, submissions, lastSubmission, versions, status, marks, setMarks, setSolved, setReview, practice, type Submission } from './lib/practice';
import { same, type Version } from './lib/versions';
import { renderVersions } from './lib/versions-list';
import { judge, assemble, countLines, codeLines, relocateDiagnostics, highlightC, type Judged, type RunLike } from './lib/judge';
import { createEditor } from './lib/editor';
import { showFailure, reload, APP_PART_MISSING } from './lib/failure';
import { watchKeyboard } from './lib/keyboard';
import { showRun, runProgress } from './lib/stages';
import { toast, go } from './lib/ui';
import { selectTab, arrowKeys } from './lib/tabs';

type Data = { id: string; kind: 'code' | 'question'; title: string; hints: string[]; next: string; nextTitle: string; lesson: string; prefix?: string; starter?: string; suffix?: string; solution?: string };
const root = document.querySelector<HTMLElement>('[data-problem]');
if (root) init(root);

function init(root: HTMLElement) {
  const data: Data = JSON.parse(document.getElementById('pp-data')!.textContent || '{}');
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const $$ = <T extends HTMLElement = HTMLElement>(s: string) => Array.from(root.querySelectorAll<T>(s));
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const isCode = data.kind === 'code';
  document.body.classList.add('pp-page');

  /* ---------------- phone layout: one pane at a time ---------------- */
  const grid = $('.pp-grid'), phone = matchMedia('(max-width: 900px)');
  const showPane = (name: string) => {
    grid.dataset.active = name;
    selectTab($$('[data-seg]'), (b) => b.dataset.seg === name);
    if (name === 'result') $('[data-pp-dot]')?.setAttribute('hidden', '');
    root.dataset.pane = name;
  };
  $$('[data-seg]').forEach((b) => b.addEventListener('click', () => showPane(b.dataset.seg!)));
  const reveal = (name: string) => { if (phone.matches) showPane(name); };
  showPane('desc');
  // the panes are tab panels only where the tabs are shown; on a wide screen they are all side by side
  const paneRoles = () => $$('.pp-pane[data-pane]').forEach((p) => {
    if (phone.matches) { p.setAttribute('role', 'tabpanel'); p.setAttribute('aria-labelledby', `pp-seg-${p.dataset.pane}`); }
    else { p.removeAttribute('role'); p.removeAttribute('aria-labelledby'); }
  });
  paneRoles(); phone.addEventListener('change', paneRoles);

  /* ---------------- description tabs ---------------- */
  const answerOpen = () => { root.toggleAttribute('data-answer', !isCode && currentTab === 'solution' && !$('[data-pp-sol]').hidden); };
  let currentTab = '';
  const tab = (name: string) => {
    currentTab = name;
    selectTab($$('[data-tab]'), (b) => b.dataset.tab === name);
    $$('[data-tabpane]').forEach((p) => (p.hidden = p.dataset.tabpane !== name));
    $('.pp-scroll').scrollTop = 0;
    answerOpen();
  };
  $$('[data-tab]').forEach((b) => b.addEventListener('click', () => tab(b.dataset.tab!)));
  $$('[role="tablist"]').forEach(arrowKeys);

  /* ---------------- saved label ---------------- */
  const savedLabel = $('[data-pp-saved]');
  let flashTimer: ReturnType<typeof setTimeout> | undefined, draftTimer: ReturnType<typeof setTimeout> | undefined;
  const flash = (msg: string) => { savedLabel.textContent = msg; savedLabel.classList.add('on'); clearTimeout(flashTimer); flashTimer = setTimeout(() => savedLabel.classList.remove('on'), 2200); };
  const statusEl = $('[data-pp-status]');

  const NOT_SAVED = 'Could not save (storage is full or blocked)';
  const unsaved = (what: string) => toast(`${what}, but NOT saved: storage is full or blocked`, undefined, 9000);

  /* ---------------- hints and solution ---------------- */
  let shown = 0;
  const hintList = $('[data-pp-hints]'), hintBtn = $<HTMLButtonElement>('[data-pp-hint-btn]');
  hintBtn?.addEventListener('click', () => {
    if (shown >= data.hints.length) return;
    const li = document.createElement('li'); li.innerHTML = data.hints[shown]; hintList.append(li); shown++;
    hintBtn.hidden = shown >= data.hints.length; hintBtn.textContent = `Show hint ${shown + 1} of ${data.hints.length}`;
  });
  $('[data-pp-sol-btn]').addEventListener('click', () => {
    if (isCode && data.solution) $('[data-pp-sol-code]').innerHTML = highlightC(data.solution);
    $('[data-pp-sol-gate]').hidden = true; $('[data-pp-sol]').hidden = false;
    answerOpen();
  });
  const refreshSolved = () => { $('[data-pp-solved]').hidden = status(data.id) !== 'solved'; };

  if (!isCode) { initQuestion(); } else { initCode(); }
  refreshSolved(); practice.subscribe(refreshSolved);

  /* ================================================================ question ================================================================ */
  function initQuestion() {
    const ta = $<HTMLTextAreaElement>('[data-notes]');
    ta.value = getDraft(data.id) ?? '';
    let known = getDraft(data.id);                       // what this page last saw stored
    const write = (why?: Version['why']) => { const ok = setDraft(data.id, ta.value, { known, why }); known = ta.value; return ok; };
    const flush = () => { draftTimer = undefined; flash(write() ? 'Saved' : NOT_SAVED); };
    ta.addEventListener('input', () => { clearTimeout(draftTimer); savedLabel.classList.remove('on'); draftTimer = setTimeout(flush, 700); });
    const save = () => { if (draftTimer) { clearTimeout(draftTimer); flush(); } };
    addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
    const keptBox = $('[data-q-kept]');
    const renderKept = () => renderVersions(keptBox, versions(data.id), (v) => { save(); ta.value = v.text; flash(write('restored') ? 'Restored' : NOT_SAVED); });
    renderKept(); practice.subscribe(renderKept);
    $('[data-q-got]').addEventListener('click', () => {
      save();
      if (!setSolved(data.id, true)) return unsaved('Marked as solved');
      toast('Marked as solved', data.next ? { label: 'Next problem →', run: () => go(data.next) } : undefined);
    });
    $('[data-q-review]').addEventListener('click', () => {
      save();
      const before = marks(data.id);
      const saved = setReview(data.id);
      tab('solution'); reveal('desc');
      if (!saved) return unsaved('Marked for review');
      toast('Marked for review', { label: 'Undo', run: () => setMarks(data.id, before) });
    });
    statusEl.textContent = '';
  }

  /* ================================================================ code ================================================================ */
  function initCode() {
    const prefix = data.prefix!, suffix = data.suffix!, starter = data.starter!;
    const prefixLines = countLines(prefix);
    const ed = createEditor(root, { symbols: root.querySelector('.symbols'), onInput: () => { dismissUndo(); dismissUndo = () => {}; clearTimeout(draftTimer); savedLabel.classList.remove('on'); draftTimer = setTimeout(saveDraft, 700); }, onRun: () => runBtn.click(), onSubmit: () => submitBtn.click(), onSave: () => saveDraft() });
    const code = () => ed.get();
    let dismissUndo: () => void = () => {};              // the Undo message would cover the symbol keys while typing
    let known = getDraft(data.id);                       // what this page last saw stored
    const write = (why?: Version['why']) => { const ok = setDraft(data.id, code(), { known, why, starter }); known = code(); return ok; };
    const saveDraft = () => { clearTimeout(draftTimer); draftTimer = undefined; flash(write() ? 'Saved' : NOT_SAVED); };

    ed.set(known ?? starter);
    root.querySelector('[data-ed-ta]')?.setAttribute('aria-describedby', 'pp-ed-hint');
    if (known !== undefined && !same(known, starter)) flash('Restored your saved code');
    /** Puts other code in the editor. The draft it replaces is kept (Submissions tab) and can be put back. */
    function swap(text: string, why: Version['why'], message = '') {
      const prev = code();
      if (draftTimer) saveDraft();
      ed.set(text);
      if (!write(why)) flash(NOT_SAVED); else if (message) flash(message);
      if (message && !same(prev, code())) dismissUndo = toast(message, { label: 'Undo', run: () => { swap(prev, 'restored'); flash('Your code is back'); } }, 10000);
    }
    addEventListener('pagehide', () => { if (draftTimer) saveDraft(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && draftTimer) saveDraft(); });

    const resetBtn = $<HTMLButtonElement>('[data-pp-reset]'), lastBtn = $<HTMLButtonElement>('[data-pp-last]');
    let resetTimer: ReturnType<typeof setTimeout> | undefined;
    resetBtn.addEventListener('click', () => {
      if (!resetBtn.classList.contains('armed')) {
        resetBtn.classList.add('armed'); resetBtn.textContent = 'Tap again to reset';
        resetTimer = setTimeout(() => { resetBtn.classList.remove('armed'); resetBtn.textContent = 'Reset'; }, 3000); return;
      }
      clearTimeout(resetTimer); resetBtn.classList.remove('armed'); resetBtn.textContent = 'Reset';
      swap(starter, 'reset', 'Reset to the starting code');
    });
    lastBtn.addEventListener('click', () => { const s = lastSubmission(data.id); if (s) swap(s.code, 'loaded', 'Loaded your last submission'); });

    /* ---------- run and submit ---------- */
    const runBtn = $<HTMLButtonElement>('[data-pp-run]'), submitBtn = $<HTMLButtonElement>('[data-pp-submit]');
    const resBox = $('[data-pp-res]'), resEmpty = $('[data-pp-res-empty]');
    let active: { cancel: () => void } | null = null, starting = false;
    const setBusy = (busy: boolean, label = '') => { runBtn.classList.toggle('running', busy); runBtn.querySelector('span')!.textContent = busy ? 'Stop' : 'Run'; submitBtn.disabled = busy; statusEl.textContent = label; };

    /** The program never ran: say why and offer another go. Nothing is recorded as a submission. */
    function couldNotRun(message: string, retry: Parameters<typeof showFailure>[3]) {
      reveal('result'); resEmpty.hidden = true;
      showFailure(resBox, 'Could not run', message, retry);
      if (phone.matches && grid.dataset.active !== 'result') $('[data-pp-dot]').hidden = false;
    }
    async function execute(submit: boolean) {
      if (active) { active.cancel(); return; }
      if (starting) return;
      const mine = code();
      if (!mine.trim()) { statusEl.textContent = 'The editor is empty'; return; }
      if (draftTimer) saveDraft();
      const since = Date.now();                        // as of `mine`: what is typed while the compiler loads is newer than it
      ed.markLine(null);
      starting = true;
      let runner: typeof import('./runner');
      try { runner = await import('./runner'); }
      catch { starting = false; couldNotRun(APP_PART_MISSING, reload); return; }
      if (runner.isBusy()) { starting = false; statusEl.textContent = 'Another program is running…'; return; }
      setBusy(true, 'Starting…'); reveal('result'); resEmpty.hidden = true; resBox.hidden = false; showRun(resBox, ['Compile', 'Link', 'Test'], submit ? 'Submitting…' : 'Running…');
      let result: RunLike | null = null, error = '', ms = 0;
      const t0 = performance.now();
      try {
        const h = runner.run(assemble(prefix, mine, suffix), { stdin: '', files: await runner.filesFor(), onStatus: (m) => { setBusy(true, m); runProgress(resBox, m); } });
        active = h; const r = await h.promise; result = r; ms = Math.round(r.timings?.run ?? performance.now() - t0);
      } catch (e) {
        error = (e as Error).message;
        if (error === 'Cancelled') { starting = false; active = null; setBusy(false); resBox.hidden = true; resEmpty.hidden = false; return; }
      }
      starting = false; active = null; setBusy(false);
      // only a program that ran too long is the code's verdict; anything else is the app's failure
      if (!result && !error.startsWith('Stopped:')) { couldNotRun(error, { label: 'Try again', run: () => void execute(submit) }); return; }
      const j = judge(result, error), lines = codeLines(mine);
      if (j.verdict === 'Compile Error') j.message = relocateDiagnostics(j.message, prefixLines, lines);
      let stored: boolean | undefined;
      if (submit) {
        stored = addSubmission(data.id, { verdict: j.verdict, passed: j.passed, total: j.total, ms, code: mine }, since);
        if (getDraft(data.id) === mine) known = mine;   // else the draft is newer, or from another tab: not seen by this page
        const what = j.verdict === 'Accepted' ? 'Accepted' : 'Submitted';
        if (stored) flash(`${what}: code saved`); else { flash(NOT_SAVED); unsaved(what); }
      }
      // the first error that points into the reader's code, else the first place that does
      const at = j.verdict === 'Compile Error' ? j.message.replace(/\x1b\[[0-9;]*m/g, '').match(/^line (\d+), col (\d+): (?:fatal )?error/m) ?? j.message.match(/\bline (\d+), col (\d+)/) : null;
      const bad = at ? { line: Number(at[1]), col: Number(at[2]), code: mine } : null;
      render(j, ms, result?.diagnostics ? relocateDiagnostics(result.diagnostics, prefixLines, lines) : '', stored, bad);
      if (bad && code() === mine) ed.markLine(bad.line);
      if (phone.matches && grid.dataset.active !== 'result') $('[data-pp-dot]').hidden = false;
    }
    runBtn.addEventListener('click', () => execute(false));
    submitBtn.addEventListener('click', () => execute(true));

    const firstBad = (j: Judged) => Math.max(0, j.cases.findIndex((c) => !c.ok));
    /** `stored` is undefined for Run, and false when a submission could not be saved. */
    function render(j: Judged, ms: number, warnings: string, stored?: boolean, bad?: { line: number; col: number; code: string } | null) {
      resEmpty.hidden = true; resBox.hidden = false;
      const ok = j.verdict === 'Accepted';
      const sub = j.verdict === 'Compile Error' ? 'The code did not compile.'
        : j.verdict === 'Time Limit Exceeded' ? 'The program ran for more than 20 seconds. An infinite loop?'
        : j.verdict === 'Runtime Error' ? `Stopped early: ${j.passed} of ${j.total || '?'} tests passed before the crash.`
        : `${j.passed} / ${j.total} tests passed`;
      let html = `<div class="verdict ${ok ? 'ok' : 'bad'}"><div><strong>${j.verdict}</strong><span>${esc(sub)}${ms && j.verdict !== 'Compile Error' ? ` · ${ms} ms` : ''}</span></div>${stored === undefined ? '' : `<em>${stored ? 'Saved' : 'Not saved'}</em>`}</div>`;
      if (ok) html += `<div class="next-row">${data.next ? `<a class="btn primary" href="${data.next}">Next: ${esc(data.nextTitle)} →</a>` : ''}<a class="btn" href="${data.lesson}">Back to the module</a></div>`;
      if (j.verdict === 'Compile Error') html += `${bad ? `<div class="next-row"><button type="button" class="btn" data-pp-goto>Go to line ${bad.line}</button></div>` : ''}<pre class="out err">${esc(j.message.replace(/\x1b\[[0-9;]*m/g, ''))}</pre>`;
      else {
        if (j.cases.length) html += `<div class="cases" role="tablist" aria-label="Test cases">${j.cases.map((c, i) => `<button type="button" role="tab" class="case ${c.ok ? 'ok' : 'bad'}${i === firstBad(j) ? ' on' : ''}" style="--i:${Math.min(i, 12)}" data-case="${i}" id="pp-case-tab-${i}" aria-controls="pp-case" tabindex="${i === firstBad(j) ? 0 : -1}" aria-selected="${i === firstBad(j)}" aria-label="Case ${i + 1}, ${c.ok ? 'passed' : 'failed'}"><i></i>${i + 1}</button>`).join('')}</div><div class="case-detail" id="pp-case" role="tabpanel" tabindex="0" data-pp-case></div>`;
        if (j.message) html += `<div class="sec"><span class="label">${j.verdict === 'Runtime Error' ? 'Error' : 'Standard error'}</span><pre class="out err">${esc(j.message)}</pre></div>`;
        if (j.stdout) html += `<div class="sec"><div class="sec-head"><span class="label">Your output</span><button type="button" class="mini" data-pp-copy>Copy</button></div><pre class="out">${esc(j.stdout)}</pre></div>`;
        const w = warnings.replace(/\x1b\[[0-9;]*m/g, '').trim();
        if (w) html += `<div class="sec"><span class="label">Compiler warnings</span><pre class="out warn">${esc(w)}</pre></div>`;
      }
      resBox.innerHTML = html;
      const lamps = resBox.querySelector<HTMLElement>('.cases'); if (lamps) arrowKeys(lamps);
      resBox.querySelector('[data-pp-goto]')?.addEventListener('click', () => {
        reveal('work');
        ed.goTo(bad!.line, bad!.col);
        if (code() === bad!.code) ed.markLine(bad!.line);                    // after an edit the line may be another one
      });
      const copyBtn = resBox.querySelector<HTMLButtonElement>('[data-pp-copy]');
      copyBtn?.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(j.stdout); copyBtn.textContent = 'Copied'; }
        catch { copyBtn.textContent = 'Could not copy'; }
        setTimeout(() => (copyBtn.textContent = 'Copy'), 1800);
      });
      const detail = resBox.querySelector<HTMLElement>('[data-pp-case]');
      const show = (i: number) => {
        const c = j.cases[i]; if (!c || !detail) return;
        selectTab(Array.from(resBox.querySelectorAll<HTMLElement>('[data-case]')), (b) => Number(b.dataset.case) === i);
        detail.setAttribute('aria-labelledby', `pp-case-tab-${i}`);
        detail.innerHTML = `<dl><dt>Test</dt><dd><code>${esc(c.label.trim())}</code></dd>` + (c.ok
          ? `<dt>Result</dt><dd>${c.got !== undefined ? `<code>${esc(c.got)}</code> as expected` : 'passed'}</dd>`
          : c.expected !== undefined ? `<dt>Expected</dt><dd><code>${esc(c.expected)}</code></dd><dt>Your result</dt><dd><code class="bad">${esc(c.got ?? '')}</code></dd>` : `<dt>Problem</dt><dd>${esc(c.line.replace(/^FAIL /, ''))}</dd>`) + '</dl>';
      };
      resBox.querySelectorAll<HTMLElement>('[data-case]').forEach((b) => b.addEventListener('click', () => show(Number(b.dataset.case))));
      if (j.cases.length) show(firstBad(j));
      resBox.parentElement!.scrollTop = 0;
    }

    /* ---------- submissions tab ---------- */
    const fmtDate = (ts: number) => new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    function renderSubs() {
      const subs = submissions(data.id), list = $('[data-pp-subs]');
      $('[data-pp-subs-empty]').hidden = subs.length > 0;
      const count = $('[data-pp-subcount]'); count.hidden = !subs.length; count.textContent = String(subs.length);
      lastBtn.hidden = !subs.length;
      list.innerHTML = subs.map((s: Submission, i: number) => `<li class="${s.verdict === 'Accepted' ? 'ok' : 'bad'}"><div><strong>${esc(String(s.verdict))}</strong><span>${Number(s.passed)}/${Number(s.total)} tests · ${Number(s.ms)} ms · ${fmtDate(s.ts)}</span></div><button type="button" class="mini" data-load="${i}">Load</button></li>`).join('');
      list.querySelectorAll<HTMLElement>('[data-load]').forEach((b) => b.addEventListener('click', () => {
        const s = subs[Number(b.dataset.load)]; if (!s) return;
        swap(s.code, 'loaded', 'Loaded a previous submission'); reveal('work'); ed.focus();
      }));
      renderVersions($('[data-pp-kept]'), versions(data.id), (v) => { swap(v.text, 'restored', 'Restored an earlier version'); reveal('work'); ed.focus(); });
    }
    renderSubs(); practice.subscribe(renderSubs);
    // back from the back/forward cache with nothing typed since: show what is stored now
    addEventListener('pageshow', (e) => { const now = getDraft(data.id); if (e.persisted && !draftTimer && now !== undefined && now !== known) { known = now; ed.set(now); } });
  }

  watchKeyboard(root, phone);
}
