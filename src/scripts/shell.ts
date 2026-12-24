// Loaded on every page: theme and preferences, global shortcuts, storage warnings, the Android link fix, and lazy loading of the
// progress runtime only on pages that use it.
import { settings, apply, setTheme } from './lib/settings';
import { appUrl, inApp, toast, go, href } from './lib/ui';
import { registerWorker } from './lib/sw-client';

/* ---------- preferences (the inline script in <head> has already applied them before first paint) ---------- */
const dark = matchMedia('(prefers-color-scheme: dark)');
function paintTheme() {
  apply();
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', document.documentElement.dataset.theme === 'dark' ? '#070a12' : '#f4f6fb');
}
settings.subscribe(paintTheme);
dark.addEventListener('change', () => { if (settings.get().theme === 'system') paintTheme(); });
paintTheme();
document.querySelectorAll<HTMLElement>('[data-theme-toggle]').forEach((b) => b.addEventListener('click', () => {
  const now = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  // a cross-fade where the browser supports view transitions (types need Chrome 125+); otherwise switch at once
  const d = document as Document & { startViewTransition?: (o: unknown) => unknown };
  const reduce = document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (d.startViewTransition && !reduce) { try { d.startViewTransition({ update: () => setTheme(now), types: ['theme'] }); return; } catch { /* old signature */ } }
  setTheme(now);
}));

/* ---------- Android app: the system bars are transparent, so their icons must contrast with the app's theme, not the phone's ---------- */
if (inApp()) void import('@capacitor/core').then(({ SystemBars, SystemBarsStyle }) => {
  // Below WebView 140 Capacitor pads the page instead, and the strips behind the bars follow the phone's theme: so must the icons.
  const underBars = Number(/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0) >= 140;
  const style = () => void SystemBars.setStyle({ style: !underBars ? SystemBarsStyle.Default : document.documentElement.dataset.theme === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
  new MutationObserver(style).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  style();
});

/* ---------- liquid glass: a soft light follows the pointer (or finger) across the surface under it ---------- */
const LIT = '.card, .list, .continue, .option, .pager-card';
let litEl: HTMLElement | null = null, raf = 0, px = 0, py = 0;
const paint = () => { raf = 0; if (!litEl) return; const r = litEl.getBoundingClientRect(); litEl.style.setProperty('--mx', `${px - r.left}px`); litEl.style.setProperty('--my', `${py - r.top}px`); };
const track = (e: PointerEvent) => {
  const el = (e.target as HTMLElement | null)?.closest?.<HTMLElement>(LIT) ?? null;
  if (el !== litEl) { litEl?.classList.remove('lit'); litEl = el; if (el && e.pointerType !== 'mouse') el.classList.add('lit'); }
  px = e.clientX; py = e.clientY; if (litEl && !raf) raf = requestAnimationFrame(paint);
};
addEventListener('pointermove', track, { passive: true });
addEventListener('pointerdown', track, { passive: true });
addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') { litEl?.classList.remove('lit'); litEl = null; } }, { passive: true });

/* ---------- storage warning (private mode, full disk, data from a newer version) ---------- */
window.addEventListener('dn:storage-error', (e) => toast((e as CustomEvent<{ locked?: string }>).detail?.locked
  ? 'Saved data from a newer version of DeepNotes is here, so changes are not being saved. Reload the page or update the app.'
  : 'Your browser is not letting this site save data. Progress will be lost when you close the page.', undefined, 9000));

/* ---------- a safety copy of the reader's data on each day the site is used, once the page is idle ---------- */
function dailyCopy() {
  try {
    if (typeof indexedDB !== 'undefined' && ['dn:progress', 'dn:practice', 'dn:playground'].some((k) => localStorage.getItem(k) !== null)) void import('./lib/safety').then((m) => m.dailyCopy());
  } catch { /* storage blocked */ }
}
if ('requestIdleCallback' in window) requestIdleCallback(dailyCopy, { timeout: 4000 }); else setTimeout(dailyCopy, 1500);

/* ---------- offline: the service worker (the Android app ships every file, so it needs none) ---------- */
registerWorker();

/* ---------- search shortcuts: "/" and Ctrl/Cmd+K ---------- */
addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement | null;
  const typing = !!t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
  if (((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey)) {
    if (location.pathname.replace(/\/index\.html$/, '').endsWith('/search/')) { e.preventDefault(); document.querySelector<HTMLInputElement>('[data-search-input]')?.focus(); return; }
    e.preventDefault(); go(href('/search/'));
  }
});

/* ---------- Android app: the in-app web server answers extension-less folders with the home page, so folder links get "index.html" ---------- */
if (inApp()) {
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin || !u.pathname.endsWith('/')) return;
    if (u.pathname === location.pathname && u.hash) return;
    e.preventDefault(); location.assign(appUrl(u));
  }, true);
}

/* ---------- a link to a folded section (#module on a track page) opens it ---------- */
const openTarget = () => { try { const t = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1))); if (t instanceof HTMLDetailsElement) t.open = true; } catch { /* bad hash */ } };
addEventListener('hashchange', openTarget); openTarget();

/* ---------- progress runtime, only where the page asks for it ---------- */
if (document.querySelector('[data-item],[data-toggle],[data-meter],[data-continue],[data-stat],[data-status],[data-filterable],[data-filter-q],[data-plan-label],[data-expand-all]')) import('./meters');
