// The drop of glass under the chosen option of a segmented control (.seg) or a row of tabs (.tabs). It is one element that slides from
// option to option; only its transform is animated. Without this script the chosen option has a plain background (components.css).
import { reduceMotion } from './ui';

const GEL = 'cubic-bezier(0.3, 1.35, 0.5, 1)';

export function mountThumbs() {
  document.querySelectorAll<HTMLElement>('.seg, .tabs').forEach((box) => {
    if (!box.querySelector('button')) return;                                 // rows of links carry their own (PracticeNav.astro)
    const thumb = document.createElement('span'), line = box.classList.contains('tabs');
    thumb.className = 'thumb'; thumb.setAttribute('aria-hidden', 'true');
    let last: { x: number; w: number } | null = null, on: Element | null = null;
    const place = (move: boolean) => {
      const o = box.querySelector<HTMLElement>('button.on');
      thumb.hidden = !o || !o.offsetWidth;
      on = o;
      if (!o || !o.offsetWidth) { last = null; return; }
      const x = o.offsetLeft, w = o.offsetWidth;
      Object.assign(thumb.style, { left: `${x}px`, width: `${w}px`, top: `${line ? o.offsetTop + o.offsetHeight - 2 : o.offsetTop}px`, height: `${line ? 2 : o.offsetHeight}px` });
      if (move && last && (last.x !== x || last.w !== w) && !reduceMotion() && thumb.animate) {
        const dx = last.x - x, stretch = 1 + Math.min(0.35, Math.abs(dx) / (w * 6));
        // it leaves at once, is longest half way, and settles
        thumb.animate([{ transform: `translateX(${dx + (last.w - w) / 2}px) scale(${last.w / w}, 1)` }, { transform: `translateX(${dx * 0.35}px) scale(${stretch}, ${line ? 1 : 0.9})`, offset: 0.35 }, { transform: 'none' }], { duration: 460, easing: GEL });
      }
      last = { x, w };
    };
    box.prepend(thumb); place(false);
    new MutationObserver(() => { if (box.querySelector('button.on') !== on) place(true); }).observe(box, { subtree: true, attributes: true, attributeFilter: ['class'] });
    if (typeof ResizeObserver !== 'undefined') {
      const sized = new ResizeObserver(() => { if (box.querySelector('button.on') === on) place(false); });       // a new choice is moved to by the observer above
      [box, ...box.querySelectorAll('button')].forEach((e) => sized.observe(e));
    }
  });
}
