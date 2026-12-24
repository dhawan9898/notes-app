// DeepNotes service worker: the site works offline for what the reader has opened, and for everything after "Download everything".
//
// The build writes the list of all files and their hashes into BUILD (src/plugins/offline-manifest.mjs), so every release changes
// this file, and each saved copy is stored under its path and hash:
//  - a new release downloads only what changed, before it takes over; if that fails, the previous complete copy stays in use
//  - scripts, styles, compiler and Linux files: the saved copy first (it is exactly the file of this release)
//  - pages: the network first, the saved copy when offline or when the network has not answered in a few seconds
//  - a download is saved only if its hash matches, so a half-published release can never be mixed into the saved copy
const BUILD = /*__BUILD__*/null;                      // null with `astro dev`: the worker then does nothing
const FILES = 'dn-files', META = 'dn-meta';
const LEGACY = ['dn-pages-v2', 'dn-assets-v2', 'dn-misc-v2'];
const SLOW_MS = 3000;

const scope = () => new URL(self.registration.scope);
/** "c/index.html" is fetched as ".../c/". */
const urlOf = (path) => new URL(path.replace(/(^|\/)index\.html$/, '$1') || './', scope()).href;
const plainKey = (path) => new URL(path, scope()).href;
const keyOf = (path) => `${plainKey(path)}?h=${BUILD.files[path][0]}`;
const known = (path) => Object.prototype.hasOwnProperty.call(BUILD.files, path);
function pathOf(href) {
  const url = new URL(href), root = scope();
  if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) return null;
  let path = url.pathname.slice(root.pathname.length);
  try { path = decodeURIComponent(path); } catch { return null; }
  return !path || path.endsWith('/') ? `${path}index.html` : path;
}

const hashOf = async (data) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');

/** Saves a response as `path`, if it really is this release's copy of it. */
async function save(cache, path, res) {
  if (!res.ok) return false;
  const data = await res.arrayBuffer();
  if ((await hashOf(data)) !== BUILD.files[path][0]) return false;
  await cache.put(keyOf(path), new Response(data, { status: 200, headers: res.headers }));
  return true;
}

/** Makes sure `path` is saved: from the old worker's caches if it is unchanged there, else from the network. Throws if it cannot. */
async function ensure(cache, path, legacy = []) {
  if (await cache.match(keyOf(path), { ignoreVary: true })) return;
  for (const old of legacy) {
    const hit = await old.match(urlOf(path), { ignoreVary: true });
    if (hit && (await save(cache, path, hit))) return;
  }
  const res = await fetch(urlOf(path), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: the server answered ${res.status}`);
  if (!(await save(cache, path, res))) throw new Error(`${path}: the server has a different version, a new release may be on its way`);
}

async function pool(items, size, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => { while (queue.length) await work(queue.shift()); }));
}

const meta = () => caches.open(META);
const wantsAll = async () => !!(await (await meta()).match(plainKey('__offline')));

/** What a new release has to hold before it takes over: the core, whatever was saved before, and everything if the reader asked. */
async function wanted(cache, legacy) {
  if (await wantsAll()) return Object.keys(BUILD.files);
  const saved = new Set();
  for (const store of [cache, ...legacy]) for (const req of await store.keys()) { const path = pathOf(req.url); if (path) saved.add(path); }
  const want = new Set(BUILD.core);
  for (const path of saved) if (known(path)) want.add(path);
  // a part's marker can have a hashed name that changes between releases, so the previous release's marker counts too
  const before = await (await meta()).match(plainKey('__build'));
  const previous = before ? (await before.json()).parts : {};
  for (const [name, part] of Object.entries(BUILD.parts)) {
    if ([part.marker, previous[name]?.marker].some((m) => saved.has(m))) for (const path of part.files) want.add(path);
  }
  return [...want];
}

async function legacyCaches() {
  const names = await caches.keys();
  return Promise.all(LEGACY.filter((n) => names.includes(n)).map((n) => caches.open(n)));
}

self.addEventListener('install', (e) => {
  if (!BUILD) { self.skipWaiting(); return; }
  e.waitUntil((async () => {
    const cache = await caches.open(FILES), legacy = await legacyCaches();
    await pool(await wanted(cache, legacy), 6, (path) => ensure(cache, path, legacy));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  if (BUILD) {
    const cache = await caches.open(FILES), store = await meta();
    const before = await store.match(plainKey('__build'));
    const previous = before ? (await before.json()) : null;
    const current = new Set(Object.keys(BUILD.files).map(keyOf));
    // a page that was open during the update still asks for the previous release's scripts, so keep those for one release
    const open = new Set(Object.entries(previous?.files || {}).filter(([p]) => p.startsWith('_astro/')).map(([p, [h]]) => `${plainKey(p)}?h=${h}`));
    for (const req of await cache.keys()) if (!current.has(req.url) && !open.has(req.url)) await cache.delete(req);
    if (previous?.version !== BUILD.version) await store.put(plainKey('__build'), new Response(JSON.stringify(BUILD)));
    // only this app's caches: other sites on the same origin keep theirs
    for (const name of await caches.keys()) if (name.startsWith('dn-') && name !== FILES && name !== META) await caches.delete(name);
  }
  await self.clients.claim();
})()));

const anyCopy = async (cache, path) => cache.match(plainKey(path), { ignoreSearch: true, ignoreVary: true });

async function page(event, request, path) {
  const cache = await caches.open(FILES);
  const network = fetch(request);
  if (known(path)) event.waitUntil(network.then((res) => save(cache, path, res.clone())).catch(() => {}));
  const saved = (known(path) && (await cache.match(keyOf(path), { ignoreVary: true }))) || (await anyCopy(cache, path));
  if (saved) {
    const first = await Promise.race([network.catch(() => null), new Promise((done) => setTimeout(done, SLOW_MS, null))]);
    return first && first.status < 500 ? first : saved;
  }
  try { return await network; } catch {
    const url = new URL(request.url);
    if (!url.pathname.endsWith('/') && known(`${path}/index.html`)) return Response.redirect(`${url.pathname}/${url.search}`, 302);
    return (await cache.match(keyOf('offline/index.html'), { ignoreVary: true })) || Response.error();
  }
}

async function file(event, request, path) {
  const cache = await caches.open(FILES);
  if (known(path)) {
    const hit = await cache.match(keyOf(path), { ignoreVary: true });
    if (hit) return hit;
  } else if (path.startsWith('_astro/')) {
    const hit = await anyCopy(cache, path);
    if (hit) return hit;
  }
  try {
    const res = await fetch(request, { cache: 'no-cache' });
    if (known(path)) event.waitUntil(save(cache, path, res.clone()).catch(() => {}));
    return res;
  } catch (error) {
    const old = await anyCopy(cache, path);
    if (old) return old;
    throw error;
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (!BUILD || req.method !== 'GET' || req.headers.has('range')) return;
  const path = pathOf(req.url);
  if (path === null || path === 'sw.js') return;
  // the search index is content, like a page: the newest one when the network has it
  e.respondWith(req.mode === 'navigate' || path === 'search-index.json' ? page(e, req, path) : file(e, req, path));
});

/* ---------- messages from the pages (src/scripts/offline.ts, src/scripts/lib/sw-client.ts) ---------- */
async function status(cache) {
  const have = new Set((await cache.keys()).map((r) => r.url));
  const all = Object.entries(BUILD.files);
  return {
    version: BUILD.version,
    offline: await wantsAll(),
    count: all.length,
    bytes: all.reduce((n, [, [, size]]) => n + size, 0),
    missing: all.filter(([path]) => !have.has(keyOf(path))).map(([path, [, size]]) => [path, size]),
  };
}

const actions = {
  status,
  /** "Download everything": remembered, so that later releases download their changes by themselves. */
  async keep() { await (await meta()).put(plainKey('__offline'), new Response('1')); return {}; },
  async save(cache, { path }) { if (known(path)) await ensure(cache, path); return {}; },
  async remove(cache) {
    await (await meta()).delete(plainKey('__offline'));
    const core = new Set(BUILD.core.map(keyOf));
    for (const req of await cache.keys()) if (!core.has(req.url)) await cache.delete(req);
    return {};
  },
  /** The first visit loaded its files before this worker was in charge: save them now. */
  async seen(cache, { urls }) {
    const paths = new Set(urls.map(pathOf).filter((p) => p !== null && known(p)));
    await pool([...paths], 4, (path) => ensure(cache, path).catch(() => {}));
    return {};
  },
};

self.addEventListener('message', (e) => {
  const message = e.data || {}, port = e.ports[0];
  if (!BUILD || !Object.prototype.hasOwnProperty.call(actions, message.type)) return;
  e.waitUntil((async () => {
    try { port?.postMessage(await actions[message.type](await caches.open(FILES), message)); }
    catch (error) { port?.postMessage({ error: String(error?.message || error), name: error?.name }); }
  })());
});
