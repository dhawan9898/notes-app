// The "Offline" card on the You page: download the whole site, show how complete the saved copy is, or remove it.
import { ask, workerSupported } from './lib/sw-client';
import { $, toast } from './lib/ui';

type Status = { version: string; offline: boolean; count: number; bytes: number; missing: [string, number][] };

const card = $('[data-offline]');
const size = (bytes: number) => `${Math.max(1, Math.round(bytes / 1e6))} MB`;

async function setUp(card: HTMLElement) {
  const state = $('[data-offline-state]', card)!, bar = $('[data-offline-bar]', card)!;
  const get = $<HTMLButtonElement>('[data-offline-get]', card)!, remove = $<HTMLButtonElement>('[data-offline-remove]', card)!;
  card.hidden = false;
  // never settles where the worker could not be installed, so say something after a while
  const slow = setTimeout(() => { state.textContent = 'The offline copy is not ready. Check your connection, then reload this page.'; }, 15000);
  const registration = await navigator.serviceWorker.ready;
  clearTimeout(slow);
  const worker = () => registration.active!;
  const status = (limitMs?: number) => ask<Status>(worker(), { type: 'status' }, limitMs);
  let running = false;

  const show = (s: Status, problem = '') => {
    const left = s.missing.reduce((n, [, bytes]) => n + bytes, 0), complete = !s.missing.length;
    state.textContent = problem || (complete ? `Everything is saved on this device (${size(s.bytes)}).`
      : s.offline ? `The download is not complete: ${size(left)} of ${size(s.bytes)} still to get.`
      : `Not downloaded. It takes about ${size(left)}.`);
    bar.hidden = true;
    get.hidden = complete; get.disabled = false; get.textContent = s.offline ? 'Finish download' : 'Download everything';
    remove.hidden = !s.offline && !complete;
  };
  const progress = (done: number, total: number) => {
    const percent = total ? Math.floor((done / total) * 100) : 100;
    bar.hidden = false; bar.setAttribute('aria-valuenow', String(percent));
    (bar.firstElementChild as HTMLElement).style.transform = `scaleX(${percent / 100})`;
    state.textContent = `Downloading: ${size(done)} of ${size(total)} (${percent}%). Keep this page open.`;
  };

  /** Saves the missing files one by one; what is already saved stays, so a stopped download carries on where it was. */
  async function download() {
    running = true; get.disabled = true; remove.hidden = true;
    let failure = '';
    try {
      await ask(worker(), { type: 'keep' });
      // ask the browser not to clear the copy when space runs low (it may say no; the download works either way)
      void navigator.storage?.persist?.().catch(() => false);
      const start = await status();
      const queue = [...start.missing];
      let done = start.bytes - queue.reduce((n, [, bytes]) => n + bytes, 0);
      progress(done, start.bytes);
      await Promise.all(Array.from({ length: 4 }, async () => {
        while (queue.length && !failure) {
          const [path, bytes] = queue.shift()!;
          // a large file on a slow line takes minutes
          try { await ask(worker(), { type: 'save', path }, 300_000); progress((done += bytes), start.bytes); }
          catch (e) {
            const error = e as Error;
            failure = error.name === 'QuotaExceededError' ? 'There is not enough free space on this device. Free some, then press Finish download.'
              : /different version/.test(error.message) ? 'A new version of the site is being published. Try again in a few minutes.'
              : 'The download stopped. Check your connection, then press Finish download.';
          }
        }
      }));
    } catch { failure = 'The download could not start. Reload the page and try again.'; }
    running = false;
    try { show(await status(), failure); } catch { state.textContent = failure; get.disabled = false; }
    if (failure) toast(failure, undefined, 9000);
  }

  get.addEventListener('click', () => void download());
  remove.addEventListener('click', async () => {
    if (!confirm('Remove the downloaded files? Your progress and saved code stay. Pages you open again are saved again.')) return;
    await ask(worker(), { type: 'remove' });
    show(await status());
  });
  addEventListener('beforeunload', (e) => { if (running) e.preventDefault(); });
  // just after a release the previous worker may still be in charge while the new one downloads: wait for the new one
  for (;;) {
    try { show(await status(3000)); return; } catch { state.textContent = 'Updating the offline copy. This can take a minute.'; }
    await new Promise((done) => setTimeout(done, 2000));
  }
}

if (card && workerSupported()) void setUp(card).catch(() => { card.hidden = false; $('[data-offline-state]', card)!.textContent = 'The offline copy cannot be checked in this browser.'; });
