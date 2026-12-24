// Bottom sheets: native <dialog class="sheet"> elements. The browser gives focus handling, Escape and (Chrome on Android) the Back
// gesture; components.css animates them. This module adds: a tap outside or on [data-close] closes, and the header can be dragged down.
import { reduceMotion } from './ui';

const ready = new WeakSet<HTMLDialogElement>();
const DISMISS_PX = 110, FLICK = 0.6;                    // dragged this far, or let go faster than this (px per ms), it closes

export function openSheet(d: HTMLDialogElement) {
  if (d.open) return;
  if (!ready.has(d)) { ready.add(d); wire(d); }
  if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
}

// Other things that Back closes (the terminal's full screen). Each says whether it closed something. Escape does not call them.
const closers: Array<() => boolean> = [];
export const onBack = (close: () => boolean) => { closers.push(close); };

/** Closes the topmost open sheet, else whatever registered with onBack. The Android app calls this (as window.dnBack) before it acts on Back. */
export function closeTopSheet(): boolean {
  const open = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).pop();
  if (!open) return [...closers].reverse().some((close) => close());
  // like Escape: a dialog that must be answered can refuse by handling `cancel`
  if (open.dispatchEvent(new Event('cancel', { cancelable: true }))) open.close();
  return true;
}

function wire(d: HTMLDialogElement) {
  // outside means pressed and released there: selecting text in the sheet can end outside it
  let pressedOutside = false;
  d.addEventListener('pointerdown', (e) => { pressedOutside = e.target === d; });
  d.addEventListener('click', (e) => { const t = e.target as HTMLElement; if ((t === d && pressedOutside) || t.closest('[data-close]')) d.close(); });
  const head = d.querySelector<HTMLElement>('.sheet-head');
  if (!head) return;
  let from: number | null = null, y = 0, last = 0, lastT = 0, speed = 0;
  head.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button, a, input') || getComputedStyle(head).touchAction !== 'none') return;
    from = last = e.clientY; lastT = e.timeStamp; y = speed = 0;
    head.setPointerCapture(e.pointerId); d.classList.add('dragging');
  });
  head.addEventListener('pointermove', (e) => {
    if (from === null) return;
    y = e.clientY - from; if (y < 0) y /= 5;                                   // it resists being pulled up
    if (e.timeStamp > lastT) speed = (e.clientY - last) / (e.timeStamp - lastT);
    last = e.clientY; lastT = e.timeStamp;
    d.style.setProperty('--sheet-y', `${y}px`);
  });
  const end = (e: PointerEvent) => {
    if (from === null) return;
    from = null; d.classList.remove('dragging');
    if (e.type === 'pointerup' && (y > DISMISS_PX || (y > 24 && speed > FLICK))) d.close();
    d.style.removeProperty('--sheet-y');
    if (reduceMotion()) d.getAnimations?.().forEach((a) => a.finish());
  };
  head.addEventListener('pointerup', end); head.addEventListener('pointercancel', end);
}
