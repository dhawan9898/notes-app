// Earlier versions of something the reader wrote, kept when it is replaced so that no overwrite is final.
import { isObj } from './store';

export type Version = { ts: number; text: string; why: 'reset' | 'loaded' | 'submitted' | 'restored' | 'import' | 'elsewhere'; stdin?: string };
export const MAX_VERSIONS = 10;
export const WHY: Record<Version['why'], string> = { reset: 'Before a reset', loaded: 'Before loading other code', submitted: 'Before a submission', restored: 'Before restoring', import: 'From a backup', elsewhere: 'Changed in another window' };

/** Same text apart from trailing white space. */
export const same = (a: string, b: string) => a.replace(/\s+$/, '') === b.replace(/\s+$/, '');
/** A merge of two devices may hold both lists for a while; the next addition trims to MAX_VERSIONS. */
export const MAX_MERGED = 2 * MAX_VERSIONS;
/** Newest first, one entry per text (and input), at most `max`. Blank text is not worth keeping. */
export function addVersions(list: Version[] | undefined, more: Version[], max = MAX_VERSIONS): Version[] {
  const out: Version[] = [];
  for (const v of [...more, ...(list ?? [])].sort((a, b) => b.ts - a.ts)) {
    if (v.text.trim() && !out.some((o) => same(o.text, v.text) && (o.stdin ?? '') === (v.stdin ?? ''))) out.push(v);
  }
  return out.slice(0, max);
}
export const isVersion = (v: unknown): v is Version => isObj(v) && typeof v.ts === 'number' && Number.isFinite(v.ts) && typeof v.text === 'string' && Object.hasOwn(WHY, v.why as string) && (v.stdin === undefined || typeof v.stdin === 'string');
