// Loaded on every page: theme and preferences, the bars, the search sheet, page transitions, storage warnings, the Android link fix,
// and lazy loading of the progress runtime only on pages that use it.
import { settings, apply, setTheme } from './lib/settings';
import { appUrl, inApp, toast, go, href, reveal, reduceMotion } from './lib/ui';
import { mountThumbs } from './lib/thumb';
import { mountLens } from './lib/lens';
import { openSheet, closeTopSheet } from './lib/sheet';
import { registerWorker } from './lib/sw-client';

/* ---------- preferences (the inline script in <head> has already applied them before first paint) ---------- */
const dark = matchMedia('(prefers-color-scheme: dark)');
function paintTheme() {
  apply();
  // the browser's own bars take the page's background
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
}
settings.subscribe(paintTheme);
dark.addEventListener('change', () => { if (settings.get().theme === 'system') paintTheme(); });
paintTheme();
document.querySelectorAll<HTMLElement>('[data-theme-toggle]').forEach((b) => b.addEventListener('click', () => reveal(b, () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'))));

/* ---------- the top bar: takes the page's colors once the header band is past, and on phones slides away while scrolling down ---------- */
const root = document.documentElement, topbar = document.querySelector<HTMLElement>('.topbar'), band = document.querySelector<HTMLElement>('.band');
let lastY = scrollY, scrolling = 0;
function bars() {
  scrolling = 0;
  const y = Math.max(0, scrollY), h = topbar?.offsetHeight ?? 0;
  root.toggleAttribute('data-past', y > (band ? band.offsetTop + band.offsetHeight - h : 48));
  const atEnd = y + innerHeight > root.scrollHeight - 48;                       // the overscroll bounce must not bring it back
  if (y < h || (y < lastY - 6 && !atEnd)) root.dataset.bar = 'shown'; else if (y > lastY + 6) root.dataset.bar = 'hidden';
  if (Math.abs(y - lastY) > 6) lastY = y;
}
addEventListener('scroll', () => { scrolling ||= requestAnimationFrame(bars); }, { passive: true });
topbar?.addEventListener('focusin', () => (root.dataset.bar = 'shown'));       // never keyboard focus on something out of sight
bars();

/* ---------- Android app: the system bars are transparent, so their icons must contrast with what the app draws behind them ---------- */
if (inApp()) void import('@capacitor/core').then(({ SystemBars, SystemBarsStyle, SystemBarType }) => {
  // Below WebView 140 Capacitor pads the page instead, and the strips behind the bars follow the phone's theme: so must the icons.
  const underBars = Number(/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0) >= 140;
  const set = (bar: import('@capacitor/core').SystemBarType, style: import('@capacitor/core').SystemBarsStyle) => void SystemBars.setStyle({ bar, style }).catch(() => {});
  let last = '';
  const style = () => {
    const theme = !underBars ? SystemBarsStyle.Default : root.dataset.theme === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light;
    const top = underBars && band && !root.hasAttribute('data-past') ? SystemBarsStyle.Light : theme;      // a topic's color needs dark icons in both themes
    if (last === top + theme) return;
    last = top + theme; set(SystemBarType.StatusBar, top); set(SystemBarType.NavigationBar, theme);
  };
  new MutationObserver(style).observe(root, { attributeFilter: ['data-theme', 'data-past'] });
  style();
});

/* ---------- glass: the drop under the chosen option, the bent rim of the bottom bar, and light where a finger presses ---------- */
mountThumbs(); mountLens();
const light = document.body.appendChild(Object.assign(document.createElement('i'), { className: 'press-light' })); light.setAttribute('aria-hidden', 'true');
addEventListener('pointerdown', (e) => {
  if (reduceMotion() || root.dataset.glass === 'solid' || !light.animate || !(e.target as HTMLElement).closest?.('.card, .row, .btn, .chip, .mini, .continue, .hero-card, .icon-btn, .tabbar a, .seg, .module-head, .pager-card')) return;
  const at = `translate(${e.clientX}px, ${e.clientY}px)`;
  light.animate([{ opacity: 0, transform: `${at} scale(0.25)` }, { opacity: 1, transform: `${at} scale(0.8)`, offset: 0.25 }, { opacity: 0, transform: `${at} scale(1.5)` }], { duration: 620, easing: 'ease-out' });
}, { passive: true });

/* ---------- page transitions: the tapped card grows into the next page's header; Base.astro's <head> script picks the direction ---------- */
type Swap = Event & { viewTransition?: { finished: Promise<unknown> } | null; activation?: { entry?: { url?: string | null } } | null };
let tapped: { card: HTMLElement; to: string } | null = null;
const route = (u: string) => new URL(u, location.href).pathname.replace(/index\.html$/, '');
document.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
  if (!a || a.origin !== location.origin) return;
  const card = a.closest<HTMLElement>('[data-morph]'), to = route(a.href);
  tapped = card ? { card, to } : null;
  const rel = to.slice(route(href('/')).length).split('/').filter(Boolean).join('/');
  try { sessionStorage.setItem('dn:nav', JSON.stringify({ to: rel, dir: a.dataset.dir, morph: !!card })); } catch { /* storage blocked */ }
}, true);
const nameCard = (card: HTMLElement, on: boolean) => {
  card.style.viewTransitionName = on ? 'hero' : '';
  const title = card.querySelector<HTMLElement>('[data-morph-title]'); if (title) title.style.viewTransitionName = on ? 'hero-title' : '';
};
addEventListener('pageswap', (ev) => {
  const e = ev as Swap, url = e.activation?.entry?.url;
  if (e.viewTransition) root.dataset.vt = '';                                 // names what moves on its own (base.css); Base.astro takes it off again
  if (!e.viewTransition || !tapped || !url || route(url) !== tapped.to) return;
  const { card } = tapped, r = card.getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight) return;
  nameCard(card, true);
});
addEventListener('pageshow', () => { if (tapped) nameCard(tapped.card, false); tapped = null; });     // restored by Back: the names are free again

/* ---------- a row of sections that does not fit shows the current one ---------- */
document.querySelectorAll<HTMLElement>('.seg [aria-current]').forEach((a) => { const s = a.parentElement!; if (s.scrollWidth > s.clientWidth) s.scrollLeft = a.offsetLeft - (s.clientWidth - a.offsetWidth) / 2; });

/* ---------- the search sheet, and its shortcuts "/" and Ctrl/Cmd+K. Without the sheet (the search page) the box itself is used ---------- */
const sheet = document.querySelector<HTMLDialogElement>('[data-search-sheet]');
let mounted = false;
function openSearch() {
  const input = (sheet ?? document).querySelector<HTMLInputElement>('[data-search-input]');
  if (sheet) {
    openSheet(sheet);
    if (!mounted) { mounted = true; import('./lib/search-ui').then((m) => m.mountSearch(sheet), () => go(href('/search/'))); }
  }
  input?.focus(); input?.select();                                              // at once, so that the on-screen keyboard opens with it
}
document.querySelectorAll('[data-search-open]').forEach((a) => a.addEventListener('click', (e) => {
  const m = e as MouseEvent; if (m.metaKey || m.ctrlKey || m.shiftKey) return;
  e.preventDefault(); openSearch();
}));
addEventListener('keydown', (e) => {
  if (e.defaultPrevented) return;                                               // a key the code editor used
  const t = e.target as HTMLElement | null;
  const typing = !!t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
  if (((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey)) { e.preventDefault(); openSearch(); }
});

/* ---------- Android app: Back closes an open sheet first (MainActivity.java asks this before it leaves the page) ---------- */
(window as unknown as { dnBack: () => boolean }).dnBack = closeTopSheet;

/* ---------- storage warning (private mode, full disk, data from a newer version) ---------- */
window.addEventListener('dn:storage-error', (e) => {
  const locked = (e as CustomEvent<{ locked?: string }>).detail?.locked;
  toast(locked === 'newer' ? 'Saved data from a newer version of DeepNotes is here, so changes are not being saved. Reload the page or update the app.'
    : locked ? 'Some saved data cannot be read or copied, so changes are not being saved. It is left untouched.'
    : 'Your browser is not letting this site save data. Progress will be lost when you close the page.', undefined, 9000);
});
window.addEventListener('dn:storage-repaired', () => toast('Some saved entries were damaged and are left out. A full copy of the data was kept.', { label: 'Details', run: () => go(href('/you/')) }, 12000));

/* ---------- a safety copy of the reader's data on each day the site is used, once the page is idle ---------- */
function dailyCopy() {
  try {
    if (typeof indexedDB !== 'undefined' && ['dn:progress', 'dn:practice', 'dn:playground'].some((k) => localStorage.getItem(k) !== null)) void import('./lib/safety').then((m) => m.dailyCopy());
  } catch { /* storage blocked */ }
}
if ('requestIdleCallback' in window) requestIdleCallback(dailyCopy, { timeout: 4000 }); else setTimeout(dailyCopy, 1500);

/* ---------- offline: the service worker (the Android app ships every file, so it needs none) ---------- */
registerWorker();

/* ---------- Android app: the in-app web server answers extension-less folders with the home page, so folder links get "index.html" ---------- */
if (inApp()) {
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || (a.target && a.target !== '_self') || a.hasAttribute('download') || a.hasAttribute('data-search-open')) return;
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
if (document.querySelector('[data-item],[data-toggle],[data-meter],[data-continue],[data-stat],[data-status],[data-filterable],[data-filter-q],[data-plan-label],[data-expand-all],[data-week],[data-due]')) import('./meters');
