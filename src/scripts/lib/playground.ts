// What the reader has in the C playground. It lives here, not in the page script, so backup and erase include it.
import { createStore, isObj } from './store';
import type { Version } from './versions';

/** `ts` is when the reader last changed it; `kept` holds code that was replaced by an example or a backup. */
export type Playground = { code: string; stdin: string; example: number; ts?: number; kept?: Version[] };
export const playground = createStore<Playground>({
  key: 'dn:playground', version: 1, empty: () => ({ code: '', stdin: '', example: 0 }),
  check: (d): d is Playground => isObj(d) && typeof d.code === 'string' && typeof d.stdin === 'string' && typeof d.example === 'number',
  legacy: { key: 'deepnotes:playground:v1', convert: (r) => (isObj(r) && typeof r.code === 'string' ? { code: r.code, stdin: String(r.stdin ?? ''), example: 0 } : null) },
});
/** False until something has been written, so the page shows the first example. */
export const isWritten = (p: Playground) => p.ts !== undefined || p.code !== '' || p.stdin !== '';
