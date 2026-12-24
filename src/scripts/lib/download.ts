// A download that reports how far it is and fails with a message instead of waiting for ever.
const STALL_MS = 30000;

export async function download(url: string, what: string, signal: AbortSignal, onBytes: (added: number) => void): Promise<ArrayBuffer> {
  const stall = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => stall.abort(), STALL_MS); };
  const stop = () => stall.abort();
  signal.addEventListener('abort', stop);
  try {
    alive();
    const res = await fetch(url, { signal: stall.signal });
    if (!res.ok) throw new Error(`Could not download ${what} (HTTP ${res.status}).`);
    if ((res.headers.get('content-type') || '').includes('text/html')) throw new Error(`Could not download ${what}: a web page arrived instead of the file.`);
    const reader = res.body!.getReader(), chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); size += value.length; alive(); onBytes(value.length);
    }
    const all = new Uint8Array(size);
    let at = 0;
    for (const c of chunks) { all.set(c, at); at += c.length; }
    return all.buffer;
  } catch (e) {
    if (stall.signal.aborted && !signal.aborted) throw new Error(`The download of ${what} stalled.`);
    if (e instanceof TypeError) throw new Error(`Could not download ${what}. You may be offline.`);
    throw e;
  } finally { clearTimeout(timer); signal.removeEventListener('abort', stop); }
}
