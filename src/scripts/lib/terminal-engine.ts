// The in-browser Linux: a PC emulator (v86, WebAssembly) running a small Linux (kernel + BusyBox) with the lab programs under /labs.
// Everything stays on the device. Serial console in, serial console out; a second serial port carries the window size.
import { V86 } from 'v86';
import wasmUrl from 'v86/build/v86.wasm?url';
import { download } from './download';
import { href } from './ui';

export interface Engine { send(data: string): void; resize(rows: number, cols: number): void; stop(): void }
type Files = { wasm: WebAssembly.Module; bios: ArrayBuffer; vga: ArrayBuffer; kernel: ArrayBuffer; labs: ArrayBuffer };
// keep in step with CMDLINE in scripts/lib/vm.mjs (the headless runner used by the build and the tests)
const CMDLINE = 'tsc=reliable mitigations=off random.trust_cpu=on console=ttyS0 quiet loglevel=3';

let files: Files | null = null;            // kept for Restart, so it works without the network
/** Downloads everything the machine needs before it is started, so a failure is reported as one. */
export async function downloadLinux(signal: AbortSignal, onProgress: (bytes: number) => void): Promise<Files> {
  if (files) return files;
  let total = 0;
  // every file needs an extension: the Android app's own server answers a path without one with the home page
  const get = (url: string) => download(url, 'Linux', signal, (n) => { total += n; onProgress(total); });
  // the emulator's own file has a new name with each release: if it is gone, only a reload finds the new one
  const core = get(wasmUrl).catch((e: Error) => { if (e.message.includes('HTTP 404')) e.name = 'AppPartMissing'; throw e; });
  const [wasm, bios, vga, kernel, labs] = await Promise.all([core, ...[href('/vm/seabios.bin'), href('/vm/vgabios.bin'), href('/vm/bzImage.bin'), href('/vm/labs.cpio')].map(get)]);
  return (files = { wasm: await WebAssembly.compile(wasm), bios, vga, kernel, labs });
}

export async function startEngine(f: Files, onOutput: (bytes: Uint8Array) => void): Promise<Engine> {
  // v86 has no way to report that its core did not start: it would wait for ever, so the failure is caught here
  let fail!: (e: Error) => void;
  const broken = new Promise<never>((_, reject) => { fail = reject; });
  const emu = new V86({
    wasm_fn: async (imports) => {
      try { return (await WebAssembly.instantiate(f.wasm, imports)).exports; }
      catch (e) { fail(new Error(`This device or browser could not start the emulator (${(e as Error).message}).`)); return new Promise<never>(() => {}); }
    },
    memory_size: 128 * 1024 * 1024, vga_memory_size: 2 * 1024 * 1024,
    bios: { buffer: f.bios }, vga_bios: { buffer: f.vga },
    bzimage: { buffer: f.kernel }, initrd: { buffer: f.labs }, cmdline: CMDLINE,
    autostart: true, disable_keyboard: true, disable_mouse: true, disable_speaker: true, uart1: true,
  });
  let pending: number[] = [], scheduled = false;
  emu.add_listener('serial0-output-byte', (b: number) => {
    pending.push(b);
    // a timer, not an animation frame: frames stop while the tab is hidden, and the machine would seem stuck
    if (!scheduled) { scheduled = true; setTimeout(() => { scheduled = false; const chunk = Uint8Array.from(pending); pending = []; onOutput(chunk); }, 16); }
  });
  // until the emulator has initialized, it cannot be stopped: wait for that before handing it out
  const stop = () => { void Promise.resolve().then(() => emu.destroy()).catch(() => { /* already stopped, or never started */ }); };
  try { await Promise.race([broken, new Promise<void>((ready) => emu.add_listener('emulator-ready', () => ready()))]); }
  catch (e) { stop(); throw e; }
  return {
    send: (d) => emu.serial0_send(d),
    resize: (rows, cols) => emu.serial_send_bytes(1, new TextEncoder().encode(`${rows} ${cols}\n`)),
    stop,
  };
}
