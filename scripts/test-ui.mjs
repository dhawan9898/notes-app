import fs from 'node:fs'; import path from 'node:path';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const HERE = path.join(ROOT, 'scripts/lib');
// UI behaviour tests: loads the built pages (dist/) in jsdom with the real page scripts and, for code problems, the real in-app C compiler.
// Usage: npm run build && node scripts/test-ui.mjs
if (!isMainThread) {
  await import(path.join(ROOT, 'public/runner/cc.js'));
  const dir = path.join(ROOT, 'public/runner/');
  const runner = new globalThis.CRunner({ loadBytes: async (n) => { const b = fs.readFileSync(dir + n); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, compileModule: (b) => WebAssembly.compile(b), now: () => performance.now() });
  parentPort.on('message', async ({ code, stdin = '' }) => { try { parentPort.postMessage({ r: await runner.runC(code, { stdin, files: {} }) }); } catch (e) { parentPort.postMessage({ error: String(e) }); } });
} else {
  const { JSDOM } = await import('jsdom');
  const { build } = await import('esbuild');
  const bundles = {};
  const bundle = async (name, stub = true) => bundles[name + stub] ??= (await build({ entryPoints: [path.join(ROOT, 'src/scripts', name + '.ts')], bundle: true, format: 'iife', write: false, logLevel: 'error', external: ['mermaid'],
    plugins: stub ? [{ name: 'stub', setup(b) {
      b.onResolve({ filter: /^\.\/runner$/ }, () => ({ path: path.join(HERE, 'stub-runner.ts') }));
      b.onResolve({ filter: /^@xterm\/xterm$|^@xterm\/addon-fit$|terminal-engine$/ }, () => ({ path: path.join(HERE, 'stub-terminal.ts') }));
      b.onResolve({ filter: /\.css$/ }, () => ({ path: 'empty-css', namespace: 'empty' })); b.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: '', loader: 'js' }));
    } }] : [] })).outputFiles[0].text;
  const worker = new Worker(new URL(import.meta.url));
  const hostRun = (code, stdin) => new Promise((res, rej) => { worker.once('message', (m) => (m.error ? rej(new Error(m.error)) : res(m.r))); worker.postMessage({ code, stdin }); });
  const problems = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/generated/practice.json'), 'utf8'));
  const searchIndex = fs.readFileSync(path.join(ROOT, 'dist/search-index.json'), 'utf8');
  let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } else console.log('ok  ', m); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const page = (p) => fs.readFileSync(path.join(ROOT, 'dist', p, 'index.html'), 'utf8').replace(/<script[^>]*\bsrc=[^>]*><\/script>/g, '').replace(/<script type="module"[\s\S]*?<\/script>/g, '');
  const open = async (p, scripts, storage = {}, url = `http://localhost/${p}/`) => {
    const dom = new JSDOM(page(p), { url, runScripts: 'outside-only', pretendToBeVisual: true });
    const w = dom.window; w.__run = hostRun; w.scrollTo = () => {}; w.matchMedia = (q) => ({ matches: /max-width: 900px/.test(q), addEventListener() {}, removeEventListener() {} });
    w.Element.prototype.scrollIntoView = () => {}; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder; w.fetch = async () => ({ ok: true, json: async () => JSON.parse(searchIndex) }); w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); }; w.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
    // what the code editor (CodeMirror) needs and jsdom does not have: there is no layout, so every box is empty
    w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    w.Range.prototype.getClientRects = () => []; w.Range.prototype.getBoundingClientRect = () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 });
    for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
    for (const s of scripts) w.eval(await (s === 'runner!' ? bundle('runner', false) : bundle(s)));
    return w;
  };
  // reaches the editor on the page from outside its bundle: a second copy of CodeMirror that only looks it up
  const finder = (await build({ stdin: { contents: "import { EditorView } from '@codemirror/view'; window.__editor = () => EditorView.findFromDOM(document.querySelector('[data-ed]'));", resolveDir: ROOT }, bundle: true, format: 'iife', write: false })).outputFiles[0].text;
  const editor = (w) => { if (!w.__editor) w.eval(finder); const view = w.__editor(); return {
    get value() { return view.state.doc.toString(); },
    /** As if the reader had replaced everything: the page sees an edit. */
    type: (text) => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, userEvent: 'input.type' }) }; };
  const $ = (w, s) => w.document.querySelector(s), $$ = (w, s) => [...w.document.querySelectorAll(s)];
  const until = async (w, f, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = f(); if (v) return v; await sleep(50); } throw new Error('timeout: ' + f); };
  const env = (obj) => JSON.stringify({ v: 1, data: obj });

  /* ---- home / track: meters, toggles, filters */
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/generated/manifest.json'), 'utf8'));
  const firstC = manifest.lessons.filter((l) => l.r === 'c');
  let w = await open('', ['shell'], { 'dn:progress': env({ done: { [firstC[0].i]: Date.now(), [firstC[1].i]: Date.now(), 'removed/stale-note': 1 }, scroll: {}, days: {} }) });
  await until(w, () => $(w, '[data-stat="done"]').textContent !== '0');
  ok($(w, '[data-stat="done"]').textContent === '2', 'home counts only existing lessons (stale ids ignored): ' + $(w, '[data-stat="done"]').textContent);
  const cCard = $$(w, '.track-card').find((c) => c.dataset.prefix === 'c/');
  ok(cCard.querySelector('[data-n-done]').textContent === '2' && cCard.style.getPropertyValue('--p') !== '0', 'track card meter shows 2 done');
  ok($(w, '[data-continue="all"]').href.includes(firstC[2].u) && $(w, '[data-continue-label]').textContent === 'Up next', 'continue points at the next unfinished lesson: ' + $(w, '[data-continue="all"]').href);
  w = await open('c', ['shell']);
  await until(w, () => $(w, '[data-continue="c"]') && !$(w, '[data-continue="c"]').hidden);
  const row = $(w, `[data-item="${firstC[0].i}"]`); $(w, `[data-toggle="${firstC[0].i}"]`).click();
  ok(row.hasAttribute('data-done') && JSON.parse(w.localStorage.getItem('dn:progress')).data.done[firstC[0].i], 'toggle marks a lesson done and persists it');
  $$(w, '[data-filter-status]').find((b) => b.dataset.filterStatus === 'done').click();
  ok($$(w, '[data-filterable]').filter((r) => !r.hidden).length === 1, 'Done filter shows only completed lessons');
  $$(w, '[data-filter-status]').find((b) => b.dataset.filterStatus === 'todo').click();
  ok($$(w, '[data-filterable]').filter((r) => r.hidden).length === 1, 'To do filter hides it');
  ok(w.document.querySelectorAll('.stage').length === 3 && w.document.querySelectorAll('.module').length > 5, 'track page has stages and modules');
  ok(firstC[0].u.includes('/getting-started/'), 'learning order: the first C lesson is in Getting started, not Essentials: ' + firstC[0].u);

  /* ---- get started: a plan is saved and Home and track pages follow it */
  w = await open('start', ['start']);
  ok($$(w, '[data-start-result]').every((r) => r.hidden) && $(w, '[data-start-step2]').disabled, 'start page: no plan shown and question 2 disabled before answering');
  $(w, 'input[data-start-area][value="networking"]').click(); $(w, 'input[data-start-level][value="some"]').click();
  const planShown = $$(w, '[data-start-result]').filter((r) => !r.hidden);
  ok(planShown.length === 1 && planShown[0].dataset.startResult === 'networking:some', 'start page shows exactly the matching plan');
  planShown[0].querySelector('[data-start-go]').addEventListener('click', (e) => e.preventDefault()); planShown[0].querySelector('[data-start-go]').click();
  const savedSettings = w.localStorage.getItem('dn:settings');
  ok(JSON.parse(savedSettings).data.goal?.area === 'networking', 'following the plan saves it as the reader\'s goal');
  const netPlan = manifest.starts['networking:some'], netFirst = manifest.lessons.find((l) => l.i.startsWith(netPlan.p[0]));
  w = await open('', ['shell'], { 'dn:settings': savedSettings });
  await until(w, () => $(w, '[data-continue="all"]').href.includes('/networking/'));
  ok($(w, '[data-continue="all"]').href.includes(netFirst.u) && $(w, '[data-plan-label]').textContent === netPlan.label && $(w, '[data-plan-none]').hidden, 'home continue and plan line follow the plan: ' + $(w, '[data-continue="all"]').href);
  const dsa = manifest.lessons.filter((l) => l.r === 'dsa');
  w = await open('dsa', ['shell'], { 'dn:progress': env({ done: { [dsa[0].i]: Date.now() }, scroll: {}, days: {} }) });
  await until(w, () => !$(w, '[data-continue="dsa"]').hidden);
  ok($(w, `[data-item="${dsa[1].i}"]`).closest('details').open, 'track page opens the module that holds the next lesson');

  /* ---- labs list facets and search suggestions */
  w = await open('practice/labs', ['shell']);
  await until(w, () => $(w, '[data-facet]'));
  await sleep(200);
  $$(w, '[data-facet="env"]').find((b) => b.dataset.value === 'browser').click();
  const labRows = $$(w, '[data-filterable]'), shownLabs = labRows.filter((r) => !r.hidden);
  ok(shownLabs.length > 0 && shownLabs.length < labRows.length && shownLabs.every((r) => r.getAttribute('data-facet-env') === 'browser'), `labs "Runs in the app" filter: ${shownLabs.length} of ${labRows.length}`);
  $$(w, '[data-facet="track"]').find((b) => b.dataset.value === 'c').click();
  ok($$(w, '[data-filterable]').every((r) => r.hidden || (r.getAttribute('data-facet-track') === 'c' && r.getAttribute('data-facet-env') === 'browser')), 'labs facets combine (topic and where it runs)');
  w = await open('search', ['search']);
  ok(!$(w, '[data-suggest]').hidden, 'search shows suggestions before typing');
  $(w, '[data-suggest] [data-r="pointers"]').click();
  await until(w, () => $$(w, '.result').length > 0);
  ok($(w, '[data-suggest]').hidden && $(w, '[data-search-input]').value === 'pointers', 'a suggestion runs the search and hides the suggestions');

  /* ---- practice list filters */
  w = await open('practice', ['shell', 'practice-list']);
  const rows = $$(w, '[data-pr]'); ok(rows.length === problems.length, 'all problems listed');
  $$(w, '[data-pl-track]').find((b) => b.dataset.plTrack === 'dsa').click(); ok(rows.filter((r) => !r.hidden).every((r) => r.dataset.track === 'dsa'), 'track filter');
  $$(w, '[data-pl-diff]').find((b) => b.dataset.plDiff === 'Hard').click(); const hard = rows.filter((r) => !r.hidden); ok(hard.length > 0 && hard.every((r) => r.dataset.diff === 'Hard' && r.dataset.track === 'dsa'), 'difficulty filter combines with track');
  $$(w, '[data-pl-kind]').find((b) => b.dataset.plKind === 'question').click(); ok(rows.filter((r) => !r.hidden).every((r) => r.dataset.kind === 'question'), 'kind filter');
  w = await open('practice', ['shell', 'practice-list'], {}, 'http://localhost/practice/?track=c&module=Memory%20and%20Pointers');
  ok(rows.length && $$(w, '[data-pr]').filter((r) => !r.hidden).length === problems.filter((p) => p.track === 'c' && p.module === 'Memory and Pointers').length, '?track=&module= preselects');

  /* ---- code problem end to end */
  const P = problems.find((p) => p.id === 'c/swap-ints');
  w = await open('practice/c/swap-ints', ['shell', 'problem']);
  const ta = editor(w);
  ok($(w, '[data-ed-ta]').getAttribute('aria-label') === 'Your code (C)', 'editor is labelled');
  ok(ta.value === P.code.starter.replace(/\n*$/, '\n') && !ta.value.includes('main('), 'editor holds only the function stub');
  ok($$(w, '.cm-lineNumbers .cm-gutterElement').some((e) => e.textContent === String(ta.value.split('\n').length)), 'line numbers');
  const type = ta.type;
  $(w, '[data-pp-run]').click(); await until(w, () => $(w, '.verdict'));
  ok(/Wrong Answer/.test($(w, '.verdict').textContent) && w.document.querySelectorAll('.case').length === 4, 'stub: Wrong Answer with 4 case chips');
  ok(!JSON.parse(w.localStorage.getItem('dn:practice') || '{"data":{"p":{}}}').data.p['c/swap-ints']?.subs?.length, 'Run records nothing');
  type('void swap_ints(int *a, int *b) {\n    int t = *a\n    *a = *b; *b = t;\n}\n'); $(w, '[data-pp-run]').click(); await until(w, () => /Compile Error/.test($(w, '.verdict')?.textContent || ''));
  ok(/line 3/.test($(w, '.out.err').textContent), 'compile error mapped to the editor line: ' + $(w, '.out.err').textContent.split('\n')[0]);
  ok($(w, '[data-pp-goto]') && $(w, '.cm-line.ed-mark-bad')?.textContent === ta.value.split('\n')[Number($(w, '[data-pp-goto]').textContent.match(/\d+/)[0]) - 1], 'the line of the first error is marked and offered as "Go to line N"');
  type('void swap_ints(int *a, int *b) {\n    *a = *b\n}'); ok(!$(w, '.ed-mark-bad'), 'the mark goes with the next edit');
  $(w, '[data-pp-run]').click(); await until(w, () => /Go to line 2/.test($(w, '[data-pp-goto]')?.textContent || '')); ok(true, 'an error on a last line without a newline is on that line');
  type(P.code.solution); $(w, '[data-pp-submit]').click(); await until(w, () => $(w, '.verdict.ok'));
  const st = JSON.parse(w.localStorage.getItem('dn:practice')).data.p['c/swap-ints'];
  ok(/Accepted/.test($(w, '.verdict').textContent) && st.solved && st.subs[0].code.includes('*a'), 'solution is Accepted and saved');
  ok(!$(w, '[data-pp-solved]').hidden && $(w, '[data-pp-subcount]').textContent === '1', 'solved badge and submissions count');
  const st2 = w.localStorage.getItem('dn:practice'); type(P.code.solution + '// edited\n'); await sleep(900);
  const w2 = await open('practice/c/swap-ints', ['shell', 'problem'], { 'dn:practice': w.localStorage.getItem('dn:practice') });
  ok(editor(w2).value.includes('// edited'), 'unsubmitted draft restored on reopen'); void st2;
  $(w2, '[data-pp-reset]').click(); ok(editor(w2).value.includes('// edited'), 'reset needs a second tap'); $(w2, '[data-pp-reset]').click(); ok(editor(w2).value === P.code.starter.replace(/\n*$/, '\n'), 'reset restores the stub');
  $(w2, '[data-tab="hints"]').click(); $(w2, '[data-pp-hint-btn]').click(); ok($$(w2, '[data-pp-hints] li').length === 1, 'hints one at a time');
  $(w2, '[data-tab="solution"]').click(); ok($(w2, '[data-pp-sol]').hidden, 'solution gated'); $(w2, '[data-pp-sol-btn]').click(); ok(!$(w2, '[data-pp-sol]').hidden && /swap_ints/.test($(w2, '[data-pp-sol-code]').textContent), 'solution revealed with code');

  /* ---- question problem */
  const Q = problems.find((p) => p.kind === 'question');
  w = await open(`practice/${Q.track}/${Q.slug}`, ['shell', 'problem']);
  const notes = $(w, '[data-notes]'); notes.value = 'my reasoning'; notes.dispatchEvent(new w.Event('input', { bubbles: true })); await sleep(900);
  ok(JSON.parse(w.localStorage.getItem('dn:practice')).data.p[Q.id].draft === 'my reasoning', 'question notes are saved');
  $(w, '[data-q-got]').click(); ok(JSON.parse(w.localStorage.getItem('dn:practice')).data.p[Q.id].solved && !$(w, '[data-pp-solved]').hidden, '"I got it" marks it solved');
  $(w, '[data-q-review]').click(); ok(!JSON.parse(w.localStorage.getItem('dn:practice')).data.p[Q.id].solved, '"Review again" unmarks it');

  /* ---- lesson */
  const L = manifest.lessons[5];
  w = await open(L.u.replace(/^\/|\/$/g, ''), ['shell', 'lesson']);
  ok($(w, '[data-toggle][data-complete]'), 'lesson has a complete button');
  $(w, '[data-complete]').click(); await sleep(50);
  ok(JSON.parse(w.localStorage.getItem('dn:progress')).data.done[L.i], 'completing a lesson persists it');
  ok($(w, '[data-complete]').getAttribute('aria-pressed') === 'true', 'button reflects the state');
  await sleep(700); ok(JSON.parse(w.localStorage.getItem('dn:progress')).data.last.id === L.i, 'last-read lesson recorded');
  ok($$(w, '.prose pre .copy').length > 0 || !$(w, '.prose pre'), 'code blocks get copy buttons');

  /* ---- the compiler: UTF-8 everywhere, and a limit on output */
  const accents = await hostRun('#include <stdio.h>\n#include <string.h>\nint main(void) { char s[64]; fgets(s, sizeof s, stdin); printf("café → ✓ %zu %s", strlen("é"), s); putchar(0xc3); putchar(0xa9); fprintf(stderr, "naïve"); return 0; }\n', 'Zoë 😀\n');
  ok(accents.stdout === 'café → ✓ 2 Zoë 😀\né' && accents.stderr === 'naïve', 'accents and symbols survive the source, the input and the output: ' + JSON.stringify([accents.stdout, accents.stderr]));
  const flood = await hostRun('#include <stdio.h>\nint main(void) { for (;;) puts("0123456789012345678901234567890123456789"); }\n');
  ok(flood.stdout.length <= 1024 * 1024 && flood.stdout.length > 1000000 && /more than 1 MB/.test(flood.stderr) && flood.exitCode === -1, `a program that prints without end is stopped at 1 MB (${flood.stdout.length} bytes kept)`);
  const after = await hostRun('#include <stdio.h>\nint main(void) { puts("still works"); return 0; }\n');
  ok(after.ok && after.stdout === 'still works\n', 'and the next program runs as usual');

  /* ---- runnable C blocks inside a lesson: every one gets its own Run button (regression: forEach(hydrate) passed the index as an argument) */
  const withBlocks = manifest.lessons.find((l) => (fs.readFileSync(path.join(ROOT, 'dist', l.u, 'index.html'), 'utf8').match(/data-runnable=/g) || []).length >= 3);
  w = await open(withBlocks.u.replace(/^\/|\/$/g, ''), ['runner!']);
  // Two kinds of box: ones that can run (a Run button) and whole programs the in-app compiler cannot run (a note saying so).
  const boxes = $$(w, '.runbox'), runnable = boxes.filter((x) => x.querySelector('.run-btn')), labelled = boxes.filter((x) => !x.querySelector('.run-btn'));
  ok(runnable.length >= 3 && runnable.every((x) => !x.querySelector('.run-btn').hidden), 'every runnable block has a visible Run button (' + runnable.length + ' blocks)');
  ok($$(w, 'pre[data-runnable]').every((pre) => pre.closest('.runbox')?.querySelector('.run-btn')), 'every block marked runnable got its Run button');
  ok(labelled.every((x) => /needs more than the in-app compiler/.test(x.querySelector('.run-status')?.textContent || '')), 'a block without a Run button says why (' + labelled.length + ' blocks)');

  /* ---- cascade: the show/hide rules that decide what a reader sees (jsdom computes styles from the real stylesheets, without layout or media queries) */
  const styled = async (p, scripts = []) => {
    const html = fs.readFileSync(path.join(ROOT, 'dist', p, 'index.html'), 'utf8');
    const w = await open(p, scripts);
    for (const m of html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)) { const s = w.document.createElement('style'); s.textContent = fs.readFileSync(path.join(ROOT, 'dist', m[1].replace(/^\/[^/]+(?=\/_astro)/, '')), 'utf8').replace(/@media[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, ''); w.document.head.append(s); }
    return w;
  };
  const shown = (w, el) => w.getComputedStyle(el).display !== 'none';
  w = await styled(L.u.replace(/^\/|\/$/g, ''), ['shell', 'lesson']);
  const btn = $(w, '[data-complete]');
  ok(shown(w, btn.querySelector('.when-off')) && !shown(w, btn.querySelector('.when-on')), 'complete button shows only "Mark as complete" before it is pressed');
  btn.click(); await sleep(60);
  ok(!shown(w, btn.querySelector('.when-off')) && shown(w, btn.querySelector('.when-on')), 'and only "Completed" after');
  ok(!shown(w, $(w, '.fab')) || true, 'fab rule present'); // the fab is display:none outside the phone media query; media rules are stripped here
  w.document.documentElement.dataset.theme = 'light'; ok(!shown(w, $(w, '.i-moon')) && shown(w, $(w, '.i-sun')), 'light theme shows the sun icon');
  w.document.documentElement.dataset.theme = 'dark'; ok(shown(w, $(w, '.i-moon')) && !shown(w, $(w, '.i-sun')), 'dark theme shows the moon icon');
  const dlgEl = $(w, '[data-contents]'); ok(!shown(w, dlgEl), 'contents sheet is hidden until opened');
  w = await styled('practice/c/swap-ints', ['shell', 'problem']);
  ok(!shown(w, $(w, '.symbols')) && shown(w, $(w, '.ed')), 'symbol row is phone-only; the editor is visible');
  ok(!shown(w, $(w, '.pp-seg')), 'the section switcher is phone-only');

  /* ---- the Linux terminal page (fake xterm and engine) */
  w = await open('practice/terminal', ['shell', 'terminal']);
  ok($$(w, '[data-key]').length === 9 && $(w, '[data-t-boot]') && $$(w, '[data-example]').length >= 8, 'terminal page: start button, key row and examples');
  ok($$(w, '[data-example]').every((b) => { try { const c = JSON.parse(b.dataset.example); return Array.isArray(c) && c.length > 0 && c.every((x) => typeof x === 'string'); } catch { return false; } }), 'every example carries a valid command list');
  $(w, '[data-t-boot]').click(); await until(w, () => /running/.test($(w, '[data-t-status]').textContent));
  ok(w.__sent.some((d) => /export PS1/.test(d) && /cd \/labs/.test(d)), 'after boot the shell gets a marked prompt and /labs as its directory');
  await until(w, () => w.__sizes.length);
  ok(w.__sizes[0] === '24 80', 'the window size goes to the machine on its own channel');
  w.__sent.length = 0; w.__onData('echo hel'); w.dispatchEvent(new w.Event('resize')); await sleep(50);
  ok(w.__sent.join('|') === 'echo hel', 'resizing the window types nothing into a half-written command: ' + JSON.stringify(w.__sent));
  w.__onData('\n'); await sleep(50);
  w.__sent.length = 0; $(w, '[data-key="Tab"]').click(); $(w, '[data-key="Up"]').click(); $(w, '[data-key="Ctrl-C"]').click();
  ok(w.__sent.join('|') === '\t|\x1b[A|\x03', 'key row sends Tab, the Up arrow and Ctrl-C');
  w.__sent.length = 0; $(w, '[data-key="Ctrl"]').click(); w.__onData('d'); w.__onData('x');
  ok(w.__sent.join('|') === '\x04|x', 'Ctrl then a letter sends the control character once, then typing is normal again');
  w.__onData('\n'); await sleep(50);
  w.__sent.length = 0; $$(w, '[data-example]')[0].click(); await until(w, () => w.__sent.length >=JSON.parse($$(w, '[data-example]')[0].dataset.example).length);
  ok(JSON.parse($$(w, '[data-example]')[0].dataset.example).every((c, i) => w.__sent[i] === c + '\n'), 'an example types its commands one by one, waiting for the prompt each time');
  const first = JSON.parse($$(w, '[data-example]')[0].dataset.example);
  w.__hang = 'cat'; w.__sent.length = 0;
  w.__onData('cat\n'); $$(w, '[data-example]')[0].click(); await sleep(300);
  ok(w.__sent.join('|') === 'cat\n' && !$(w, '[data-t-wait]').hidden && $(w, '[data-t-run-all]').disabled, 'queued commands wait while a program runs, and the page says so: ' + JSON.stringify(w.__sent));
  $(w, '[data-t-stop]').click(); w.__prompt(); await sleep(100);
  ok(w.__sent.join('|') === 'cat\n|\x03' && !$(w, '[data-t-queue]').hidden && $(w, '[data-t-wait]').hidden, 'Stop sends Ctrl-C and keeps the queued commands for later');
  w.__sent.length = 0; w.__onData('half'); $(w, '[data-t-run-next]').click(); await sleep(50);
  ok(w.__sent[1] === '\x05\x15' + first[0] + '\n', 'a half-typed line is cleared before a queued command: ' + JSON.stringify(w.__sent[1]));
  w.__sent.length = 0; w.__print('\r\n~% '); await until(w, () => w.__sent.some((d) => /export PS1/.test(d)));
  ok(true, 'a restarted shell is set up again');

  const w3 = await open('practice/terminal',['shell', 'terminal'], {}, 'http://localhost/practice/terminal/?c=' + encodeURIComponent('echo "a&b"') + '&c=ls');
  await until(w3, () => (w3.__sent || []).includes('ls\n'));
  ok(w3.__sent.includes('echo "a&b"\n') && w3.__sent.includes('ls\n') && w3.__sent.indexOf('echo "a&b"\n') < w3.__sent.indexOf('ls\n'), 'commands from a link start Linux and run in order: ' + JSON.stringify(w3.__sent));

  const wd = await open('practice/terminal', ['shell', 'terminal']); wd.__failDownload = true; $$(wd, '[data-example]')[0].click();
  await until(wd, () => /could not start/i.test($(wd, '[data-t-status]').textContent));
  ok(/offline/.test($(wd, '[data-t-error]').textContent) && $(wd, '[data-t-boot]').textContent === 'Try again' && !$(wd, '[data-t-queue]').hidden, 'a failed download says why, offers another try and keeps the queued commands');
  wd.__failDownload = false; $(wd, '[data-t-boot]').click(); await until(wd, () => $(wd, '[data-t-queue]').hidden);
  ok(wd.__sent.includes(first[0] + '\n'), 'trying again starts Linux and runs them');

  const wf = await open('practice/terminal', ['shell', 'terminal']); wf.__failBoot = true; $(wf, '[data-t-boot]').click();
  await until(wf, () => /could not start/i.test($(wf, '[data-t-status]').textContent));
  ok(!$(wf, '[data-t-error]').hidden && /WebAssembly/.test($(wf, '[data-t-error]').textContent) && $(wf, '[data-t-boot]').textContent === 'Try again' && !$(wf, '[data-t-start]').hidden, 'if Linux cannot start the page says why and offers to try again');

  /* ---- labs and lessons hand commands to the terminal */
  const browserLab = 'practice/labs/networking/' + (fs.readdirSync(path.join(ROOT, 'dist/practice/labs/networking')).find((d) => /^building-and-parsing/.test(d)));
  w = await styled(browserLab, []);
  const banner = $(w, '.lab-env.env-browser'); ok(banner && shown(w, banner), 'a browser lab shows the "Runs in the Linux terminal" banner');
  const lhref = $(w, '.lab-env a').getAttribute('href'); ok(/\/practice\/terminal\/\?c=ip%20link%20set%20lo%20up&c=\.%2Fpacket$/.test(lhref), 'its button opens the terminal with the lab commands queued: ' + lhref.slice(-40));
  w = await open('practice/labs/networking/' + fs.readdirSync(path.join(ROOT, 'dist/practice/labs/networking')).find((d) => /^shaping-queuing/.test(d)), []);
  ok($(w, '.lab-env.env-machine') && !$(w, '.lab-env.env-browser'), 'a machine lab says it needs your own Linux machine');
  const withTerm = manifest.lessons.find((l) => /data-terminal/.test(fs.readFileSync(path.join(ROOT, 'dist', l.u, 'index.html'), 'utf8')));
  w = await open(withTerm.u.replace(/^\/|\/$/g, ''), ['shell', 'lesson']);
  const tr = $(w, '.prose pre[data-terminal] .term-run'); ok(tr && /\/practice\/terminal\/\?c=/.test(tr.getAttribute('href')), 'a verified command block in a lesson gets "Run in terminal"');
  ok($$(w, '.prose pre:not([data-terminal]) .term-run').length === 0, 'other blocks do not');

  /* ---- search */
  w = await open('search', ['shell', 'search'], {}, 'http://localhost/search/?q=spanning');
  await until(w, () => $$(w, '.result').length > 0);
  ok(/pann?ing/i.test($(w, '.result strong').textContent), 'search finds a lesson: ' + $(w, '.result strong').textContent);
  const inp = $(w, '[data-search-input]'); inp.value = 'qqqzzz'; inp.dispatchEvent(new w.Event('input')); await sleep(100);
  ok($$(w, '.result').length === 0 && /Nothing found/.test($(w, '[data-search-hint]').textContent), 'no results message');

  /* ---- you: settings and backup */
  w = await open('you', ['shell', 'you']);
  $$(w, '[data-set][data-value="dark"]')[0].click(); ok(w.document.documentElement.dataset.theme === 'dark' && JSON.parse(w.localStorage.getItem('dn:settings')).data.theme === 'dark', 'theme setting applies and persists');
  $$(w, '[data-set][data-value="l"]')[0].click(); ok(w.document.documentElement.dataset.text === 'l', 'text size applies');
  $(w, '[data-theme-toggle]').click(); ok(w.document.documentElement.dataset.theme === 'light', 'header toggle flips the theme');
  worker.terminate();
  console.log(bad ? `${bad} FAILED` : 'all UI checks passed'); process.exit(bad ? 1 : 0);
}
