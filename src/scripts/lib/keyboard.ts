// A fixed screen (a problem on a phone, the full-screen terminal) has a height that follows what is visible, so the on-screen keyboard does not push anything away.
// Browsers report the keyboard in two ways: only the visual viewport shrinks, or (the Android app) the whole window does.
// Both are read as height lost against the tallest this screen has been at the same width.
const KEYBOARD_PX = 140;
const typing = () => !!document.activeElement?.matches('textarea, input, [contenteditable="true"]');   // the last one is the code editor

/** Keeps --pp-h on `root` at the visible height and toggles `kb-open`. `active` limits this to the time the screen is a fixed one
 *  (the terminal is only while it covers the screen); `after` runs once the new height is set. Returns the function that measures. */
export function watchKeyboard(root: HTMLElement, phone: MediaQueryList, { active = () => true, after = () => {} }: { active?: () => boolean; after?: () => void } = {}) {
  const vv = window.visualViewport, header = document.querySelector<HTMLElement>('header.topbar');
  let width = 0, tallest = 0, open = false;
  const fit = () => {
    // pinch zoom shrinks the visual viewport too; times the scale it is the height there is, so only a keyboard takes from it
    const h = vv ? vv.height * (vv.scale ?? 1) : innerHeight;
    if (innerWidth !== width) { width = innerWidth; tallest = 0; open = false; }      // rotated: measure again
    // with nothing being typed into, today's height is the full one (split screen can make it smaller for good)
    tallest = !open && !typing() ? Math.max(innerHeight, h) : Math.max(tallest, innerHeight, h);
    // it opens only while something is being typed into, and stays until the height comes back (tapping Run must not move the buttons)
    open = phone.matches && tallest - h > KEYBOARD_PX && (open || typing());
    const on = active();
    root.classList.toggle('kb-open', on && open);
    document.body.classList.toggle('kb-open', on && open);
    if (!on) return;
    const top = header && !open && getComputedStyle(header).position !== 'static' ? Math.min(120, header.getBoundingClientRect().height) : 0;
    root.style.setProperty('--pp-h', `${Math.max(240, Math.round(h - top))}px`);
    if (scrollY) scrollTo(0, 0);
    after();
  };
  vv?.addEventListener('resize', fit); addEventListener('resize', fit); addEventListener('orientationchange', fit);
  document.addEventListener('focusin', fit);
  fit();
  return fit;
}
