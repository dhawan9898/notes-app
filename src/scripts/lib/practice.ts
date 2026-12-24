// Practice state: the reader's drafts and submissions per problem. Built on the versioned store.
import aliases from '../../data/id-aliases.json';
import { createStore, isObj } from './store';
import { addVersions, same, type Version } from './versions';

export type Verdict = 'Accepted' | 'Wrong Answer' | 'Compile Error' | 'Runtime Error' | 'Time Limit Exceeded';
export type Submission = { ts: number; verdict: Verdict; passed: number; total: number; ms: number; code: string };
/** `kept` holds drafts that were replaced; `review` is when a question was marked "Review again". */
export type Rec = { draft?: string; draftTs?: number; subs: Submission[]; solved?: number; review?: number; kept?: Version[] };
export type Practice = { p: Record<string, Rec> };
export const MAX_SUBMISSIONS = 25;
void aliases;

const isRec = (r: unknown) => isObj(r) && Array.isArray(r.subs);
const check = (d: unknown): d is Practice => isObj(d) && isObj(d.p) && Object.values(d.p).every(isRec);
/** One damaged record must not take every other problem's code with it. */
const repair = (d: unknown): Practice | null => (isObj(d) && isObj(d.p) ? ({ ...d, p: Object.fromEntries(Object.entries(d.p).filter(([, r]) => isRec(r))) } as Practice) : null);
export const practice = createStore<Practice>({
  key: 'dn:practice', version: 1, empty: () => ({ p: {} }), check, repair,
  legacy: { key: 'deepnotes:practice:v1', convert: (raw) => (isObj(raw) && raw.v === 1 && isObj(raw.p) ? { p: raw.p } : null) },
});

const rec = (d: Practice, id: string): Rec => (d.p[id] ||= { subs: [] });
export const getDraft = (id: string): string | undefined => practice.get().p[id]?.draft;
export const versions = (id: string): Version[] => practice.get().p[id]?.kept ?? [];

/** Keeps the draft of `r` that is about to become `next`, unless it can be had back anyway (a submission, or the starter). */
function keepDraft(r: Rec, next: string, why: Version['why'], starter?: string) {
  const old = r.draft;
  if (old === undefined || same(old, next) || (starter !== undefined && same(old, starter)) || r.subs.some((s) => same(s.code, old))) return;
  r.kept = addVersions(r.kept, [{ ts: r.draftTs ?? Date.now(), text: old, why }]);
}

/**
 * Saves the draft. The one it replaces is kept when `why` says the text was swapped out on purpose, or when it is not
 * the text this page last saw (`known`), which means it was changed somewhere else. Returns false if it was not stored.
 */
export function setDraft(id: string, text: string, o: { known?: string; why?: Version['why']; starter?: string } = {}): boolean {
  return practice.update((d) => {
    const r = rec(d, id);
    if (o.why) keepDraft(r, text, o.why, o.starter);
    else if ('known' in o && r.draft !== o.known) keepDraft(r, text, 'elsewhere', o.starter); // `known: undefined`: this page saw no draft
    r.draft = text; r.draftTs = Date.now();
  });
}
export const submissions = (id: string): Submission[] => practice.get().p[id]?.subs ?? [];
export const lastSubmission = (id: string) => submissions(id)[0];

/**
 * Records a submission. The submitted text becomes the draft too, unless the draft was edited after `since` (when the run
 * started). Returns false if it was not stored.
 */
export function addSubmission(id: string, s: Omit<Submission, 'ts'>, since = Date.now()): boolean {
  const sub: Submission = { ...s, ts: Date.now() };
  return practice.update((d) => {
    const r = rec(d, id);
    r.subs.unshift(sub); if (r.subs.length > MAX_SUBMISSIONS) r.subs.length = MAX_SUBMISSIONS;
    if (r.draft === undefined || (r.draftTs ?? 0) <= since) { keepDraft(r, s.code, 'submitted'); r.draft = s.code; r.draftTs = sub.ts; }
    if (s.verdict === 'Accepted' && !r.solved) r.solved = sub.ts;
  });
}

/* ---------- question problems: "I got it" / "Review again" ---------- */
export type Marks = Pick<Rec, 'solved' | 'review'>;
export const marks = (id: string): Marks => { const r = practice.get().p[id]; return { solved: r?.solved, review: r?.review }; };
export const setMarks = (id: string, m: Marks) => practice.update((d) => {
  const r = rec(d, id);
  if (m.solved) r.solved = m.solved; else delete r.solved;
  if (m.review) r.review = m.review; else delete r.review;
});
export const setSolved = (id: string, value: boolean) => setMarks(id, value ? { solved: marks(id).solved ?? Date.now() } : { review: marks(id).review });
export const setReview = (id: string) => setMarks(id, { review: Date.now() });

export type Status = 'solved' | 'review' | 'attempted' | 'todo';
export function status(id: string): Status {
  const r = practice.get().p[id];
  return r?.solved ? 'solved' : r?.review ? 'review' : r && (r.subs.length || r.draft) ? 'attempted' : 'todo';
}
export const solvedCount = (ids: readonly string[]) => ids.filter((i) => status(i) === 'solved').length;
