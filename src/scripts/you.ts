// The You page: settings, backup export/import, safety copies, erase.
import { settings, apply, setGoal, look } from './lib/settings';
import { progress } from './lib/progress';
import { practice } from './lib/practice';
import { playground } from './lib/playground';
import { exportAll, readBackup, applyBackup, resetAll, snapshot, preview, counts, describe, type Backup, type Mode } from './lib/backup';
import { listCopies, saveCopy, restoreCopy, deleteCopies, REASONS } from './lib/safety';
import { rescued, rescueKeys } from './lib/store';
import { saveFile } from './lib/save-file';
import { openSheet } from './lib/sheet';
import { $, $$, toast, esc, reveal } from './lib/ui';

const stores = [progress, practice, playground, settings];
const today = () => new Date().toISOString().slice(0, 10);
const day = (ts: number | string) => new Date(ts).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

const mark = () => { const s = { ...settings.get(), look: look() } as unknown as Record<string, string>; $$('[data-set]').forEach((b) => { const on = s[b.dataset.set!] === b.dataset.value; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); };
$$('[data-set]').forEach((b) => b.addEventListener('click', () => {
  const set = () => { settings.update((s) => { (s as unknown as Record<string, string>)[b.dataset.set!] = b.dataset.value!; }); apply(); mark(); };
  if (b.dataset.set === 'theme' || b.dataset.set === 'look') reveal(b, set); else set();
}));
mark();
$('[data-plan-clear]')?.addEventListener('click', () => { setGoal(null); toast('Plan cleared'); });
const changed = () => { apply(); mark(); void copies(); };

/** Puts back what was there before an import or an erase. */
const undo = (before: Backup) => ({ label: 'Undo', run: () => { const r = applyBackup(before, 'replace'); toast(r.ok ? 'Undone' : r.reason); changed(); } });

/* ---------- export ---------- */
async function download(name: string, text: string, what: string) {
  try {
    const how = await saveFile(name, text);
    toast(how === 'downloaded' ? `${what} downloaded` : how === 'shared' ? `${what} shared` : 'Export cancelled');
  } catch (e) { toast(`Could not export: ${(e as Error).message}`, undefined, 9000); }
}
$('[data-export]')?.addEventListener('click', () => void download(`deepnotes-backup-${today()}.json`, exportAll(), 'Backup'));

/* ---------- import: read, show what would change, then merge or replace ---------- */
const file = $<HTMLInputElement>('[data-import-file]'), dialog = $<HTMLDialogElement>('[data-import-dialog]')!;
let incoming: Backup | null = null;
$('[data-import]')?.addEventListener('click', () => file?.click());
file?.addEventListener('change', async () => {
  const f = file.files?.[0]; if (!f) return;
  let r: ReturnType<typeof readBackup>;
  try { r = readBackup(await f.text()); }
  catch { toast('Could not read that file. Choose it again, or copy it to this device first.', undefined, 9000); return; }
  finally { file.value = ''; }                       // so that choosing the same file again is noticed
  if (!r.ok) { toast(r.reason, undefined, 9000); return; }
  incoming = r.data;
  const p = preview(snapshot(), r.data), line = (text: string) => `<li>${esc(text)}</li>`;
  $('[data-import-summary]')!.innerHTML = line(`The file${r.exported ? `, saved ${day(r.exported)},` : ''} holds ${describe(counts(r.data))}.`)
    + line(`New to this device: ${describe(p.adds)}.`)
    + line(`Only on this device, and removed by "Replace": ${describe(p.onlyHere)}.`)
    + (r.skipped ? line(`${r.skipped} damaged ${r.skipped === 1 ? 'entry' : 'entries'} in the file will be left out.`) : '');
  openSheet(dialog);
});
$$('[data-import-cancel]').forEach((b) => b.addEventListener('click', () => { incoming = null; dialog.close(); }));
$$('[data-import-mode]').forEach((b) => b.addEventListener('click', async () => {
  const data = incoming, mode = b.dataset.importMode as Mode;
  if (!data) return;
  incoming = null; dialog.close();
  if (!(await saveCopy('before-import')) && !confirm('A safety copy could not be made. Import anyway?')) return;
  const before = snapshot(), r = applyBackup(data, mode);
  if (r.ok) toast(mode === 'merge' ? 'Backup merged' : 'Backup imported', undo(before), 12000);
  else toast(r.reason, undefined, 9000);
  changed();
}));

/* ---------- erase ---------- */
$('[data-reset]')?.addEventListener('click', async () => {
  if (!confirm('Erase all progress and saved code on this device? A safety copy is kept, so you can undo this.')) return;
  if (!(await saveCopy('before-erase')) && !confirm('A safety copy could not be made. Erase anyway? This cannot be undone.')) return;
  const before = snapshot();
  const r = resetAll();
  if (r.ok) toast('Progress and saved code erased', undo(before), 12000);
  else toast(r.reason, undefined, 9000);
  changed();
});

/* ---------- safety copies ---------- */
const box = $('[data-copies]')!, none = $('[data-copies-empty]')!, wipe = $<HTMLButtonElement>('[data-copies-delete]')!;
async function copies() {
  let list: Awaited<ReturnType<typeof listCopies>> = [], failed = false;
  try { list = await listCopies(); } catch { failed = true; }
  // not being able to look is not the same as there being none
  none.textContent = failed ? 'Could not read the safety copies on this device. Reload the page to try again.' : 'No copies yet.';
  none.hidden = list.length > 0; wipe.hidden = !list.length;
  box.innerHTML = list.map((c) => `<li><div><strong>${esc(REASONS[c.reason] ?? 'Copy')}</strong><span>${esc(day(c.ts))} · ${esc(c.summary)}</span></div><button type="button" class="mini" data-copy="${Number(c.id)}">Restore</button></li>`).join('');
}
box.addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-copy]');
  if (!b || !confirm('Replace the data on this device with this copy? The current data is copied first.')) return;
  const r = await restoreCopy(Number(b.dataset.copy));
  toast(r.ok ? 'Copy restored' : r.reason); changed();
});
wipe.addEventListener('click', async () => {
  if (!confirm('Delete every safety copy on this device? This cannot be undone.')) return;
  try { await deleteCopies(); toast('Safety copies deleted'); } catch { toast('Could not delete the copies'); }
  void copies();
});

/* ---------- storage trouble ---------- */
const note = $('[data-storage-note]')!, rescue = $('[data-rescue]')!;
function warn() {
  stores.forEach((s) => s.get());
  const unread = rescued(stores.map((s) => s.key)).length > 0;
  rescue.hidden = !unread;
  const text = stores.some((s) => s.state === 'locked') ? 'Some saved data was written by a newer version of DeepNotes, or cannot be read. It is left untouched and changes are not saved: reload the page or update the app.'
    : stores.some((s) => s.state === 'memory-only') ? 'This browser is not saving data. Export a backup before you leave.'
    : unread ? 'Some saved data could not be read. A full copy of it was kept on this device.' : '';
  note.hidden = !text; note.textContent = text;
}
$('[data-rescue-download]')?.addEventListener('click', () => void download(`deepnotes-unreadable-data-${today()}.json`, JSON.stringify(rescued(stores.map((s) => s.key)), null, 2), 'Unreadable data'));
$('[data-rescue-discard]')?.addEventListener('click', () => {
  if (!confirm('Delete the copy of the data that could not be read? This cannot be undone.')) return;
  try { for (const s of stores) for (const k of rescueKeys(s.key)) localStorage.removeItem(k); } catch { /* blocked */ }
  warn();
});
stores.forEach((s) => s.subscribe(warn));
warn(); void copies();
