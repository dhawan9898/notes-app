// The problem screen has a fixed height that follows what is visible, so the on-screen keyboard does not push the editor away.
// Browsers report the keyboard in two ways: only the visual viewport shrinks, or (the Android app) the whole window does.
// Both are read as height lost against the tallest this screen has been at the same width.
const KEYBOARD_PX = 140;
const typing = () => !!document.activeElement?.matches('textarea, input, [contenteditable="true"]');   // the last one is the code editor

export function watchKeyboard(root: HTMLElement, phone: MediaQueryList) {
  const vv = window.visualViewport, header = document.querySelector<HTMLElement>('header.topbar');
  let width = 0, tallest = 0, open = false;
  const fit = () => {
    const h = vv?.height ?? innerHeight;
    if (innerWidth !== width) { width = innerWidth; tallest = 0; open = false; }      // rotated: measure again
    // with nothing being typed into, today's height is the full one (split screen can make it smaller for good)
    tallest = !open && !typing() ? Math.max(innerHeight, h) : Math.max(tallest, innerHeight, h);
    // it opens only while something is being typed into, and stays until the height comes back (tapping Run must not move the buttons)
    open = phone.matches && tallest - h > KEYBOARD_PX && (open || typing());
    root.classList.toggle('kb-open', open);
    document.body.classList.toggle('kb-open', open);
    const top = header && !open && getComputedStyle(header).position !== 'static' ? Math.min(120, header.getBoundingClientRect().height) : 0;
    root.style.setProperty('--pp-h', `${Math.max(240, Math.round(h - top))}px`);
    if (scrollY) scrollTo(0, 0);
  };
  vv?.addEventListener('resize', fit); addEventListener('resize', fit); addEventListener('orientationchange', fit);
  document.addEventListener('focusin', fit);
  fit();
}
