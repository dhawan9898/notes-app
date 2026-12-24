// The Linux terminal page: start the virtual machine on demand, show its console with xterm.js, a key row for phones, and a queue of
// commands handed over by lessons, labs and the examples on the page.
import '@xterm/xterm/css/xterm.css';
import { commandsFromQuery, queueQuery, KEY_CODES, ctrlOf, shellState, SETUP_COMMAND } from './lib/terminal-queue';
import type { Engine } from './lib/terminal-engine';
import { reload, APP_PART_MISSING } from './lib/failure';
import { watchKeyboard } from './lib/keyboard';
import { onBack } from './lib/sheet';
import { setStage } from './lib/stages';
import { $, $$, esc, scrollBehavior } from './lib/ui';

const BOOT_LIMIT_S = 120;
const startBox = $('[data-t-start]')!, termBox = $('[data-t-term]')!, statusEl = $('[data-t-status]')!, dot = $('[data-t-dot]')!;
const bootBtn = $<HTMLButtonElement>('[data-t-boot]')!, restartBtn = $<HTMLButtonElement>('[data-t-restart]')!, errorNote = $('[data-t-error]')!;
const queueBox = $('[data-t-queue]')!, queueList = $('[data-t-queue-list]')!, waitBox = $('[data-t-wait]')!;
const runNextBtn = $<HTMLButtonElement>('[data-t-run-next]')!, runAllBtn = $<HTMLButtonElement>('[data-t-run-all]')!;
let engine: Engine | null = null, term: import('@xterm/xterm').Terminal | null = null, fit: import('@xterm/addon-fit').FitAddon | null = null;
// off -> starting (download, boot, shell setup) -> ready. `session` changes on every start and stop, so late callbacks are ignored.
let phase: 'off' | 'starting' | 'ready' = 'off', session = 0, size = '', ctrl = false, needsReload = false;
let queue: string[] = [], mode: 'off' | 'one' | 'all' = 'off';
let abort: AbortController | null = null, bootClock: ReturnType<typeof setInterval> | undefined;
const shell = shellState();

const card = $('[data-t-screen]')!, openBtn = $<HTMLButtonElement>('[data-t-open]')!, progress = $('[data-t-progress]')!;

/* ---------- phones: once Linux is wanted the terminal covers the screen, until it is closed. Linux keeps running behind it ---------- */
const phone = matchMedia('(max-width: 900px)');
let wanted = false, full = false, pageY = 0;
const fitScreen = watchKeyboard(card, phone, { active: () => full, after: () => refit() });
function layout() {
  const next = wanted && phone.matches;
  if (next !== full) {
    if (next) pageY = scrollY;
    full = next; document.body.classList.toggle('term-full', full); fitScreen();
    if (!full) scrollTo(0, pageY);
  }
  openBtn.hidden = full || phase === 'off';                  // wide screens hide it in the stylesheet
  refit();
}
const showWorkspace = (on: boolean) => { wanted = on; layout(); };

/** The steps of a start: downloading (0), booting (1), setting up the shell (2). -1 takes the steps away. */
function step(at: number, message = '') {
  progress.hidden = at < 0; setStage(progress, at); $('[data-t-stage]')!.textContent = message;
}

const setStatus = (text: string, state: 'idle' | 'busy' | 'ready' | 'error') => { statusEl.textContent = text; dot.dataset.state = state; };

/** Everything sent to the shell goes through here, so the page knows whether it is busy. */
function type(data: string) { shell.input(data); engine?.send(data); renderQueue(); }
const sendKey = (name: string) => { const v = KEY_CODES[name]; if (v && phase === 'ready') { type(v); term?.focus(); } };

let listed = '';
function renderQueue() {
  queueBox.hidden = queue.length === 0;
  const items = queue.map((c, i) => `<li class="${i === 0 ? 'next' : ''}"><code>${esc(c)}</code></li>`).join('');
  if (items !== listed) queueList.innerHTML = listed = items;        // announced to screen readers only when it changes
  const idle = phase === 'ready' && shell.atPrompt;
  runNextBtn.disabled = runAllBtn.disabled = !idle;
  waitBox.hidden = phase !== 'ready' || idle;
}
/** Sends the next queued command, only when the shell is waiting for one. A running program never receives it. */
function pump() {
  if (phase !== 'ready' || !shell.atPrompt || mode === 'off' || !queue.length) return renderQueue();
  const cmd = queue.shift()!;
  if (mode === 'one' || !queue.length) mode = 'off';
  type((shell.typed ? '\x05\x15' : '') + cmd + '\n');          // a half-typed line is cleared first: it is not part of the command
  term?.focus();
}
function run(how: 'one' | 'all') { mode = how; pump(); }
function enqueue(cmds: string[]) { queue = [...queue, ...cmds]; run('all'); }

function fail(message: string, needs: 'retry' | 'reload' = 'retry') {
  shutdown(); setStatus('Linux could not start', 'error');
  termBox.hidden = true; startBox.hidden = false; bootBtn.disabled = false; step(-1);
  needsReload = needs === 'reload'; bootBtn.textContent = needsReload ? reload.label : 'Try again';
  errorNote.textContent = message; errorNote.hidden = false;
}
async function boot() {
  if (phase !== 'off') return;
  const mine = ++session;
  phase = 'starting'; abort = new AbortController();
  bootBtn.disabled = true; startBox.hidden = true; termBox.hidden = false; restartBtn.hidden = false; errorNote.hidden = true;
  setStatus('Loading Linux…', 'busy'); step(0, 'Loading the terminal…'); renderQueue(); showWorkspace(true);
  let parts;
  try { parts = await Promise.all([import('@xterm/xterm'), import('@xterm/addon-fit'), import('./lib/terminal-engine')]); }
  catch { if (mine === session) fail(APP_PART_MISSING, 'reload'); return; }
  try {
    const [{ Terminal }, { FitAddon }, { downloadLinux, startEngine }] = parts;
    const files = await downloadLinux(abort.signal, (bytes) => {
      if (mine !== session) return;
      const text = `Downloading Linux (${(bytes / 1048576).toFixed(1)} MB)…`;
      setStatus(text, 'busy'); step(0, text);
    });
    if (mine !== session) return;
    setStatus('Starting Linux (about 10 seconds)…', 'busy'); step(1, 'Booting takes about ten seconds.');
    term = new Terminal({ fontFamily: fontFamily(), fontSize: 14, cursorBlink: true, scrollback: 2000, theme: terminalTheme(), allowProposedApi: false });
    fit = new FitAddon(); term.loadAddon(fit); termBox.innerHTML = ''; term.open(termBox); fit.fit(); loadFont();
    term.onData((d) => {
      if (phase !== 'ready') return;
      if (ctrl && d.length === 1) { const c = ctrlOf(d); ctrl = false; $$('[data-key="Ctrl"]').forEach((b) => b.classList.remove('on')); if (c) return type(c); }
      type(d);
    });
    const decoder = new TextDecoder();
    let setup: 'waiting' | 'sent' | 'done' = 'waiting';
    let waited = 0;
    bootClock = setInterval(() => {
      if (document.hidden) return;                                   // a hidden tab runs slowly: only time on screen counts
      if (phase === 'ready') return clearInterval(bootClock);
      if (++waited >= BOOT_LIMIT_S) fail('Linux did not finish starting within two minutes. The device may be short of memory: close other tabs, then try again.');
    }, 1000);
    const started = await startEngine(files, (bytes) => {
      if (mine !== session) return;
      const seen = shell.output(decoder.decode(bytes, { stream: true }));
      if (setup === 'done') term!.write(bytes);
      if (seen.plain && setup !== 'sent') { setup = 'sent'; if (phase === 'starting') step(2, 'Setting up the shell…'); type(SETUP_COMMAND); }          // first boot, or the shell was restarted
      else if (seen.prompt && setup === 'sent') { setup = 'done'; greet(); }
      else if (seen.prompt) pump();
    });
    if (mine !== session) return started.stop();
    engine = started;
  } catch (e) {
    if (mine !== session) return;
    if ((e as Error).name === 'AppPartMissing') fail(APP_PART_MISSING, 'reload');
    else fail((e as Error).message || 'This device or browser may not support it.');
  }
}
/** The shell is set up: clear the screen, say where the reader is, and ask for a fresh prompt. */
function greet() {
  const first = phase !== 'ready';
  phase = 'ready'; size = ''; step(-1);
  term!.reset();
  if (first) {
    term!.writeln('\x1b[1mLinux\x1b[0m (kernel 5.6, BusyBox) running in your browser. You are root in a throw-away machine: nothing here touches your device,');
    term!.writeln('and files disappear when you close or restart it. The lab programs are in /labs (try ./hello).\r\n');
  } else term!.writeln('The shell was restarted.\r\n');
  type('\n'); setStatus('Linux is running', 'ready'); term!.focus();
  refit();
  // the size helper may still be opening its port: send the size again shortly
  for (const ms of [500, 2000]) setTimeout(() => { size = ''; refit(); }, ms);
}
function refit() {
  if (!term || !fit) return;
  try {
    fit.fit();
    const now = `${term.rows} ${term.cols}`;
    if (phase === 'ready' && now !== size) { size = now; engine?.resize(term.rows, term.cols); }
  } catch { /* not visible yet */ }
}
function fontFamily() {
  return getComputedStyle(document.documentElement).getPropertyValue('--mono-face').trim() + ', ui-monospace, Menlo, Consolas, monospace';
}
/** xterm measures a character once: after a web font arrives, or the look changes, it has to measure again. */
function restyle() {
  if (!term?.options) return;
  term.options.theme = terminalTheme();
  term.options.fontFamily = 'monospace'; term.options.fontFamily = fontFamily();
  refit();
}
function loadFont() {
  void document.fonts?.load(`14px ${fontFamily()}`).then(restyle, () => {});
}
function terminalTheme() {
  const css = getComputedStyle(document.documentElement), v = (name: string) => css.getPropertyValue(name).trim();
  return { background: v('--code-bg'), foreground: v('--text'), cursor: v('--text'), cursorAccent: v('--code-bg'), selectionBackground: v('--surface-2') };
}
function shutdown() {
  session++; phase = 'off'; mode = queue.length ? mode : 'off';
  abort?.abort(); clearInterval(bootClock); engine?.stop(); engine = null; term?.dispose(); term = null; shell.reset(); restartBtn.hidden = true; openBtn.hidden = true; renderQueue();
}

addEventListener('resize', refit);
// the screen also changes size when the queue row comes and goes
if (typeof ResizeObserver === 'function') new ResizeObserver(() => refit()).observe(termBox);
// the theme or the look changed (settings.ts writes them on <html>, also when the system switches between light and dark)
new MutationObserver(() => { restyle(); loadFont(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-look'] });
void document.fonts?.ready.then(restyle);
phone.addEventListener('change', layout);
$('[data-t-close]')!.addEventListener('click', () => { term?.blur?.(); showWorkspace(false); openBtn.focus(); });
openBtn.addEventListener('click', () => { showWorkspace(true); term?.focus(); });
onBack(() => { if (!full) return false; term?.blur?.(); showWorkspace(false); return true; });
bootBtn.addEventListener('click', () => {
  if (needsReload) location.assign(location.pathname + (queue.length ? queueQuery(queue) : ''));     // queued commands survive the reload
  else { if (queue.length) mode = 'all'; void boot(); }
});
restartBtn.addEventListener('click', () => { shutdown(); startBox.hidden = true; void boot(); });
[restartBtn, runNextBtn, runAllBtn, $<HTMLButtonElement>('[data-t-stop]')!].forEach((b) => b.addEventListener('pointerdown', (e) => e.preventDefault()));   // the keyboard stays open
$$('[data-key]').forEach((b) => {
  b.addEventListener('pointerdown', (e) => e.preventDefault());          // keep focus (and the on-screen keyboard) in the terminal
  b.addEventListener('click', () => {
    const k = b.dataset.key!;
    if (k === 'Ctrl') { ctrl = !ctrl; b.classList.toggle('on', ctrl); term?.focus(); } else sendKey(k);
  });
});
runNextBtn.addEventListener('click', () => run('one'));
runAllBtn.addEventListener('click', () => run('all'));
$('[data-t-stop]')!.addEventListener('click', () => { mode = 'off'; sendKey('Ctrl-C'); });          // stops the program; the rest stays queued
$('[data-t-clear]')?.addEventListener('click', () => { queue = []; mode = 'off'; renderQueue(); });
$$('[data-example]').forEach((b) => b.addEventListener('click', () => {
  enqueue(JSON.parse(b.dataset.example!) as string[]);
  void boot(); showWorkspace(true);
  if (!full) card.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
}));

// commands from a lesson or lab link: queue them and start Linux
const fromLink = commandsFromQuery(location.search);
if (fromLink.length) { enqueue(fromLink); void boot(); } else setStatus('Linux is not started', 'idle');
