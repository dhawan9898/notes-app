// Web Worker: owns the WebAssembly C compiler so the page stays responsive. Messages in: { id, source, stdin, files }.
// Messages out: { id, status } while working, then { id, result } or { id, error }.
importScripts('cc.js');
const base = self.location.href.replace(/[^/]*$/, '');
const PARTS = { 'memfs.wasm': 'C library', 'sysroot.tar': 'C library', 'clang.wasm': 'compiler', 'lld.wasm': 'linker' };
const STALL_MS = 30000;                        // a download that brings nothing for this long has failed
let runner = null, current = 0, refetch = false;

// Downloads one part of the toolchain, reporting how far it is, and fails with a message a reader can act on.
async function loadBytes(name) {
  const part = PARTS[name] || name, abort = new AbortController();
  let timer;
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => abort.abort(), STALL_MS); };
  try {
    alive();
    const res = await fetch(base + name, { signal: abort.signal, cache: refetch ? 'reload' : 'default' });
    if (!res.ok) throw new Error(`Could not download the ${part} (HTTP ${res.status}).`);
    if ((res.headers.get('content-type') || '').includes('text/html')) throw new Error(`Could not download the ${part}: a web page arrived instead of the file.`);
    const reader = res.body.getReader(), chunks = [];
    let size = 0, told = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); size += value.length; alive();
      if (Date.now() - told > 250) { told = Date.now(); postMessage({ id: current, status: `Loading ${part} (${(size / 1048576).toFixed(1)} MB)…` }); }
    }
    const all = new Uint8Array(size);
    let at = 0;
    for (const c of chunks) { all.set(c, at); at += c.length; }
    return all.buffer;
  } catch (e) {
    if (abort.signal.aborted) throw new Error(`The ${part} download stalled.`);
    if (e instanceof TypeError) throw new Error(`Could not download the ${part}. You may be offline.`);
    throw e;
  } finally { clearTimeout(timer); }
}

// A damaged download must not be served again from the offline cache.
async function forget() {
  refetch = true;
  if (!self.caches) return;
  for (const key of await caches.keys()) {
    const cache = await caches.open(key);
    // the offline worker saves each file as name?h=hash
    for (const name of Object.keys(PARTS)) await cache.delete(base + name, { ignoreSearch: true });
  }
}

onmessage = async (e) => {
  const { id, source, stdin, files } = e.data;
  current = id;
  try {
    runner = runner || new CRunner({
      loadBytes, compileModule: (b) => WebAssembly.compile(b), now: () => performance.now(),
      onStatus: (m) => postMessage({ id: current, status: m }),
    });
    postMessage({ id, status: 'Starting…' });
    postMessage({ id, result: await runner.runC(source, { stdin, files }) });
  } catch (err) {
    runner = null;                       // a crashed compiler instance is not reused; the next run starts a fresh one
    let message = String((err && err.message) || err);
    if (err instanceof WebAssembly.CompileError) { message = 'The downloaded compiler files are damaged. They will be downloaded again.'; await forget().catch(() => {}); }
    postMessage({ id, error: message });
  }
};
