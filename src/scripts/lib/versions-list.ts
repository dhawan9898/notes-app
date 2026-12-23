// The "Earlier versions" list shown under an editor: one row per kept version with a Restore button.
import { WHY, type Version } from './versions';
import { esc } from './ui';

const when = (ts: number) => new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function renderVersions(box: HTMLElement, list: Version[], restore: (v: Version) => void) {
  const open = box.querySelector('details')?.open ?? false;
  box.hidden = !list.length;
  if (!list.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<details class="versions"${open ? ' open' : ''}><summary>Earlier versions (${list.length})</summary><ol class="subs">${list
    .map((v, i) => `<li><div><strong>${esc(WHY[v.why] ?? 'Earlier version')}</strong><span>${esc(when(v.ts))} · <code>${esc(v.text.trim().split('\n')[0].slice(0, 60))}</code></span></div><button type="button" class="mini" data-version="${i}">Restore</button></li>`).join('')}</ol></details>`;
  box.querySelectorAll<HTMLElement>('[data-version]').forEach((b) => b.addEventListener('click', () => { const v = list[Number(b.dataset.version)]; if (v) restore(v); }));
}
