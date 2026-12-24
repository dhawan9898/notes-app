// The keyboard side of a tablist: the row is one stop in the Tab order, and the arrow keys move between its tabs.

/** Marks the chosen tab: selected, and the only one the Tab key stops at. */
export function selectTab(tabs: HTMLElement[], chosen: (tab: HTMLElement) => boolean) {
  tabs.forEach((b) => { const on = chosen(b); b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
}

/** Left, Right, Home and End go to another tab of `list` and choose it, as a click would. */
export function arrowKeys(list: HTMLElement) {
  list.addEventListener('keydown', (e) => {
    const tabs = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]')).filter((t) => !t.hidden);
    const i = tabs.indexOf(e.target as HTMLElement), n = tabs.length;
    if (i < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
    const to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault(); tabs[to].focus(); tabs[to].click();
  });
}
