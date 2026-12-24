// Lesson and lab pages: reading position and progress bar, resume, active time, completion, outline, code-block helpers, diagrams.
import { progress, setLast, setScroll, setDone, isDone, addActive } from './lib/progress';
import { $, $$, toast, go, scrollBehavior, href } from './lib/ui';
import { openSheet } from './lib/sheet';
import { showFailure, reload, APP_PART_MISSING } from './lib/failure';
import { commandsFromBlock, queueQuery } from './lib/terminal-queue';

const page = document.querySelector<HTMLElement>('[data-lesson]');
if (page) init(page);

function init(page: HTMLElement) {
  const id = page.dataset.id!, nextHref = page.dataset.next || '';
  const saved = progress.get().scroll[id];              // read before anything on this visit can overwrite it
  /** Makes this the page "Continue reading" leads back to. */
  const here = () => setLast({ id, title: page.dataset.title!, href: location.pathname, track: page.dataset.track! });
  here();
  const bar = $('[data-readbar]'), ring = $('[data-read-ring]');
  let ticking = false, lastInput = Date.now();

  /** Draws the reading bar; the position is saved only once the reader has scrolled, so a visit alone does not reset it. */
  const update = (save: boolean) => {
    ticking = false;
    const r = page.getBoundingClientRect(), span = r.height - innerHeight * 0.6;
    const ratio = Math.min(1, Math.max(0, span > 0 ? -r.top / span : 1));
    if (bar) bar.style.transform = `scaleX(${ratio})`;
    if (ring) ring.style.strokeDashoffset = String(2 * Math.PI * 15 * (1 - ratio));
    if (save) setScroll(id, ratio);
  };
  addEventListener('scroll', () => { lastInput = Date.now(); if (!ticking) { ticking = true; requestAnimationFrame(() => update(true)); } }, { passive: true });
  ['pointerdown', 'keydown'].forEach((ev) => addEventListener(ev, () => (lastInput = Date.now()), { passive: true }));
  update(false);

  // completion
  let wasDone = isDone(id);
  progress.subscribe(() => {
    const now = isDone(id);
    if (now && !wasDone && (progress.state === 'memory-only' || progress.state === 'locked')) toast('Marked as complete, but NOT saved: storage is full or blocked', undefined, 9000);
    else if (now && !wasDone) toast('Marked as complete', nextHref ? { label: 'Next →', run: () => go(nextHref) } : undefined);
    wasDone = now;
  });
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'm' && !e.metaKey && !e.ctrlKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement as HTMLElement)?.tagName)) setDone(id, !isDone(id));
  });

  // offer to resume where the reader stopped
  if (saved && saved > 0.04 && saved < 0.96 && !location.hash) {
    const target = () => { const r = page.getBoundingClientRect(); return scrollY + r.top + (r.height - innerHeight * 0.6) * saved - 90; };
    toast(`Resume at ${Math.round(saved * 100)}%?`, { label: 'Resume', run: () => scrollTo({ top: target(), behavior: scrollBehavior() }) });
  }
  // active reading time: counts only while the tab is visible and the reader did something in the last minute. The timer is
  // never cleared: a page kept in the back/forward cache is frozen with it, and a restored page must go on counting
  setInterval(() => { if (!document.hidden && Date.now() - lastInput < 60000) addActive(5); }, 5000);
  // restored by Back or Forward: other lessons may have been opened since, and this is the one being read again
  addEventListener('pageshow', (e) => { if (e.persisted) { lastInput = Date.now(); here(); } });

  /* ---------- outline: highlight the section being read ---------- */
  const links = $$<HTMLAnchorElement>('.toc a[data-spy]');
  const now = $('[data-read-now]');
  if (links.length && 'IntersectionObserver' in window) {
    const heads = $$('.prose h2[id], .prose h3[id]');
    // whenever a heading crosses the reading line, the section being read is the last one above it
    const io = new IntersectionObserver(() => {
      const id = heads.filter((h) => h.getBoundingClientRect().top < innerHeight * 0.31).pop()?.id;
      links.forEach((l) => l.classList.toggle('on', l.dataset.spy === id));
      if (now) now.textContent = links.find((l) => l.dataset.spy === id)?.textContent ?? 'Contents';      // the reading bar names it
    }, { rootMargin: '99999px 0px -70% 0px' });
    heads.forEach((h) => io.observe(h));
  }

  /* ---------- contents sheet, from the reading bar ---------- */
  const dlg = $<HTMLDialogElement>('[data-contents]');
  if (dlg) {
    $('[data-open-contents]')?.addEventListener('click', () => openSheet(dlg));
    dlg.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('a')) dlg.close(); });
  }

  /* ---------- code blocks: copy button; headings: permalink ---------- */
  $$('.prose pre').forEach((pre) => {
    if (pre.dataset.language === 'mermaid' || pre.closest('.runbox')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'copy'; b.textContent = 'Copy'; b.setAttribute('aria-label', 'Copy code');
    b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(pre.querySelector('code')?.innerText || pre.innerText); b.textContent = 'Copied'; setTimeout(() => (b.textContent = 'Copy'), 1800); }
      catch { b.textContent = 'Press Ctrl+C'; }
    });
    pre.classList.add('has-copy'); pre.append(b);
    if (pre.hasAttribute('data-terminal')) {                             // a command block that works in the in-app Linux (verified at build time)
      const cmds = commandsFromBlock(pre.querySelector('code')?.textContent ?? pre.textContent ?? '');
      if (cmds.length) { const a = document.createElement('a'); a.className = 'term-run'; a.href = href('/practice/terminal/') + queueQuery(cmds); a.textContent = 'Run in terminal'; a.title = 'Opens the Linux terminal with these commands ready to run'; pre.append(a); }
    }
  });
  $$('.prose h2[id], .prose h3[id]').forEach((h) => { const a = document.createElement('a'); a.className = 'anchor'; a.href = `#${h.id}`; a.setAttribute('aria-label', `Link to ${h.textContent}`); a.textContent = '#'; h.append(a); });

  /* ---------- runnable C blocks and diagrams, only if the page has them ---------- */
  /** A part of the page that did not load is said once, above the first block that needed it. */
  let told = false;
  const missing = (block: Element | null, title: string) => {
    if (told || !block) return;
    told = true;
    const box = document.createElement('div'); box.className = 'run-out';
    block.before(box);
    showFailure(box, title, APP_PART_MISSING, reload);
  };
  const cBlock = document.querySelector('.prose pre[data-language="c"]');
  if (cBlock) import('./runner').catch(() => missing(cBlock, 'Code cannot be run'));
  const diagrams = $$('.prose pre[data-language="mermaid"]');
  if (diagrams.length) import('mermaid').then(({ default: mermaid }) => {
    mermaid.initialize({ startOnLoad: false, theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'default' });
    diagrams.forEach(async (d, i) => {
      try { const { svg } = await mermaid.render(`m${i}`, d.textContent || ''); const w = document.createElement('div'); w.className = 'diagram'; w.innerHTML = svg; d.replaceWith(w);
        // a wide diagram keeps a readable size and scrolls inside its box (reading.css)
        w.style.setProperty('--natural', `${Math.ceil(w.querySelector('svg')!.viewBox.baseVal.width)}px`);
        if (w.scrollWidth > w.clientWidth) { w.tabIndex = 0; w.setAttribute('role', 'region'); w.setAttribute('aria-label', 'Diagram, scrolls sideways'); }
      }
      catch (err) {
        console.error('Diagram error', err);
        // each kind of diagram is a further file of its own; the browsers word a failed load differently
        if (/dynamically imported module|module script|Failed to fetch/i.test(String(err))) missing(d, 'Diagram not shown');
      }
    });
  }, () => missing(diagrams[0], 'Diagram not shown'));
}
