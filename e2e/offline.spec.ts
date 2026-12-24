import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

// The offline copy (public/sw.js). Each test has its own server over dist/, on its own port (so its own saved copy), and can switch
// it off, make it stop answering, or publish a "new release". Switching the server off is what "network off" means here: the
// browser's own offline switch does not reliably reach a service worker.

test.use({ serviceWorkers: 'allow' });

const DIST = path.resolve('dist');
const BASE = `${process.env.BASE ?? ''}`.replace(/\/*$/, '/').replace(/^\/*/, '/');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json',
};

type Server = { url: string; mode: 'up' | 'down' | 'stalled'; files: Map<string, string>; seen: string[]; close(): void };

async function serve(): Promise<Server> {
  const s = { mode: 'up', files: new Map<string, string>(), seen: [] } as unknown as Server;
  const server = http.createServer((req, res) => {
    if (s.mode === 'down') return void req.socket.destroy();
    if (s.mode === 'stalled') return;
    let name = decodeURIComponent(new URL(req.url!, 'http://x').pathname);
    if (!name.startsWith(BASE)) return void res.writeHead(404).end();
    name = name.slice(BASE.length);
    if (!name || name.endsWith('/')) name += 'index.html';
    s.seen.push(name);
    const file = path.join(DIST, name), replaced = s.files.get(name);
    if (replaced === undefined && !(fs.existsSync(file) && fs.statSync(file).isFile())) return void res.writeHead(404, { 'content-type': 'text/html' }).end('<h1>404</h1>');
    res.writeHead(200, { 'content-type': TYPES[path.extname(name)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    if (replaced !== undefined) res.end(replaced); else fs.createReadStream(file).pipe(res);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  s.url = `http://localhost:${(server.address() as AddressInfo).port}${BASE}`;
  s.close = () => { server.closeAllConnections(); server.close(); };
  return s;
}

type Build = { version: string; files: Record<string, [string, number]>; core: string[]; parts: Record<string, { marker: string; files: string[] }> };
const worker = fs.existsSync(path.join(DIST, 'sw.js')) ? fs.readFileSync(path.join(DIST, 'sw.js'), 'utf8') : '';
const LINE = /const BUILD = (\{.*\});/;
const build = (): Build => JSON.parse(worker.match(LINE)![1]!);

/** Publishes changed files as a new release: their new content, and a worker that lists their new hashes. */
function release(server: Server, changed: Record<string, string>, { published = true } = {}) {
  const next = build();
  for (const [name, content] of Object.entries(changed)) {
    next.files[name] = [createHash('sha256').update(content).digest('hex').slice(0, 16), Buffer.byteLength(content)];
    if (published) server.files.set(name, content);
  }
  next.version = `test-${Date.now()}`;
  server.files.set('sw.js', worker.replace(LINE, () => `const BUILD = ${JSON.stringify(next)};`));
}

let server: Server;
test.beforeEach(async () => { server = await serve(); });
test.afterEach(() => server.close());

/** Opens a page and waits until the worker is in charge and the core is saved. */
async function visit(page: Page, name = '') {
  await page.goto(server.url + name);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((done) => navigator.serviceWorker.addEventListener('controllerchange', done, { once: true }));
  });
}
const saved = (page: Page) => page.evaluate(async () => (await (await caches.open('dn-files')).keys()).map((r) => r.url));
const has = async (page: Page, name: string) => (await saved(page)).some((u) => u.split('?')[0]!.endsWith(`${BASE}${name}`));
async function update(page: Page) {
  return page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    await registration.update();
    const next = registration.installing ?? registration.waiting;
    if (!next) return registration.active!.state;
    return new Promise<string>((done) => next.addEventListener('statechange', () => { if (['activated', 'redundant'].includes(next.state)) done(next.state); }));
  });
}
function errorsOf(context: BrowserContext) {
  const errors: string[] = [];
  context.on('weberror', (e) => errors.push(e.error().message));
  context.on('console', (m) => { if (m.type() === 'error') errors.push(`${m.text()} ${m.location().url}`); });
  return errors;
}
async function downloadAll(page: Page) {
  await visit(page, 'you/');
  await page.getByRole('button', { name: 'Download everything' }).click();
  await expect(page.locator('[data-offline-state]')).toContainText('Everything is saved on this device', { timeout: 90_000 });
}

test('after "Download everything" every page type, the compiler and Linux work with the network off', async ({ page, context }) => {
  test.setTimeout(240_000);
  await downloadAll(page);
  server.mode = 'down';
  const errors = errorsOf(context);

  const names = Object.keys(build().files);
  const lab = names.find((n) => n.startsWith('practice/labs/') && n.split('/').length > 3)!;
  const pathPage = names.find((n) => n.startsWith('paths/') && n.split('/').length > 2)!;
  const pages = ['', 'start/', 'learn/', 'c/', 'c/getting-started/c-from-zero/', 'paths/', pathPage, 'practice/', 'practice/labs/', lab,
    'practice/terminal/', 'practice/playground/', 'practice/c/popcount/', 'you/', 'search/', 'glossary/', 'about/', 'offline/'];
  for (const name of pages) {
    const response = await page.goto(server.url + name.replace(/index\.html$/, ''));
    expect(response?.status(), name).toBe(200);
    await expect(page.locator('h1').first(), name).toBeAttached();
  }
  // and every other file of the site can be read, not only the sample above
  const unreadable = await page.evaluate(async (all) => {
    const bad: string[] = [];
    for (const [url] of all) { const r = await fetch(url).catch(() => null); if (!r?.ok) bad.push(url); else await r.arrayBuffer(); }
    return bad;
  }, names.map((n) => [server.url + n.replace(/(^|\/)index\.html$/, '$1')]));
  expect(unreadable).toEqual([]);

  // a diagram (loaded on demand), a search, the compiler and the terminal
  await page.goto(`${server.url}networking/routing/bgp-fundamentals/`);
  await expect(page.locator('.diagram svg').first()).toBeAttached({ timeout: 30_000 });
  await page.goto(`${server.url}search/`);
  await page.getByRole('searchbox', { name: 'Search' }).fill('pointer');
  await expect(page.locator('[data-results] a').first()).toBeVisible();
  await page.goto(`${server.url}practice/playground/`);
  await page.locator('[data-pg-run]').click();
  await expect(page.locator('[data-pg-out]')).toContainText('exit code 0', { timeout: 90_000 });
  await page.goto(`${server.url}practice/terminal/`);
  await page.locator('[data-t-boot]').click();
  await expect(page.locator('[data-t-status]')).toHaveText('Linux is running', { timeout: 90_000 });

  expect(errors).toEqual([]);
});

test('the first page opened is saved, and an unopened page says so instead of failing', async ({ page }) => {
  await visit(page, 'c/getting-started/c-from-zero/');
  await expect.poll(() => has(page, 'c/getting-started/c-from-zero/index.html')).toBe(true);
  server.mode = 'down';
  await page.reload();
  await expect(page.locator('h1')).not.toContainText('not saved');
  await expect(page.locator('.prose')).toBeVisible();
  await page.goto(`${server.url}glossary/`);
  await expect(page.locator('h1')).toHaveText('This page is not saved on this device');
  await page.getByRole('link', { name: 'Go to Home' }).click();
  await expect(page.locator('.home-top .hero-card')).toBeVisible();                // a lesson was opened, so Home is the returning reader's
});

test('a saved page opens when the connection stalls', async ({ page }) => {
  await visit(page);
  await page.goto(`${server.url}c/`);
  await expect.poll(() => has(page, 'c/index.html')).toBe(true);
  server.mode = 'stalled';
  const start = Date.now();
  await page.reload();
  await expect(page.locator('h1').first()).toBeVisible();
  expect(Date.now() - start).toBeLessThan(12_000);
});

test('a new release replaces what changed, keeps the rest and drops old files', async ({ page }) => {
  test.setTimeout(180_000);
  await downloadAll(page);
  const before = await saved(page);
  const lesson = 'about/index.html', script = 'runner/cc.js';     // the compiler's scripts keep their names between releases
  const html = fs.readFileSync(path.join(DIST, lesson), 'utf8').replace(/<h1([^>]*)>[^<]*<\/h1>/, '<h1$1>Second release</h1>');
  const newer = (name: string) => `${fs.readFileSync(path.join(DIST, name), 'utf8')}\n// second release\n`;
  release(server, { [lesson]: html, [script]: newer(script), 'runner/worker.js': newer('runner/worker.js') });
  server.seen.length = 0;
  expect(await update(page)).toBe('activated');
  expect(server.seen.filter((n) => n !== 'sw.js').sort()).toEqual([lesson, script, 'runner/worker.js']);        // nothing unchanged was downloaded again
  await expect.poll(async () => (await saved(page)).length).toBe(before.length);              // the old copies are gone
  server.mode = 'down';
  await page.goto(`${server.url}about/`);
  await expect(page.locator('h1')).toHaveText('Second release');
  for (const name of [script, 'runner/worker.js']) expect(await page.evaluate(async (u) => (await fetch(u)).text(), server.url + name)).toContain('// second release');
});

test('a half-published release is refused and the saved copy stays whole', async ({ page }) => {
  await visit(page, 'you/');
  await page.goto(`${server.url}about/`);
  await expect.poll(() => has(page, 'about/index.html')).toBe(true);
  const title = await page.locator('h1').textContent();
  release(server, { 'about/index.html': '<h1>not yet published</h1>' }, { published: false });
  expect(await update(page)).toBe('redundant');
  server.mode = 'down';
  await page.reload();
  await expect(page.locator('h1')).toHaveText(title!);
});

// a cut-down copy of the worker that shipped before this one: same cache names, no messages
const OLD_WORKER = `
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => e.respondWith((async () => {
  const cache = await caches.open(e.request.mode === 'navigate' ? 'dn-pages-v2' : 'dn-assets-v2');
  const res = await fetch(e.request); if (res.ok) await cache.put(e.request, res.clone()); return res;
})()));`;

test('a reader of the previous version keeps the pages they had opened', async ({ page }) => {
  server.files.set('sw.js', OLD_WORKER);
  await visit(page);
  await page.goto(`${server.url}glossary/`);
  await expect.poll(() => page.evaluate(() => caches.has('dn-pages-v2'))).toBe(true);
  server.files.delete('sw.js');
  await page.goto(`${server.url}you/`);
  await expect(page.getByRole('button', { name: 'Download everything' })).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => has(page, 'glossary/index.html')).toBe(true);
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).sort())).toEqual(['dn-files', 'dn-meta']);
  server.mode = 'down';
  await page.goto(`${server.url}glossary/`);
  await expect(page.locator('h1')).not.toContainText('not saved');
});

test('a download can be removed, and saved work is untouched', async ({ page }) => {
  test.setTimeout(180_000);
  await downloadAll(page);
  await page.evaluate(() => localStorage.setItem('dn:test-marker', '1'));
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Remove download' }).click();
  await expect(page.locator('[data-offline-state]')).toContainText('Not downloaded');
  expect(await has(page, 'runner/clang.wasm')).toBe(false);
  expect(await has(page, 'you/index.html')).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('dn:test-marker'))).toBe('1');
});
