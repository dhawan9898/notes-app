// Safety copies: whole snapshots of the reader's data, kept in IndexedDB (which has far more room than localStorage).
// One is made each day the app is opened, and before anything replaces or erases data. Each can be restored.
import { snapshot, readBackup, applyBackup, holdsAnything, counts, describe, FORMAT, type Result } from './backup';

export type Reason = 'auto' | 'before-import' | 'before-erase' | 'before-restore';
export type Copy = { id: number; ts: number; reason: Reason; summary: string; data: string };
export const REASONS: Record<Reason, string> = { auto: 'Daily copy', 'before-import': 'Before an import', 'before-erase': 'Before erasing', 'before-restore': 'Before a restore' };
const KEEP_DAILY = 7, KEEP_OTHER = 6, KEEP_PER_REASON = 2;

const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
/** A database that never answers must not leave Import or Erase hanging without a word. */
const within = <T>(ms: number, p: Promise<T>) => Promise.race([p, new Promise<never>((_, fail) => setTimeout(() => fail(new Error('timeout')), ms))]);
const store = <T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => Promise<T>) => within(5000, transaction(mode, run));
async function transaction<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => Promise<T>): Promise<T> {
  const open = indexedDB.open('dn-safety', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('copies', { keyPath: 'id', autoIncrement: true });
  const db = await done(open);
  try {
    const tx = db.transaction('copies', mode);
    const committed = new Promise<void>((ok, fail) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => fail(tx.error); });
    const [result] = await Promise.all([run(tx.objectStore('copies')), committed]);
    return result;
  } finally { db.close(); }
}
const newestFirst = (a: Copy, b: Copy) => b.ts - a.ts || b.id - a.id;

/** Newest first. Rejects if the copies cannot be read, which must not look like there being none. */
export async function listCopies(): Promise<Copy[]> {
  return (await store('readonly', (s) => done(s.getAll() as IDBRequest<Copy[]>))).sort(newestFirst);
}
/** How much a copy's reason is worth when two copies would hold the same data. */
const RANK: Record<Reason, number> = { auto: 0, 'before-restore': 1, 'before-import': 2, 'before-erase': 3 };
/** Which copies (newest first) to delete. The newest few of each reason always stay, so that one kind cannot push out another. */
function extraCopies(copies: Pick<Copy, 'id' | 'reason'>[]): number[] {
  const seen: Partial<Record<Reason, number>> = {};
  const rows = copies.map((c) => { const n = (seen[c.reason] = (seen[c.reason] ?? 0) + 1); return { ...c, sure: n <= KEEP_PER_REASON }; });
  const daily = rows.filter((c) => c.reason === 'auto').slice(KEEP_DAILY);
  const other = rows.filter((c) => c.reason !== 'auto');
  let room = KEEP_OTHER - other.filter((c) => c.sure).length;
  return [...daily, ...other.filter((c) => !c.sure && room-- <= 0)].map((c) => c.id);
}
/** True when the current data is safe: copied, or there is nothing to lose. False if a copy could not be made. */
export async function saveCopy(reason: Reason): Promise<boolean> {
  try {
    const all = snapshot(), n = counts(all);
    // before something is replaced, anything counts; a daily copy is for work, so that empty days do not push good ones out
    const work = n.done || n.solved || n.code || Object.keys(all.progress.scroll).length;
    if (reason === 'auto' ? !work : !holdsAnything(all)) return true;
    const data = JSON.stringify({ format: FORMAT, v: 1, ...all });
    await store('readwrite', async (s) => {
      const read = async () => (await done(s.getAll() as IDBRequest<Copy[]>)).sort(newestFirst);
      const newest = (await read())[0];
      const added: Omit<Copy, 'id'> = { ts: Date.now(), reason, summary: describe(n), data };
      // the same data is not stored twice; the one copy takes the reason that protects it better
      if (newest?.data !== data) await done(s.add(added));
      else if (RANK[reason] > RANK[newest.reason]) await done(s.put({ ...added, id: newest.id }));
      else return;
      for (const id of extraCopies(await read())) await done(s.delete(id));
    });
    return true;
  } catch { return false; }
}
/** Makes today's copy if there is none yet. */
export async function dailyCopy(): Promise<void> {
  let copies: Copy[];
  try { copies = await listCopies(); } catch { return; }          // tried again on the next page
  const last = copies.find((c) => c.reason === 'auto');
  if (!last || new Date(last.ts).toDateString() !== new Date().toDateString()) await saveCopy('auto');
}
export async function restoreCopy(id: number): Promise<Result> {
  let copy: Copy | undefined;
  try { copy = (await listCopies()).find((c) => c.id === id); } catch { return { ok: false, reason: 'Could not read the safety copies, so nothing was changed.' }; }
  if (!copy) return { ok: false, reason: 'That copy is no longer there.' };
  const read = readBackup(copy.data);
  if (!read.ok) return read;
  if (!(await saveCopy('before-restore'))) return { ok: false, reason: 'Could not copy the current data first, so nothing was changed.' };
  return applyBackup(read.data, 'replace');
}
export async function deleteCopies(): Promise<void> {
  await store('readwrite', (s) => done(s.clear()));
}
