// Test doubles for the terminal page: a fake xterm.js and a fake Linux engine, so scripts/test-ui.mjs can drive src/scripts/terminal.ts in jsdom.
export class Terminal {
  rows = 24; cols = 80;
  constructor(_o?: unknown) { void _o; }
  loadAddon() {} open() {} focus() {} dispose() {} reset() {} writeln() {} write() {}
  onData(cb: (d: string) => void) { (window as any).__onData = cb; }
}
export class FitAddon { fit() {} }
export async function downloadLinux(_signal: AbortSignal, onProgress: (bytes: number) => void) {
  if ((window as any).__failDownload) throw new Error('Could not download Linux. You may be offline.');
  onProgress(3 * 1048576);
  return {};
}
const MARK = '\x1b]7770;p\x07';
export async function startEngine(_files: unknown, onOutput: (b: Uint8Array) => void) {
  const w = window as any; w.__sent = []; w.__sizes = [];
  if (w.__failBoot) throw new Error('WebAssembly is not available');
  const print = (s: string) => onOutput(new TextEncoder().encode(s));
  w.__print = print; w.__prompt = () => print(MARK + '$ ');
  setTimeout(() => print('Welcome\r\n~% '), 10);                             // the BusyBox prompt the page waits for
  return {
    send(d: string) {
      w.__sent.push(d);
      // __hang names a program that keeps running: no prompt comes back after it
      if (d.endsWith('\n') && !(w.__hang && d.includes(w.__hang))) setTimeout(() => print('output\r\n' + MARK + '$ '), 5);
    },
    resize(rows: number, cols: number) { w.__sizes.push(`${rows} ${cols}`); },
    stop() { w.__stopped = true; },
  };
}
