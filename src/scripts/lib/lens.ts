// The bent edge of liquid glass: what passes behind a floating bar ([data-lens]) is refracted near its rim. It is an SVG displacement
// filter in backdrop-filter, which only Chromium draws (also in the Android app); elsewhere the bar keeps its plain blur.
// It costs more than a blur, so it watches the frames while the page scrolls and gives way to the blur on a device that cannot keep up.
import { settings } from './settings';

const NS = 'http://www.w3.org/2000/svg', KEY = 'dn:lens';
const BEZEL = 20, BEND = 34;                           // how wide the bent rim is, and how far it moves what is behind it (px)
let defs: SVGSVGElement | null = null, n = 0;

/** A picture whose red and green say how far each point is moved: nothing in the middle, more and more towards the rim. */
function map(w: number, h: number, r: number): string {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!, img = g.createImageData(w, h), d = img.data;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    const px = x + 0.5 - w / 2, py = y + 0.5 - h / 2, qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
    const ox = Math.max(qx, 0), oy = Math.max(qy, 0), len = Math.hypot(ox, oy);
    const inside = r - (len + Math.min(Math.max(qx, qy), 0));                  // distance to the rim
    const nx = len ? (ox / len) * Math.sign(px) : qx > qy ? Math.sign(px) : 0, ny = len ? (oy / len) * Math.sign(py) : qx > qy ? 0 : Math.sign(py);
    const k = Math.max(0, 1 - inside / BEZEL) ** 2;
    d[i] = 127.5 - 127.5 * nx * k; d[i + 1] = 127.5 - 127.5 * ny * k; d[i + 2] = 128; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL();
}

function fit(el: HTMLElement) {
  const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight), size = `${w}x${h}`;
  if (!w || !h || el.dataset.lens === size) return;
  const id = el.dataset.lensId ??= `dn-lens-${++n}`;
  defs ??= document.body.appendChild(document.createElementNS(NS, 'svg'));
  defs.setAttribute('width', '0'); defs.setAttribute('height', '0'); defs.setAttribute('aria-hidden', 'true'); defs.style.position = 'absolute';
  defs.querySelector(`#${id}`)?.remove();
  const f = document.createElementNS(NS, 'filter'); f.id = id;
  for (const [k, v] of Object.entries({ x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' })) f.setAttribute(k, String(v));
  const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, h / 2, w / 2);
  f.innerHTML = `<feImage href="${map(w, h, r)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" scale="${BEND * 2}" xChannelSelector="R" yChannelSelector="G"/>`;
  defs.append(f);
  el.dataset.lens = size; el.style.setProperty('backdrop-filter', `blur(6px) saturate(1.9) url(#${id})`);
}
const plain = (el: HTMLElement) => { el.dataset.lens = ''; el.style.removeProperty('backdrop-filter'); };

export function mountLens() {
  const bars = Array.from(document.querySelectorAll<HTMLElement>('[data-lens]'));
  const slow = () => { try { return sessionStorage.getItem(KEY) === 'off'; } catch { return false; } };
  if (!bars.length || !('chrome' in window || /Chrome\//.test(navigator.userAgent)) || typeof ResizeObserver === 'undefined') return;
  const wanted = () => document.documentElement.dataset.glass !== 'solid' && !matchMedia('(prefers-reduced-transparency: reduce)').matches && !slow();
  const paint = () => bars.forEach((b) => (wanted() ? fit(b) : plain(b)));
  const sizes = new ResizeObserver(paint); bars.forEach((b) => sizes.observe(b));
  settings.subscribe(() => requestAnimationFrame(paint));                     // solid or glass, or another look with other corners

  // the first scrolls are the measurement: with more than a quarter of 60 frames late, the lens goes for this visit
  let last = 0, frames = 0, late = 0, until = 0, running = false;
  const tick = (t: number) => {
    if (last) { frames++; if (t - last > 28) late++; }
    last = t;
    if (frames >= 60) { if (late > 15) { try { sessionStorage.setItem(KEY, 'off'); } catch { /* storage blocked */ } bars.forEach(plain); } removeEventListener('scroll', watch); return; }
    if (t < until) requestAnimationFrame(tick); else { running = false; last = 0; }
  };
  const watch = () => { until = performance.now() + 120; if (!running && wanted()) { running = true; requestAnimationFrame(tick); } };
  addEventListener('scroll', watch, { passive: true });
}
