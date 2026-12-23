// Saves a text file the reader can keep. Browsers download it. The Android app has no download handler, so there the file
// is written to the app's cache and handed to the system share sheet (Files, Drive, mail and so on).
import { inApp } from './ui';

export type Saved = 'downloaded' | 'shared' | 'cancelled';
export async function saveFile(name: string, text: string): Promise<Saved> {
  if (inApp()) {
    const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
    const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    try { await Share.share({ title: name, dialogTitle: 'Save or send your backup', files: [uri] }); return 'shared'; }
    catch (e) { if (/cancel/i.test((e as Error).message)) return 'cancelled'; throw e; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return 'downloaded';
}
