// Unit tests for the framework-free browser modules: storage layer, progress, practice, settings, backup, judge, search.
// Usage: node scripts/test-lib.mjs
import { build } from 'esbuild'; import path from 'node:path'; import os from 'node:os'; import fs from 'node:fs';
const out = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'dn-lib-'));
const src = (f) => new URL(`../src/scripts/lib/${f}`, import.meta.url).pathname;
const mods = ['store', 'progress', 'practice', 'settings', 'backup', 'judge', 'search', 'terminal-queue'].filter((m) => fs.existsSync(src(m + '.ts')));
await build({ entryPoints: mods.map(src), bundle: false, format: 'esm', outdir: out, logLevel: 'error', outExtension: { '.js': '.mjs' } });
// bundle each entry separately so the JSON aliases and relative imports resolve
for (const m of mods) await build({ entryPoints: [src(m + '.ts')], bundle: true, format: 'esm', outfile: path.join(out, m + '.bundle.mjs'), logLevel: 'error' });

/* ---- a minimal browser environment */
const mem = new Map(); let full = false, blocked = false;
globalThis.localStorage = { getItem: (k) => { if (blocked) throw new Error('blocked'); return mem.get(k) ?? null; }, setItem: (k, v) => { if (full) throw new Error('quota'); mem.set(k, String(v)); }, removeItem: (k) => mem.delete(k) };
const handlers = {}, events = [];
globalThis.window = { addEventListener: (t, f) => (handlers[t] ||= []).push(f), dispatchEvent: (e) => { events.push(e.type); return true; } };
globalThis.document = { addEventListener: (t, f) => (handlers['doc:' + t] ||= []).push(f), hidden: false };
globalThis.CustomEvent = class { constructor(t, o) { this.type = t; this.detail = o?.detail; } };
const load = (m) => import(path.join(out, m + '.bundle.mjs') + '?' + Math.random());
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } else console.log('ok  ', m); };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/* ---- store */
{
  const { createStore, isObj } = await load('store');
  const mk = (extra = {}) => createStore({ key: 't:a', version: 2, empty: () => ({ n: 0 }), check: (d) => isObj(d) && typeof d.n === 'number', migrations: { 1: (d) => ({ n: d.count }) }, ...extra });
  let s = mk(); ok(s.get().n === 0, 'a new store is empty');
  s.update((d) => { d.n = 5; }); ok(JSON.parse(mem.get('t:a')).v === 2 && JSON.parse(mem.get('t:a')).data.n === 5, 'writes a versioned envelope');
  mem.set('t:a', JSON.stringify({ v: 1, data: { count: 9 } })); s = mk(); ok(s.get().n === 9, 'migrates data written by an older version');
  const newer = JSON.stringify({ v: 3, data: { n: 1, extra: true } }); mem.set('t:a', newer); s = mk();
  ok(s.get().n === 1 && s.state === 'locked', 'data from a newer version is read as far as possible and locked');
  ok(s.update((d) => { d.n = 2; }) === false && s.replace({ n: 3 }) === false && s.reset() === false && (s.flush(), mem.get('t:a') === newer), 'and nothing ever writes over it');
  mem.delete('t:a'); ok(s.update((d) => { d.n = 4; }) === true && s.state === 'ok', 'once it is gone the store writes again');
  mem.set('t:a', '{oops'); s = mk(); ok(s.get().n === 0 && s.state === 'recovered', 'invalid JSON recovers to empty');
  mem.set('t:a', JSON.stringify({ v: 2, data: { n: 'x' } })); s = mk(); ok(s.get().n === 0 && s.state === 'recovered', 'data failing validation recovers to empty');
  mem.delete('t:a'); mem.set('old', JSON.stringify({ n: 4 })); s = mk({ legacy: { key: 'old', convert: (r) => ({ n: r.n }) } }); ok(s.get().n === 4 && JSON.parse(mem.get('t:a')).data.n === 4, 'imports a legacy key and writes the new one');
  mem.delete('t:a'); full = true; s = mk(); let errs = events.filter((e) => e === 'dn:storage-error').length;
  s.update((d) => { d.n = 7; }); s.update((d) => { d.n = 8; }); ok(s.get().n === 8 && s.state === 'memory-only' && events.filter((e) => e === 'dn:storage-error').length === errs + 1, 'a full storage keeps data in memory and reports once');
  full = false; s.update((d) => { d.n = 9; }); ok(s.state === 'ok' && JSON.parse(mem.get('t:a')).data.n === 9, 'recovers when storage works again');
  blocked = true; s = mk(); ok(s.get().n === 0, 'blocked storage (private mode) still works in memory'); blocked = false;
  s = mk(); s.update((d) => { d.n = 1; }, { defer: true }); const before = JSON.parse(mem.get('t:a')).data.n; s.flush(); ok(before !== 1 && JSON.parse(mem.get('t:a')).data.n === 1, 'deferred writes wait for flush');
  let calls = 0; const un = s.subscribe(() => calls++); s.update((d) => { d.n = 2; }); un(); s.update((d) => { d.n = 3; }); ok(calls === 1, 'subscribers are notified, and unsubscribe works');
  ok(s.replace({ n: 'bad' }) === false && s.get().n === 3, 'replace rejects invalid data and changes nothing');
  mem.set('t:a', JSON.stringify({ v: 2, data: { n: 42 } })); handlers.storage.forEach((f) => f({ key: 't:a' })); ok(s.get().n === 42, 'another tab’s write is picked up');
  s.reset(); ok(s.get().n === 0, 'reset');
  const big = '{"v":2,"data":' + 'x'.repeat(300000); mem.clear(); mem.set('t:a', big); s = mk(); s.get();
  ok(mem.get('t:a:corrupt') === big, 'unreadable data is kept whole');
  mem.set('t:a', '{two'); s = mk(); s.get(); ok(mem.get('t:a:corrupt') === big && mem.get('t:a:corrupt:2') === '{two', 'and an earlier rescued copy is not replaced');
  mem.set('t:a:corrupt:3', 'z'); mem.set('t:a', '{three'); s = mk(); s.get();
  ok(s.state === 'locked' && s.update((d) => { d.n = 1; }) === false && mem.get('t:a') === '{three', 'data that cannot be copied is left where it is');
  mem.clear(); mem.set('t:a', '{oops'); full = true; s = mk(); s.get(); full = false; ok(s.state === 'locked' && s.update((d) => { d.n = 1; }) === false && mem.get('t:a') === '{oops', 'also when storage is too full to copy it');
  mem.clear(); mem.set('t:a', JSON.stringify({ v: 2, data: { n: 1 } })); s = mk(); s.get(); full = true;
  ok(s.update((d) => { d.n = 2; }) === false && s.replace({ n: 9 }) === false && s.reset() === false && s.get().n === 2, 'a full storage is reported by update, replace and reset, and the last two change nothing');
  full = false;
  mem.clear(); s = mk(); s.update((d) => { d.a = 1; }); mem.set('t:a', JSON.stringify({ v: 2, data: { n: 0, b: 1 } })); s.update((d) => { d.c = 1; });
  ok(JSON.stringify(s.get()) === JSON.stringify({ n: 0, b: 1, c: 1 }), 'a change is applied to what is stored now, not to a stale copy');
  s.update((d) => { d.n += 5; }, { defer: true }); mem.set('t:a', JSON.stringify({ v: 2, data: { n: 100 } })); s.flush();
  ok(JSON.parse(mem.get('t:a')).data.n === 105, 'and a waiting change is applied again on top of it');
}
/* ---- progress */
{
  mem.clear(); const aliases = JSON.parse(fs.readFileSync(new URL('../src/data/id-aliases.json', import.meta.url)));
  const [oldId, newId] = Object.entries(aliases).find(([, v]) => !v.startsWith('lab:'));
  mem.set('deepnotes:progress:v1', JSON.stringify({ v: 1, done: { [oldId]: 1000 }, scroll: { [oldId]: 0.5 }, days: { '2020-01-01': 60 } }));
  const p = await load('progress');
  ok(p.isDone(newId) && !p.isDone(oldId) && p.progress.get().scroll[newId] === 0.5, 'legacy progress is imported and renamed notes keep their completion');
  p.setDone('x', true); ok(p.isDone('x'), 'mark done'); p.setDone('x', false); ok(!p.isDone('x'), 'unmark');
  p.progress.reset(); p.setDone('a', true); ok(p.streak() === 1, 'a completion today is a 1-day streak');
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() - n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  p.progress.update((s) => { s.days[d(1)] = 600; s.days[d(2)] = 60; s.days[d(4)] = 600; s.days[d(3)] = 10; });
  const week = p.lastDays(7); ok(week.length === 7 && week[5].seconds === 600 && week[6].date.getDate() === new Date().getDate() && week.every((d, i) => !i || d.date > week[i - 1].date), 'the last seven days end today');
  ok(p.streak() === 3, 'streak counts consecutive days and stops at a day under 30 s (' + p.streak() + ')');
  p.progress.reset(); p.addActive(120); p.addActive(60); ok(p.totalMinutes() === 3, 'active minutes add up'); p.setScroll('n', 1.7); ok(p.progress.get().scroll.n === 1, 'scroll is clamped');
  p.setDone('a', true); p.setDone('b', true); ok(p.countDone(['a', 'b', 'c']) === 2, 'countDone');
}
/* ---- practice */
{
  mem.clear(); const q = await load('practice');
  ok(q.status('c/x') === 'todo', 'new problem is todo'); q.setDraft('c/x', 'A'); ok(q.status('c/x') === 'attempted' && q.getDraft('c/x') === 'A', 'draft marks attempted');
  q.addSubmission('c/x', { verdict: 'Wrong Answer', passed: 1, total: 4, ms: 3, code: 'B' }); ok(q.getDraft('c/x') === 'B' && q.status('c/x') === 'attempted', 'a submission becomes the draft');
  q.addSubmission('c/x', { verdict: 'Accepted', passed: 4, total: 4, ms: 3, code: 'C' }); ok(q.status('c/x') === 'solved' && q.lastSubmission('c/x').code === 'C' && q.submissions('c/x').length === 2, 'accepted solves it; newest first');
  q.addSubmission('c/x', { verdict: 'Wrong Answer', passed: 0, total: 4, ms: 3, code: 'D' }); ok(q.status('c/x') === 'solved', 'a later failure does not unsolve');
  for (let i = 0; i < 40; i++) q.addSubmission('c/y', { verdict: 'Wrong Answer', passed: 0, total: 1, ms: 1, code: 'v' + i }); ok(q.submissions('c/y').length === q.MAX_SUBMISSIONS && q.submissions('c/y')[0].code === 'v39', 'history capped, newest kept');
  q.setSolved('c/z', true); ok(q.status('c/z') === 'solved', 'questions can be marked solved'); q.setSolved('c/z', false); ok(q.status('c/z') !== 'solved', 'and unmarked');
  ok(q.solvedCount(['c/x', 'c/y', 'c/z']) === 1, 'solvedCount');
  mem.clear(); mem.set('deepnotes:practice:v1', JSON.stringify({ v: 1, p: { 'c/l': { subs: [], solved: 5 } } })); const q2 = await load('practice'); ok(q2.status('c/l') === 'solved', 'legacy practice data is imported');
}
/* ---- settings and backup */
{
  mem.clear(); mem.set('theme', 'dark'); const st = await load('settings'); ok(st.settings.get().theme === 'dark', 'legacy theme key is imported');
  mem.clear(); mem.set('dn:settings', JSON.stringify({ v: 1, data: { theme: 'light', text: 'l', motion: 'system' } })); const st1 = await load('settings');
  ok(st1.settings.get().text === 'l' && st1.settings.get().goal === null && st1.settings.get().glass === 'glass', 'settings v1 migrates to v3: no plan, glass material');
  st1.setGoal({ area: 'dsa', level: 'some' }); st1.settings.flush(); ok(JSON.parse(mem.get('dn:settings')).v === 3 && st1.goal().area === 'dsa', 'a plan is saved');
  ok(!st1.settings.replace({ theme: 'light', text: 'm', motion: 'system', glass: 'frosted', goal: null }), 'an unknown material is refused');
  ok(!st1.settings.replace({ theme: 'light', text: 'm', motion: 'system', goal: { area: 'cobol', level: 'new' } }), 'an unknown plan area is refused');
  ok(st1.look() === 'petrol', 'settings without a look use the default one');
  ok(st1.settings.replace({ ...st1.settings.get(), look: 'bench' }) && st1.look() === 'bench', 'a look is saved');
  ok(st1.look({ ...st1.settings.get(), look: 'neon' }) === 'petrol', 'a look this version does not know falls back to the default one');
  const b = await load('backup'), p = await load('progress'), q = await load('practice'); const s2 = await load('settings');
  // each bundle has its own store instance over the same storage; use the backup module's own instances
  const lib = await import(path.join(out, 'backup.bundle.mjs'));
  ok(typeof lib.exportAll() === 'string' && JSON.parse(lib.exportAll()).format === 'deepnotes-backup', 'export produces a backup envelope');
  ok(!lib.importAll('nope').ok && !lib.importAll('{"format":"x"}').ok, 'import rejects garbage');
  const good = JSON.stringify({ format: 'deepnotes-backup', v: 1, progress: { done: { a: 1 }, scroll: {}, days: {} }, practice: { p: {} }, settings: { theme: 'dark', text: 'm', motion: 'system' } });
  ok(lib.importAll(good).ok, 'import accepts a valid backup');
  const before = JSON.parse(lib.exportAll());
  ok(!lib.importAll(JSON.stringify({ format: 'deepnotes-backup', v: 1, progress: { done: { a: 1 }, scroll: {}, days: {} }, practice: { p: 'bad' } })).ok && JSON.parse(lib.exportAll()).progress.done.a === 1, 'a partly invalid backup is refused as a whole');
  void p; void q; void s2; void before;
}
/* ---- kept drafts, review marks */
{
  mem.clear(); const q = await load('practice');
  q.setDraft('c/x', 'mine'); q.setDraft('c/x', 'starter', { why: 'reset', starter: 'starter' });
  ok(q.versions('c/x')[0].text === 'mine' && q.versions('c/x')[0].why === 'reset', 'a draft replaced by Reset is kept');
  q.setDraft('c/x', 'other', { why: 'loaded', starter: 'starter' }); ok(q.versions('c/x').length === 1, 'the starter itself is not worth keeping');
  q.setDraft('c/x', 'typed', { known: 'other' }); ok(q.versions('c/x').length === 1, 'ordinary typing keeps nothing');
  q.setDraft('c/x', 'stale page', { known: 'other' }); ok(q.versions('c/x')[0].text === 'typed' && q.versions('c/x')[0].why === 'elsewhere', 'a draft changed elsewhere is kept before being written over');
  for (let i = 0; i < 30; i++) q.setDraft('c/x', 'v' + i, { why: 'loaded' }); ok(q.versions('c/x').length === 10 && q.versions('c/x')[0].text === 'v28', 'kept drafts are capped, newest first');
  q.setDraft('c/n', 'from the other tab'); q.setDraft('c/n', 'this tab', { known: undefined });
  ok(q.versions('c/n')[0]?.text === 'from the other tab', 'also when this page opened before there was any draft');
  q.setDraft('c/y', 'newer edit'); q.addSubmission('c/y', { verdict: 'Accepted', passed: 1, total: 1, ms: 1, code: 'submitted' }, Date.now() - 1000);
  ok(q.getDraft('c/y') === 'newer edit' && q.lastSubmission('c/y').code === 'submitted', 'a submission does not replace a draft edited while it ran');
  q.setSolved('c/q', true); q.setReview('c/q'); ok(q.status('c/q') === 'review' && q.solvedCount(['c/q']) === 0, '"Review again" is remembered');
  q.setSolved('c/q', true); ok(q.status('c/q') === 'solved' && !q.marks('c/q').review, 'and cleared by "I got it"');
}
/* ---- backup: cleaning, merging, safety */
{
  mem.clear(); const lib = await load('backup');
  const file = (parts) => JSON.stringify({ format: 'deepnotes-backup', v: 1, exported: '2026-01-01T00:00:00Z', ...parts });
  const data = () => JSON.parse(lib.exportAll());
  const sub = (ts, code) => ({ ts, verdict: 'Accepted', passed: 1, total: 1, ms: 1, code });
  const here = { progress: { done: { a: 10, b: 20 }, scroll: { a: 0.8 }, days: { d: 60 }, last: { id: 'a', title: 'A', href: '/a/', track: 'c', ts: 50 } }, practice: { p: { p1: { draft: 'new draft', draftTs: 200, subs: [sub(2, 'two')] } } }, playground: { code: 'here', stdin: '', example: 0, ts: 100 } };
  ok(lib.importAll(file(here), 'replace').ok, 'replace import');
  ok(lib.importAll(file({ ...here, settings: { theme: 'dark', text: 'm', motion: 'system', look: 'blackout' } }), 'replace').ok && data().settings.look === 'blackout', 'a backup keeps the look');
  ok(lib.importAll(file({ ...here, settings: { theme: 'dark', text: 'm', motion: 'system', look: 'neon' } }), 'replace').ok && !('look' in data().settings), 'and an unknown look is left out');
  const old = { progress: { done: { a: 5, c: 30 }, scroll: { a: 0.2 }, days: { d: 30 }, last: { id: 'c', title: 'C', href: '/c/', track: 'c', ts: 10 } }, practice: { p: { p1: { draft: 'old draft', draftTs: 100, subs: [sub(1, 'one')], solved: 1 }, p2: { subs: [], draft: 'other' } } }, playground: { code: 'there', stdin: '', example: 0, ts: 50 } };
  const read = lib.readBackup(file(old)), pv = lib.preview(lib.snapshot(), read.data);
  ok(pv.adds.done === 1 && pv.onlyHere.done === 1 && pv.adds.solved === 1 && pv.adds.code === 1, 'preview counts what is new and what replacing would remove: ' + JSON.stringify(pv));
  ok(lib.importAll(file(old)).ok, 'importing merges by default');
  let d = data();
  ok(Object.keys(d.progress.done).sort().join() === 'a,b,c' && d.progress.scroll.a === 0.8 && d.progress.days.d === 60 && d.progress.last.id === 'a', 'merge keeps the newer progress');
  const p1 = d.practice.p.p1;
  ok(p1.draft === 'new draft' && p1.kept[0].text === 'old draft' && p1.subs.length === 2 && p1.solved === 1 && d.practice.p.p2.draft === 'other', 'merge keeps both drafts, the newer one in the editor');
  ok(d.playground.code === 'here' && d.playground.kept[0].text === 'there', 'merge keeps both playground programs');
  lib.importAll(file(old)); ok(data().practice.p.p1.subs.length === 2 && data().practice.p.p1.kept.length === 1, 'importing the same file twice adds nothing');
  const evil = '<img src=x onerror=alert(1)>';
  const crafted = lib.readBackup(file({ practice: { p: { p1: { subs: [{ ts: 1, verdict: evil, passed: evil, total: {}, ms: evil, code: 'x', html: evil }, { ts: 1 }, evil], solved: evil, extra: evil }, ['__proto__']: { subs: [] } } } }));
  const rec = crafted.data.practice.p.p1;
  ok(crafted.ok && rec.subs.length === 1 && rec.subs[0].verdict === 'Wrong Answer' && rec.subs[0].passed === 0 && rec.subs[0].ms === 0 && !('html' in rec.subs[0]) && !('extra' in rec) && !rec.solved && crafted.skipped === 3, 'import keeps only known fields of the right type');
  ok(!lib.readBackup(JSON.stringify({ format: 'deepnotes-backup', v: 2 })).ok, 'a backup from a newer version is refused');
  const before = lib.exportAll().replace(/"exported".*\n/, '');
  const limit = mem.get('dn:practice').length + 50; const set = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = (k, v) => { if (k === 'dn:practice' && v.length > limit) throw new Error('quota'); set(k, v); };
  const r = lib.importAll(file({ progress: { done: { zz: 1 }, scroll: {}, days: {} }, practice: { p: { big: { subs: [], draft: 'y'.repeat(5000) } } } }));
  globalThis.localStorage.setItem = set;
  ok(!r.ok && /storage/.test(r.reason) && lib.exportAll().replace(/"exported".*\n/, '') === before && !JSON.parse(mem.get('dn:progress')).data.done.zz, 'an import that does not fit changes nothing and says so');
  const full10 = { p: { p9: { draft: 'local', draftTs: 500, subs: [], kept: Array.from({ length: 10 }, (_, i) => ({ ts: 1000 + i, text: 'k' + i, why: 'reset' })) } } };
  lib.importAll(file({ practice: full10 }), 'replace'); lib.importAll(file({ practice: { p: { p9: { draft: 'from the file', draftTs: 1, subs: [] } } } }));
  ok(data().practice.p.p9.kept.some((v) => v.text === 'from the file') && data().practice.p.p9.kept.length === 11, 'the losing draft is kept even when the list is full');
  const real = globalThis.localStorage.setItem, held = lib.exportAll().replace(/"exported".*\n/, '');
  globalThis.localStorage.setItem = (k, v) => { if (k === 'dn:playground') throw new Error('blocked'); real(k, v); };
  const erased = lib.resetAll(); globalThis.localStorage.setItem = real;
  ok(!erased.ok && lib.exportAll().replace(/"exported".*\n/, '') === held, 'an erase that cannot finish erases nothing');
  ok(lib.resetAll().ok && !data().playground && !Object.keys(data().practice.p).length, 'erase clears the playground too');
}
/* ---- judge (see src/scripts/lib/judge.ts) */
{
  const J = await load('judge'); const run = (stdout, x = {}) => ({ phase: 'run', diagnostics: '', stdout, stderr: '', exitCode: 0, ...x });
  let j = J.judge(run('PASS a = 1\nPASS b = 2\n2 of 2 checks passed. Well done!\n')); ok(j.verdict === 'Accepted' && j.passed === 2 && j.cases[1].got === '2', 'all PASS is Accepted');
  j = J.judge(run('PASS a = 1\nFAIL f(3): expected 9, got 6\n     order: x y\n1 of 2 checks passed\n', { exitCode: 1 })); ok(j.verdict === 'Wrong Answer' && j.cases[1].expected === '9' && j.cases[1].got === '6' && j.cases[1].label === 'f(3)' && j.stdout.includes('order'), 'FAIL lines are parsed');
  j = J.judge(run('FAIL x: no function pointer in the table\n0 of 1 checks passed\n', { exitCode: 1 })); ok(j.verdict === 'Wrong Answer' && j.cases[0].expected === undefined, 'FAIL without expected/got is kept as text');
  j = J.judge(run('PASS a = 1\n', { exitCode: 139, stderr: 'segmentation fault' })); ok(j.verdict === 'Runtime Error' && j.passed === 1, 'no summary is a runtime error');
  ok(J.judge({ phase: 'compile', diagnostics: 'main.c:3:1: error: x', stdout: '', stderr: '', exitCode: null }).verdict === 'Compile Error', 'compile phase is a compile error');
  ok(J.judge(null, 'Stopped: the program ran longer than 20 seconds').verdict === 'Time Limit Exceeded' && J.judge(null, 'oom').verdict === 'Runtime Error', 'timeout and worker failures');
  ok(J.judge(run('0 of 0 checks passed. Well done!\n')).verdict === 'Wrong Answer', 'zero tests is never accepted');
  ok(J.relocateDiagnostics('main.c:12:5: error: oops\nmain.c:3:1: warning: w', 10, 20) === 'line 2, col 5: error: oops\n\nCompiler details:\nmain.c:3:1 (outside your code): warning: w', 'diagnostics map to editor lines');
  ok(J.assemble('P\n', 'code\n\n', 'S\n') === 'P\ncode\nS\n' && J.countLines('a\nb\n') === 2, 'assemble and countLines');
  const h = J.highlightC('#include <stdio.h>\nint main(void) { return 0x1F; } // hi\n/* c */ char *s = "a<b";');
  ok(h.includes('<span class="tk-p">#include</span>') && h.includes('<span class="tk-t">int</span>') && h.includes('<span class="tk-k">return</span>') && h.includes('<span class="tk-n">0x1F</span>') && h.includes('&lt;b'), 'highlighter');
}
/* ---- search (src/scripts/lib/search.ts) */
if (mods.includes('search')) {
  const S = await load('search'); const idx = JSON.parse(fs.readFileSync(new URL('../src/data/generated/search-index.json', import.meta.url)));
  const top = (q, n = 5) => S.search(idx, q).slice(0, n).map((r) => r.t);
  ok(top('spanning tree')[0].toLowerCase().includes('spanning'), 'finds a lesson by words in its title: ' + top('spanning tree')[0]);
  ok(S.search(idx, 'ospf').some((r) => r.k === 'l'), 'finds lessons for an acronym');
  ok(S.search(idx, 'binary search').slice(0, 5).some((r) => r.k === 'p' || r.k === 'l'), 'mixes lessons and problems');
  ok(S.search(idx, 'zzzzqqq').length === 0, 'no match, no results');
  ok(S.search(idx, '  ').length === 0 && S.search(idx, 'a').length === 0, 'blank or one-letter queries return nothing');
  ok(S.search(idx, 'mtu')[0], 'headings are searchable (mtu)');
  ok(top('tcp').length > 0 && S.search(idx, 'TCP')[0].t === S.search(idx, 'tcp')[0].t, 'case-insensitive');
}
/* ---- terminal queue (src/scripts/lib/terminal-queue.ts) */
{
  const Q = await load('terminal-queue');
  const block = 'intro line\n$ ls -l /tmp   # list it\nfile1 file2\n$ echo "a b"\na b\n$   \n$ cat f';
  ok(JSON.stringify(Q.commandsFromBlock(block)) === JSON.stringify(['ls -l /tmp', 'echo "a b"', 'cat f']), 'commands are the "$ " lines; output, blank prompts and trailing comments are dropped');
  const q = Q.queueQuery(['echo "a&b"', 'ls /tmp']);
  ok(JSON.stringify(Q.commandsFromQuery(q)) === JSON.stringify(['echo "a&b"', 'ls /tmp']), 'commands survive the round trip through a URL, including & and quotes');
  ok(Q.commandsFromQuery('?c=' + encodeURIComponent('a\nb')).join('|') === 'a b', 'newlines in a command are flattened to spaces');
  ok(Q.commandsFromQuery('?c=' + 'x'.repeat(500)).length === 0, 'an absurdly long command is ignored');
  ok(Q.commandsFromQuery('?' + Array.from({ length: 50 }, (_, i) => 'c=cmd' + i).join('&')).length === 30, 'at most 30 commands are accepted from a link');
  ok(Q.queueQuery(Array.from({ length: 50 }, (_, i) => 'c' + i)).split('&').length === 30, 'and at most 30 are put into a link');
  ok(Q.commandsFromQuery('').length === 0 && Q.commandsFromQuery('?x=1').length === 0, 'no commands in the URL, no queue');
  ok(Q.ctrlOf('c') === '\x03' && Q.ctrlOf('D') === '\x04' && Q.ctrlOf('1') === null && Q.ctrlOf('ab') === null, 'Ctrl plus a letter gives the control character');
  ok(Q.KEY_CODES.Esc === '\x1b' && Q.KEY_CODES.Up === '\x1b[A' && Q.KEY_CODES.Tab === '\t', 'key row codes');

  const sh = Q.shellState(), M = Q.PROMPT_MARK;
  ok(sh.output('Welcome\r\n~% ').plain && !sh.atPrompt, 'the system prompt at boot is recognized and is not yet ready for commands');
  ok(!sh.output(M.slice(0, 4)).prompt && sh.output(M.slice(4) + '$ ').prompt && sh.atPrompt, 'a prompt mark split across two reads is still seen');
  sh.input('cat\n'); ok(!sh.atPrompt, 'after Enter the shell is busy');
  ok(!sh.output('price: 5$ ').prompt && !sh.atPrompt, 'program output that looks like a prompt does not count');
  sh.input('\x03'); ok(sh.output('^C\r\n' + M + '$ ').prompt && sh.atPrompt, 'the prompt returns after Ctrl-C');
  sh.input('ech'); ok(sh.typed && sh.atPrompt, 'a half-typed line is known');
  sh.input('\x04'); ok(sh.atPrompt, 'Ctrl-D inside a line does not end the command');
  sh.input('\n'); sh.output(M + '$ '); sh.input('\x1b[24;80R'); ok(!sh.typed, 'the terminal answering the shell is not typing');

  const J = await load('judge');
  ok(J.codeLines('int f(void) {\n    return x;\n}') === 3 && J.codeLines('a\nb\n\n\n') === 2, 'lines of the reader\'s code, with or without a final newline');
  ok(J.relocateDiagnostics('main.c:13:1: error: e', 10, J.codeLines('a\nb\nc')) === 'line 3, col 1: error: e', 'an error on the last line is reported on that line');
}
/* ---- reliability: damaged records, batched changes, import preview, safety copies, pinch zoom, tabs, a terminal that cannot start */
const bundle = async (m, extra = {}) => {
  await build({ entryPoints: [src(m + '.ts')], bundle: true, format: 'esm', outfile: path.join(out, m + '.bundle.mjs'), logLevel: 'error', ...extra });
  return load(m);
};
const settle = () => new Promise((r) => setTimeout(r, 5));
/** Tells every store on this page that storage was changed by someone else. */
const changedElsewhere = () => (handlers.storage ?? []).forEach((f) => f({ key: null }));
{
  mem.clear(); full = false; events.length = 0;
  const good = { subs: [], draft: 'keep me', draftTs: 1 };
  const raw = JSON.stringify({ v: 1, data: { p: { 'c/good': good, 'c/bad': { subs: 'oops' }, 'c/null': null } } });
  mem.set('dn:practice', raw);
  const q = await load('practice');
  ok(q.getDraft('c/good') === 'keep me' && Object.keys(q.practice.get().p).join() === 'c/good', 'one damaged record does not empty the practice store');
  ok(mem.get('dn:practice:corrupt') === raw && q.practice.state === 'recovered' && Object.keys(JSON.parse(mem.get('dn:practice')).data.p).join() === 'c/good', 'the original is set aside whole and the rest is written back');
  await settle(); ok(events.includes('dn:storage-repaired'), 'and the reader is told');
  mem.clear(); ['', ':2', ':3'].forEach((n) => mem.set(`dn:practice:corrupt${n}`, 'earlier' + n)); mem.set('dn:practice', raw);
  const q2 = await load('practice');
  ok(q2.getDraft('c/good') === 'keep me' && q2.practice.state === 'locked' && !q2.setDraft('c/good', 'x') && mem.get('dn:practice') === raw, 'with no room for a copy the good records are shown and nothing is written');
  mem.clear(); mem.set('deepnotes:practice:v1', JSON.stringify({ v: 1, p: { 'c/good': good, 'c/bad': 7 } }));
  const q3 = await load('practice'); ok(q3.getDraft('c/good') === 'keep me' && !q3.practice.get().p['c/bad'] && !!mem.get('dn:practice:corrupt'), 'the same for data of the first release');

  mem.clear(); const p = await load('progress'); const seen = []; p.progress.subscribe((deferred) => seen.push(!!deferred));
  p.setScroll('a', 0.5); p.addActive(5); p.setDone('a', true);
  ok(seen.join() === 'true,true,false', 'subscribers can tell batched changes (scroll, time) from the others');
  p.progress.flush();
}
{
  mem.clear(); const lib = await load('backup');
  const sub = (ts, code) => ({ ts, verdict: 'Accepted', passed: 1, total: 1, ms: 1, code });
  const kept = (text, stdin) => ({ ts: 1, text, why: 'reset', ...(stdin === undefined ? {} : { stdin }) });
  const practice = (rec) => ({ practice: { p: { p1: rec } } });
  const lost = (here, file) => lib.preview(here, file).onlyHere.code;
  const full = { draft: 'd', subs: [sub(1, 's')], kept: [kept('k')] };
  ok(lost(practice(full), practice(full)) === 0, 'replacing with the same work removes nothing');
  ok(lost(practice(full), practice({ ...full, draft: 'other' })) === 1, 'a draft that is not in the file counts, though both have the problem');
  ok(lost(practice(full), practice({ ...full, subs: [sub(2, 't')] })) === 1, 'so does a submission');
  ok(lost(practice(full), practice({ draft: 'd', subs: [sub(1, 's')] })) === 1, 'and a kept version');
  ok(lost(practice(full), practice({ draft: 'x', subs: [sub(1, 's'), sub(2, 'd')], kept: [kept('k')] })) === 0, 'work that the file holds in another place is not lost');
  ok(lost(practice(full), { playground: { code: 'z', stdin: '', example: 0 } }) === 0, 'a part the file does not have is left alone');
  const pg = (code, stdin, more = []) => ({ playground: { code, stdin, example: 0, kept: more } });
  ok(lost(pg('a', '1'), pg('a', '2')) === 1 && lost(pg('a', '1', [kept('b', '')]), pg('a', '1')) === 1 && lost(pg('a', '1'), pg('b', '', [kept('a', '1')])) === 0, 'the playground is compared with its input and kept programs');
}
{
  // just enough of IndexedDB for one object store
  const rows = new Map(); let next = 1, broken = false;
  globalThis.indexedDB = { open() {
    const open = {};
    const transaction = () => {
      const tx = { objectStore: () => os }; let end;
      const request = (work) => { const r = {}; clearTimeout(end); queueMicrotask(() => { r.result = work(); r.onsuccess?.(); clearTimeout(end); end = setTimeout(() => tx.oncomplete?.(), 0); }); return r; };
      const os = {
        getAll: () => request(() => [...rows.values()].map((r) => ({ ...r }))),
        add: (v) => request(() => { const id = next++; rows.set(id, { ...v, id }); return id; }),
        put: (v) => request(() => { rows.set(v.id, { ...v }); return v.id; }),
        delete: (id) => request(() => { rows.delete(id); }),
        clear: () => request(() => { rows.clear(); }),
      };
      return tx;
    };
    queueMicrotask(() => { if (broken) { open.error = new Error('broken'); open.onerror?.(); } else { open.result = { transaction, close() {}, createObjectStore() {} }; open.onsuccess?.(); } });
    return open;
  } };
  mem.clear(); const safety = await bundle('safety');
  const data = (n) => { mem.set('dn:progress', JSON.stringify({ v: 1, data: { done: { ['x' + n]: 1 }, scroll: {}, days: {} } })); changedElsewhere(); };
  const reasons = async () => (await safety.listCopies()).map((c) => c.reason);
  const count = async (r) => (await reasons()).filter((x) => x === r).length;
  data(0); await safety.saveCopy('auto'); await safety.saveCopy('auto');
  ok((await reasons()).join() === 'auto', 'the same data is not copied twice');
  ok(await safety.saveCopy('before-erase') && (await reasons()).join() === 'before-erase', 'an identical copy takes the reason that protects it better');
  await safety.saveCopy('before-import'); await safety.saveCopy('auto');
  ok((await reasons()).join() === 'before-erase', 'and never a weaker one');
  const erased = (await safety.listCopies())[0].data;
  for (let i = 1; i <= 12; i++) { data(i); await safety.saveCopy(i % 2 ? 'before-restore' : 'before-import'); }
  ok((await safety.listCopies()).some((c) => c.data === erased) && await count('before-erase') === 1, 'later copies of other kinds do not push out the copy made before an erase');
  ok(await count('before-restore') >= 2 && await count('before-import') >= 2 && (await reasons()).length === 6, 'the newest two of each reason stay, six in all');
  for (let i = 20; i < 30; i++) { data(i); await safety.saveCopy('auto'); }
  ok(await count('auto') === 7 && await count('before-erase') === 1, 'seven daily copies, apart from the others');
  broken = true;
  let failed = false; try { await safety.listCopies(); } catch { failed = true; }
  const restore = await safety.restoreCopy(1);
  ok(failed && !restore.ok && /read/.test(restore.reason) && await safety.saveCopy('before-erase') === false, 'copies that cannot be read are not reported as none');
  await safety.dailyCopy(); ok(true, 'and the daily copy gives up quietly');
  delete globalThis.indexedDB;
}
{
  const kb = await bundle('keyboard');
  const saved = { window: globalThis.window, document: globalThis.document, add: globalThis.addEventListener };
  const vv = { height: 800, scale: 1, addEventListener() {} }, classes = new Set(), props = {};
  const classList = { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) };
  globalThis.window = { visualViewport: vv }; globalThis.addEventListener = () => {};
  globalThis.document = { querySelector: () => null, addEventListener() {}, body: { classList }, activeElement: { matches: () => true } };
  Object.assign(globalThis, { innerWidth: 400, innerHeight: 800, scrollY: 0 });
  const fit = kb.watchKeyboard({ classList, style: { setProperty: (k, v) => (props[k] = v) } }, { matches: true });
  Object.assign(vv, { height: 400, scale: 2 }); fit();
  ok(props['--pp-h'] === '800px' && !classes.has('kb-open'), 'pinch zoom does not shrink the problem screen');
  Object.assign(vv, { height: 450, scale: 1 }); fit();
  ok(props['--pp-h'] === '450px' && classes.has('kb-open'), 'the on-screen keyboard still does');
  globalThis.window = saved.window; globalThis.document = saved.document; globalThis.addEventListener = saved.add;
}
{
  const t = await bundle('tabs');
  let keydown, focused;
  const tab = (name) => ({ name, hidden: false, tabIndex: 0, attrs: {}, classList: { toggle() {} }, setAttribute(k, v) { this.attrs[k] = v; }, focus() { focused = name; }, click() { t.selectTab(tabs, (b) => b === this); } });
  const tabs = ['a', 'b', 'c'].map(tab);
  t.arrowKeys({ addEventListener: (_, f) => (keydown = f), querySelectorAll: () => tabs });
  t.selectTab(tabs, (b) => b.name === 'a');
  ok(tabs.map((b) => b.tabIndex).join() === '0,-1,-1' && tabs[0].attrs['aria-selected'] === 'true', 'only the chosen tab is in the Tab order');
  const press = (key, from) => { let stopped = false; keydown({ key, target: tabs[from], preventDefault: () => (stopped = true) }); return stopped; };
  ok(press('ArrowRight', 0) && focused === 'b' && tabs[1].tabIndex === 0, 'Right goes to the next tab and chooses it');
  press('ArrowLeft', 0); ok(focused === 'c', 'Left wraps around'); press('Home', 2); ok(focused === 'a', 'Home'); press('End', 0); ok(focused === 'c', 'End');
  ok(!press('ArrowDown', 0) && !press('a', 0), 'other keys are left alone');
}
{
  const stubs = { name: 'stubs', setup(b) {
    b.onResolve({ filter: /^v86$|\?url$|^\.\/download$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ loader: 'js', contents: a.path === 'v86'
      ? 'export class V86 { constructor(o) { this.o = o; globalThis.__emu = this; void o.wasm_fn({}).then(() => this.ready?.()); } add_listener(n, f) { if (n === "emulator-ready") this.ready = f; } destroy() { this.destroyed = true; } serial0_send() {} serial_send_bytes() {} }'
      : a.path === './download' ? 'export const download = async () => new ArrayBuffer(0);' : 'export default "v86.wasm";' }));
  } };
  const engine = await bundle('terminal-engine', { plugins: [stubs] });
  const files = (wasm) => ({ wasm, bios: new ArrayBuffer(0), vga: new ArrayBuffer(0), kernel: new ArrayBuffer(0), labs: new ArrayBuffer(0) });
  let error;
  const t0 = Date.now();
  await Promise.race([engine.startEngine(files({ not: 'a module' }), () => {}).catch((e) => (error = e)), new Promise((r) => setTimeout(r, 2000))]);
  await settle();
  ok(/could not start the emulator/.test(error?.message) && Date.now() - t0 < 1500 && globalThis.__emu.destroyed === true, 'an emulator core that cannot start fails at once and is destroyed');
  const empty = await WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
  const started = await engine.startEngine(files(empty), () => {});
  ok(typeof started.send === 'function' && !globalThis.__emu.destroyed, 'and one that starts is handed out');
}
process.exit(bad ? 1 : 0);
