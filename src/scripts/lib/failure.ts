// One way to show that something could not be done: what happened, and a button that tries again.
export interface Retry { label: string; run: () => void }

/** Replaces the box's content with an alert. The message is inserted as text, never as markup. */
export function showFailure(box: HTMLElement, title: string, message: string, retry?: Retry) {
  const sec = document.createElement('div'); sec.className = 'ro-sec err'; sec.setAttribute('role', 'alert'); sec.dataset.failure = '';
  const label = document.createElement('span'); label.className = 'ro-label'; label.textContent = title;
  const text = document.createElement('p'); text.textContent = message;
  sec.append(label, text);
  if (retry) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.dataset.retry = ''; b.textContent = retry.label;
    b.addEventListener('click', retry.run);
    sec.append(b);
  }
  box.replaceChildren(sec); box.hidden = false;
}

/** For a part of the app that failed to load (offline, or a release replaced the file this page asks for): only a reload gets it. */
export const APP_PART_MISSING = 'Part of the app could not be loaded. You may be offline, or the app was updated since this page opened. Reload the page to try again.';
export const reload = { label: 'Reload page', run: () => location.reload() };
