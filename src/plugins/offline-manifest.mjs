// Stamps the built service worker with a list of every file in the site and a hash of each, so that it can tell which saved files
// are still current after a release and can download a complete offline copy. Runs at the end of `astro build`.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const PLACEHOLDER = '/*__BUILD__*/null';
const CORE_PAGES = ['index.html', 'offline/index.html', 'learn/index.html', 'practice/index.html', 'you/index.html', 'search/index.html'];
const CORE_FILES = ['search-index.json', 'manifest.webmanifest', 'icon.svg'];
const SKIP = new Set(['sw.js', '404.html', 'runner/NOTICE.md']);
/** Large, lazily loaded parts of the site. A part is saved as a whole once the reader has used it (its marker is saved). */
const PARTS = {
  terminal: { marker: /^vm\/bzImage/, roots: /^_astro\/(terminal-engine|xterm|addon-fit|libv86|v86)\./, dir: 'vm/' },
  diagrams: { marker: /^_astro\/mermaid\.core\./, roots: /^_astro\/mermaid\.core\./ },
  compiler: { marker: 'runner/clang.wasm', dir: 'runner/' },
};

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

/** The build description of a built site: { version, files: { path: [hash, bytes] }, core: [path], parts: { name: { marker, files } } }. */
export function describeBuild(dist) {
  const files = {};
  for (const file of walk(dist).sort()) {
    const name = path.relative(dist, file).split(path.sep).join('/');
    if (SKIP.has(name) || name.split('/').some((s) => s.startsWith('.'))) continue;
    const data = fs.readFileSync(file);
    files[name] = [crypto.createHash('sha256').update(data).digest('hex').slice(0, 16), data.length];
  }
  const names = Object.keys(files), assets = names.filter((n) => n.startsWith('_astro/'));
  const text = (n) => fs.readFileSync(path.join(dist, n), 'utf8');
  const refs = new Map(assets.filter((n) => /\.(js|css)$/.test(n)).map((n) => { const t = text(n); return [n, assets.filter((a) => a !== n && t.includes(a.slice('_astro/'.length)))]; }));
  // everything an asset leads to, without entering `stop`
  const closure = (start, stop = () => false) => {
    const seen = new Set(), queue = start.filter((n) => !stop(n));
    while (queue.length) { const n = queue.pop(); if (seen.has(n)) continue; seen.add(n); queue.push(...(refs.get(n) ?? []).filter((m) => !stop(m))); }
    return seen;
  };
  const heavy = (n) => Object.values(PARTS).some((p) => p.roots?.test(n));
  const pageText = names.filter((n) => n.endsWith('.html')).map(text).join('\n');
  const shared = closure(assets.filter((a) => pageText.includes(a.slice('_astro/'.length))), heavy);
  const parts = {};
  for (const [name, p] of Object.entries(PARTS)) {
    const own = [...closure(assets.filter((a) => p.roots?.test(a)))].filter((a) => !shared.has(a));
    const list = [...own, ...(p.dir ? names.filter((n) => n.startsWith(p.dir)) : [])].sort();
    const marker = typeof p.marker === 'string' ? p.marker : list.find((n) => p.marker.test(n));
    if (marker && files[marker]) parts[name] = { marker, files: list };
  }
  const inPart = new Set(Object.values(parts).flatMap((p) => p.files));
  const core = [...CORE_PAGES, ...CORE_FILES, ...assets.filter((a) => shared.has(a) || !inPart.has(a))].filter((n) => files[n]);
  const version = crypto.createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 12);
  return { version, files, core, parts };
}

/** Writes the build description into dist/sw.js. `template` is the unstamped worker (public/sw.js). */
export function stamp(dist, template = fs.readFileSync(path.join(dist, 'sw.js'), 'utf8')) {
  if (!template.includes(PLACEHOLDER)) throw new Error('sw.js has no build placeholder');
  const build = describeBuild(dist);
  fs.writeFileSync(path.join(dist, 'sw.js'), template.replace(PLACEHOLDER, () => JSON.stringify(build)));
  return build;
}

export default function offlineManifest() {
  return {
    name: 'dn-offline-manifest',
    hooks: {
      'astro:build:done': ({ dir, logger }) => {
        const b = stamp(fileURLToPath(dir));
        logger.info(`offline manifest ${b.version}: ${Object.keys(b.files).length} files, ${b.core.length} core, parts: ${Object.keys(b.parts).join(', ') || 'none'}`);
      },
    },
  };
}
