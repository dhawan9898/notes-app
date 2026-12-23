// Pure helpers for handing commands from lessons and labs to the Linux terminal page.
const MAX_COMMANDS = 30, MAX_LENGTH = 400;

/** The commands in a code block that shows a terminal session: lines starting with "$ " (output lines are skipped). */
export function commandsFromBlock(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split('\n')) {
    const m = raw.match(/^\$ (.+)$/);
    if (m) out.push(m[1].replace(/\s+#\s.*$/, '').trim());           // a trailing "# comment" is not part of the command
  }
  return out.filter(Boolean);
}

/** Query string for /practice/terminal/ carrying commands (each one a c= parameter). */
export const queueQuery = (commands: string[]) => '?' + commands.slice(0, MAX_COMMANDS).map((c) => `c=${encodeURIComponent(c)}`).join('&');

/** Commands from the page URL, bounded: the terminal only ever runs inside a throw-away virtual machine, but a link should not paste a novel. */
export function commandsFromQuery(search: string): string[] {
  return new URLSearchParams(search).getAll('c').map((c) => c.replace(/[\r\n]+/g, ' ').trim()).filter((c) => c && c.length <= MAX_LENGTH).slice(0, MAX_COMMANDS);
}

/** Bytes to send to the terminal for one key of the on-screen key row. */
export const KEY_CODES: Record<string, string> = { Esc: '\x1b', Tab: '\t', Up: '\x1b[A', Down: '\x1b[B', Right: '\x1b[C', Left: '\x1b[D', 'Ctrl-C': '\x03', 'Ctrl-D': '\x04', Home: '\x1b[H', End: '\x1b[F' };

/** Control-key combination for a single typed character ("c" -> ETX), or null when it has none. */
export function ctrlOf(ch: string): string | null {
  if (ch.length !== 1) return null;
  const c = ch.toUpperCase().charCodeAt(0);
  return c >= 64 && c <= 95 ? String.fromCharCode(c - 64) : null;
}

/* ---------- knowing when the shell is waiting for a command ---------- */
/** Printed by the shell in front of every prompt. It is an escape sequence the terminal does not show. */
export const PROMPT_MARK = '\x1b]7770;p\x07';
/** Sent once the machine is up (and again if the shell is restarted). It starts a small helper that applies the window size it
 *  reads from the second serial port, so the size never has to be typed into the reader's shell, then sets the marked prompt. */
export const SETUP_COMMAND =
  "kill -0 $(cat /run/dn-size 2>/dev/null) 2>/dev/null || (sh -c 'stty -F /dev/ttyS1 -echo; while read r c; do stty -F /dev/ttyS0 rows $r cols $c; done' </dev/ttyS1 >/dev/null 2>&1 & echo $! >/run/dn-size); " +
  "export PS1='\\[\\e]7770;p\\a\\]$ ' TERM=xterm-256color; cd /labs\n";

/** Follows one shell session through what it prints and what is typed into it. */
export function shellState() {
  let atPrompt = false, typed = false, since = '';
  return {
    /** True when the shell is waiting for a command (not running one). */
    get atPrompt() { return atPrompt; },
    /** True when something is half typed on the command line. */
    get typed() { return typed; },
    /** Feed the terminal output. `prompt`: a marked prompt appeared. `plain`: an unmarked system prompt, so a new shell. */
    output(text: string) {
      const seen = since + text, at = seen.lastIndexOf(PROMPT_MARK), prompt = at >= 0;
      since = (prompt ? seen.slice(at + PROMPT_MARK.length) : seen).slice(-200);
      const plain = /~% $/.test(since.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, ''));
      if (prompt) atPrompt = true;
      if (plain) { atPrompt = false; since = ''; }
      return { prompt, plain };
    },
    /** Feed what is sent to the shell. */
    input(data: string) {
      if (/^\x1b\[[\d;?]*[Rc]$/.test(data)) return;                     // the terminal answering a question from the shell
      if (/[\r\n\x03]/.test(data) || (data === '\x04' && !typed)) { atPrompt = false; typed = false; } else if (data) typed = true;
    },
    reset() { atPrompt = false; typed = false; since = ''; },
  };
}
