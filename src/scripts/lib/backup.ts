// One export/import format for everything the reader stored: progress, practice, playground and settings.
// A file is read and cleaned first (nothing is changed), then applied by merging with what is here or by replacing it.
import { progress, alias, type Progress, type Last } from './progress';
import { practice, MAX_SUBMISSIONS, type Practice, type Rec, type Submission, type Verdict } from './practice';
import { playground, isWritten, type Playground } from './playground';
import { settings, isSettings, emptySettings, LOOKS, type Settings } from './settings';
import { isObj, type Store } from './store';
import { addVersions, isVersion, same, MAX_MERGED } from './versions';

export const FORMAT = 'deepnotes-backup';
export type Backup = { progress?: Progress; practice?: Practice; settings?: Settings; playground?: Playground };
export type Mode = 'merge' | 'replace';
export type Result = { ok: true } | { ok: false; reason: string };

const PARTS = ['progress', 'practice', 'playground', 'settings'] as const;
const STORES: { [K in keyof Required<Backup>]: Store<NonNullable<Backup[K]>> } = { progress, practice, playground, settings };
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** A copy of everything stored on this device. */
export const snapshot = (): Required<Backup> => clone({ progress: progress.get(), practice: practice.get(), playground: playground.get(), settings: settings.get() });
export function exportAll(): string {
  const all: Backup = snapshot();
  if (!isWritten(all.playground!)) delete all.playground;
  return JSON.stringify({ format: FORMAT, v: 1, exported: new Date().toISOString(), ...all }, null, 2);
}

/* ---------------------------------------------------------------- reading a file: keep only known fields of the right type */
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const safeKey = (k: string) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype';
const VERDICTS: Verdict[] = ['Accepted', 'Wrong Answer', 'Compile Error', 'Runtime Error', 'Time Limit Exceeded'];
type Count = { skipped: number };

function numMap(v: unknown, c: Count): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, x] of Object.entries(isObj(v) ? v : {})) { if (safeKey(k) && typeof x === 'number' && Number.isFinite(x)) out[k] = x; else c.skipped++; }
  return out;
}
function readProgress(v: unknown, c: Count): Progress | null {
  if (!isObj(v) || !isObj(v.done) || !isObj(v.scroll) || !isObj(v.days)) return null;
  const out: Progress = { done: alias(numMap(v.done, c)), scroll: alias(numMap(v.scroll, c)), days: numMap(v.days, c) };
  const l = v.last;
  if (isObj(l) && typeof l.id === 'string' && typeof l.href === 'string') out.last = { id: l.id, title: str(l.title), href: l.href, track: str(l.track), ts: num(l.ts) };
  else if (l !== undefined) c.skipped++;
  return out;
}
function readRec(v: unknown, c: Count): Rec | null {
  if (!isObj(v) || !Array.isArray(v.subs)) return null;
  const rec: Rec = { subs: [] };
  for (const s of v.subs) {
    if (!isObj(s) || typeof s.code !== 'string') { c.skipped++; continue; }
    rec.subs.push({ ts: num(s.ts), verdict: VERDICTS.includes(s.verdict as Verdict) ? (s.verdict as Verdict) : 'Wrong Answer', passed: num(s.passed), total: num(s.total), ms: num(s.ms), code: s.code });
  }
  if (typeof v.draft === 'string') rec.draft = v.draft;
  if (num(v.draftTs)) rec.draftTs = num(v.draftTs);
  if (num(v.solved)) rec.solved = num(v.solved);
  if (num(v.review)) rec.review = num(v.review);
  if (Array.isArray(v.kept)) rec.kept = addVersions([], v.kept.filter(isVersion), MAX_MERGED);
  return rec;
}
function readPractice(v: unknown, c: Count): Practice | null {
  if (!isObj(v) || !isObj(v.p)) return null;
  const out: Practice = { p: {} };
  for (const [id, r] of Object.entries(v.p)) { const rec = safeKey(id) ? readRec(r, c) : null; if (rec) out.p[id] = rec; else c.skipped++; }
  return out;
}
function readPlayground(v: unknown): Playground | null {
  if (!isObj(v) || typeof v.code !== 'string' || typeof v.stdin !== 'string') return null;
  const out: Playground = { code: v.code, stdin: v.stdin, example: num(v.example) };
  if (num(v.ts)) out.ts = num(v.ts);
  if (Array.isArray(v.kept)) out.kept = addVersions([], v.kept.filter(isVersion), MAX_MERGED);
  return out;
}
function readSettings(v: unknown): Settings | null {
  if (!isSettings(v)) return null;
  const goal = v.goal ? { area: v.goal.area, level: v.goal.level } : null;
  return { theme: v.theme, text: v.text, motion: v.motion, glass: v.glass ?? 'glass', ...((LOOKS as readonly string[]).includes(v.look ?? '') ? { look: v.look } : {}), goal };
}

/** Checks a backup file without changing anything. `skipped` counts damaged entries that will not be imported. */
export function readBackup(text: string): { ok: true; data: Backup; exported: string; skipped: number } | { ok: false; reason: string } {
  let b: unknown;
  try { b = JSON.parse(text); } catch { return { ok: false, reason: 'The file is not valid JSON.' }; }
  if (!isObj(b) || b.format !== FORMAT) return { ok: false, reason: 'This is not a DeepNotes backup.' };
  if (b.v !== 1) return { ok: false, reason: 'This backup was made by a newer version of DeepNotes. Update the app or reload the page first.' };
  const c: Count = { skipped: 0 }, data: Backup = {};
  const readers = { progress: readProgress, practice: readPractice, playground: readPlayground, settings: readSettings };
  for (const part of PARTS) {
    if (b[part] === undefined) continue;
    const got = readers[part](b[part], c);
    if (!got) return { ok: false, reason: 'The backup contains data this version cannot read.' };
    (data as Record<string, unknown>)[part] = got;
  }
  return { ok: true, data, exported: str(b.exported), skipped: c.skipped };
}

/* ---------------------------------------------------------------- merging: keep everything; where both differ the newer wins */
function mergeMap(a: Record<string, number>, b: Record<string, number>, pick: (x: number, y: number) => number) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = Object.hasOwn(out, k) ? pick(out[k], v) : v;
  return out;
}
function mergeProgress(a: Progress, b: Progress): Progress {
  const newer = (x?: Last, y?: Last) => (!x ? y : !y ? x : y.ts > x.ts ? y : x);
  const last = newer(a.last, b.last);
  return { done: mergeMap(a.done, b.done, Math.min), scroll: mergeMap(a.scroll, b.scroll, Math.max), days: mergeMap(a.days, b.days, Math.max), ...(last ? { last } : {}) };
}
function mergeRec(a: Rec, b: Rec): Rec {
  const subs: Submission[] = [];
  for (const s of [...a.subs, ...b.subs].sort((x, y) => y.ts - x.ts)) if (!subs.some((o) => o.ts === s.ts && o.code === s.code)) subs.push(s);
  if (subs.length > MAX_SUBMISSIONS) subs.length = MAX_SUBMISSIONS;
  const [win, lose] = b.draft !== undefined && (a.draft === undefined || (b.draftTs ?? 0) > (a.draftTs ?? 0)) ? [b, a] : [a, b];
  const out: Rec = { subs };
  if (win.draft !== undefined) { out.draft = win.draft; if (win.draftTs) out.draftTs = win.draftTs; }
  const lost = lose.draft !== undefined && !same(lose.draft, win.draft ?? '') && !subs.some((s) => same(s.code, lose.draft!));
  // stamped with the time of the merge, so the cap on the list cannot drop it at once
  const kept = addVersions(a.kept, [...(b.kept ?? []), ...(lost ? [{ ts: Date.now(), text: lose.draft!, why: 'import' as const }] : [])], MAX_MERGED);
  if (kept.length) out.kept = kept;
  // the latest mark counts: "Review again" after "I got it" (or the other way round)
  const solved = [a.solved, b.solved].filter((x): x is number => !!x), review = Math.max(a.review ?? 0, b.review ?? 0);
  if (review && review > Math.max(0, ...solved)) out.review = review; else if (solved.length) out.solved = Math.min(...solved);
  return out;
}
function mergePractice(a: Practice, b: Practice): Practice {
  const p = { ...a.p };
  for (const [id, r] of Object.entries(b.p)) p[id] = Object.hasOwn(p, id) ? mergeRec(p[id], r) : r;
  return { p };
}
function mergePlayground(a: Playground, b: Playground): Playground {
  if (!isWritten(b)) return a;
  if (!isWritten(a)) return b;
  const [win, lose] = (b.ts ?? 0) > (a.ts ?? 0) ? [b, a] : [a, b];
  const lost = !same(lose.code, win.code) || lose.stdin !== win.stdin;
  const kept = addVersions(a.kept, [...(b.kept ?? []), ...(lost ? [{ ts: Date.now(), text: lose.code, stdin: lose.stdin, why: 'import' as const }] : [])], MAX_MERGED);
  return { ...win, ...(kept.length ? { kept } : {}) };
}
function mergeSettings(a: Settings, b: Settings): Settings {
  // a device that was never set up takes the backup's settings; otherwise its own stay
  return JSON.stringify(a) === JSON.stringify(emptySettings()) ? b : { ...a, goal: a.goal ?? b.goal };
}
export function merge(here: Required<Backup>, file: Backup): Required<Backup> {
  return {
    progress: file.progress ? mergeProgress(here.progress, file.progress) : here.progress,
    practice: file.practice ? mergePractice(here.practice, file.practice) : here.practice,
    playground: file.playground ? mergePlayground(here.playground, file.playground) : here.playground,
    settings: file.settings ? mergeSettings(here.settings, file.settings) : here.settings,
  };
}

/* ---------------------------------------------------------------- what an import would do, in numbers */
export type Counts = { done: number; solved: number; code: number };
const has = (r: Rec) => r.subs.length > 0 || !!r.draft?.trim() || !!r.kept?.length;
const ids = (b: Backup) => ({
  done: Object.keys(b.progress?.done ?? {}),
  solved: Object.entries(b.practice?.p ?? {}).filter(([, r]) => r.solved).map(([k]) => k),
  code: [...Object.entries(b.practice?.p ?? {}).filter(([, r]) => has(r)).map(([k]) => k), ...(b.playground && isWritten(b.playground) ? ['playground'] : [])],
});
export function counts(b: Backup): Counts { const i = ids(b); return { done: i.done.length, solved: i.solved.length, code: i.code.length }; }
/** True if putting `file` in the place of `here` would lose a draft, a submission or a kept version. */
function losesWork(here: Rec, file: Rec): boolean {
  const texts = [file.draft, ...file.subs.map((s) => s.code), ...(file.kept ?? []).map((v) => v.text)].filter((t): t is string => t !== undefined);
  const gone = (text: string) => !!text.trim() && !texts.some((t) => same(t, text));
  return (here.draft !== undefined && gone(here.draft))
    || here.subs.some((s) => !file.subs.some((o) => o.ts === s.ts && o.code === s.code))
    || (here.kept ?? []).some((v) => gone(v.text));
}
/** The same for the playground, where a program goes with its input. */
function losesPlayground(here: Playground, file: Playground): boolean {
  const texts = [{ text: file.code, stdin: file.stdin }, ...(file.kept ?? [])];
  return [{ text: here.code, stdin: here.stdin }, ...(here.kept ?? [])].some((v) => !texts.some((t) => same(t.text, v.text) && (t.stdin ?? '') === (v.stdin ?? '')));
}
/** The places that both have, where replacing would still lose something written here. */
function overwritten(here: Backup, file: Backup): string[] {
  const out = Object.entries(here.practice?.p ?? {}).filter(([id, r]) => file.practice && Object.hasOwn(file.practice.p, id) && has(file.practice.p[id]) && losesWork(r, file.practice.p[id])).map(([id]) => id);
  if (here.playground && file.playground && isWritten(here.playground) && isWritten(file.playground) && losesPlayground(here.playground, file.playground)) out.push('playground');
  return out;
}
/** `adds`: what the file has that this device does not. `onlyHere`: what replacing would remove from this device. */
export function preview(here: Backup, file: Backup): { adds: Counts; onlyHere: Counts } {
  const a = ids(here), b = ids(file);
  const diff = (x: ReturnType<typeof ids>, y: ReturnType<typeof ids>): Counts => {
    const n = (k: keyof Counts) => x[k].filter((id) => !y[k].includes(id)).length;
    return { done: n('done'), solved: n('solved'), code: n('code') };
  };
  // a part the file does not have is left alone by both ways of importing
  const inFile = (k: keyof Counts, id: string) => (k === 'done' ? !!file.progress : id === 'playground' && k === 'code' ? !!file.playground : !!file.practice);
  const onlyHere = (k: keyof Counts) => a[k].filter((id) => inFile(k, id) && !b[k].includes(id)).length;
  return { adds: diff(b, a), onlyHere: { done: onlyHere('done'), solved: onlyHere('solved'), code: onlyHere('code') + overwritten(here, file).length } };
}
export const describe = (c: Counts) => `${c.done} completed ${c.done === 1 ? 'lesson or lab' : 'lessons and labs'}, ${c.solved} solved ${c.solved === 1 ? 'problem' : 'problems'}, code saved in ${c.code} ${c.code === 1 ? 'place' : 'places'}`;

/* ---------------------------------------------------------------- applying: all of it or none of it */
const LOCKED = 'Data from a newer version of DeepNotes is stored here, so nothing was changed. Update the app or reload first.';
/** Runs `write` on each part in turn. If one fails, the parts already written are put back. */
function allOrNothing(parts: (typeof PARTS)[number][], write: (part: (typeof PARTS)[number], store: Store<unknown>) => boolean): Result {
  const at = (part: (typeof PARTS)[number]) => STORES[part] as unknown as Store<unknown>;
  parts.forEach((part) => at(part).flush());
  if (parts.some((part) => { at(part).get(); return at(part).state === 'locked'; })) return { ok: false, reason: LOCKED };
  const before = snapshot(), written: (typeof PARTS)[number][] = [];
  for (const part of parts) {
    if (!write(part, at(part))) {
      const back = written.reverse().map((done) => at(done).replace(before[done])).every(Boolean);
      return { ok: false, reason: back ? 'Could not save: storage is full or blocked. Nothing was changed.' : 'Could not save: storage is full or blocked. Some data was changed: restore the latest safety copy.' };
    }
    written.push(part);
  }
  return { ok: true };
}
export function applyBackup(file: Backup, mode: Mode): Result {
  PARTS.forEach((part) => STORES[part].flush());
  const next: Backup = mode === 'merge' ? merge(snapshot(), file) : file;
  return allOrNothing(PARTS.filter((part) => next[part] !== undefined), (part, store) => store.replace(next[part]));
}
export function importAll(text: string, mode: Mode = 'merge'): Result {
  const r = readBackup(text);
  return r.ok ? applyBackup(r.data, mode) : r;
}
/** Erases progress, saved code and the playground. Settings stay. */
export const resetAll = (): Result => allOrNothing(['progress', 'practice', 'playground'], (_, store) => store.reset());
/** True if anything differs from a device that was never used. */
export function holdsAnything(b: Required<Backup>): boolean {
  const { done, scroll, days, last } = b.progress;
  return !!(last || Object.keys(done).length || Object.keys(scroll).length || Object.keys(days).length || Object.keys(b.practice.p).length) || isWritten(b.playground) || JSON.stringify(b.settings) !== JSON.stringify(emptySettings());
}
