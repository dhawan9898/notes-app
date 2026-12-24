// Pure helpers for the practice pages (no DOM): turning a program run into a verdict and per-test results, mapping compiler
// messages back to the editor, and a small C syntax highlighter. Tested by scripts/test-practice.mjs.
import type { Verdict } from './practice';

export type Case = { ok: boolean; label: string; expected?: string; got?: string; line: string };
export type Judged = { verdict: Verdict; passed: number; total: number; cases: Case[]; stdout: string; message: string };
export type RunLike = { ok?: boolean; phase: string; diagnostics: string; stdout: string; stderr: string; exitCode: number | null };

const SUMMARY = /^(\d+) of (\d+) checks passed/;
/** The starter programs print `PASS label = value`, `FAIL label: expected X, got Y`, any other lines the author chose to show, and a summary. */
export function parseOutput(stdout: string) {
  const first = scan(stdout);
  if (!first.summary || first.cases.length >= first.summary.total) return first;
  // Cases are missing: the reader printed without a newline, so a PASS or FAIL stands behind their text on the same line.
  return scan(stdout.replace(/^(?!PASS |FAIL )(.+)(?=(?:PASS|FAIL) )/gm, '$1\n'));
}
function scan(stdout: string) {
  const cases: Case[] = [], extra: string[] = [];
  let summary: { passed: number; total: number } | null = null;
  for (const line of stdout.split('\n')) {
    let m;
    if ((m = line.match(SUMMARY))) summary = { passed: +m[1], total: +m[2] };
    else if (/^PASS /.test(line)) { const t = line.slice(5), eq = t.lastIndexOf(' = '); cases.push({ ok: true, label: eq > 0 ? t.slice(0, eq) : t, got: eq > 0 ? t.slice(eq + 3) : undefined, line }); }
    else if (/^FAIL /.test(line)) {
      const t = line.slice(5), x = t.match(/^(.*): expected (.*), got (.*)$/);
      cases.push(x ? { ok: false, label: x[1], expected: x[2], got: x[3], line } : { ok: false, label: t, line });
    } else if (line.trim()) extra.push(line);
  }
  return { cases, extra: extra.join('\n'), summary };
}

const notDefined = (name: string) => `The tests call ${name}, but your code doesn't define it. Keep the given name and signature.`;
/** The linker's "undefined symbol" says nothing to a reader: say what it means first, and keep its own words below. */
function explainLink(diagnostics: string) {
  const missing = new Set([...diagnostics.matchAll(/^wasm-ld: .*undefined symbol: (\S+)/gm)].map((m) => m[1]));
  return missing.size ? `${[...missing].map(notDefined).join('\n')}\n\n${diagnostics}` : diagnostics;
}

export function judge(r: RunLike | null, error?: string): Judged {
  const none = { passed: 0, total: 0, cases: [] as Case[], stdout: '' };
  if (!r) {
    const tle = /^Stopped:/.test(error || '');
    return { verdict: tle ? 'Time Limit Exceeded' : 'Runtime Error', ...none, message: error || 'The program could not be run.' };
  }
  if (r.phase !== 'run') return { verdict: 'Compile Error', ...none, message: r.phase === 'link' ? explainLink(r.diagnostics) : r.diagnostics };
  const { cases, extra, summary } = parseOutput(r.stdout);
  const passed = cases.filter((c) => c.ok).length, total = summary?.total ?? cases.length;
  if (!summary) {
    // the program ended before printing its summary: it crashed or called exit()
    const why = r.stderr.trim() || (r.exitCode ? `The program stopped with exit code ${r.exitCode} before all tests ran.` : 'The program ended before all tests ran.');
    return { verdict: 'Runtime Error', passed, total: Math.max(total, cases.length), cases, stdout: extra, message: why };
  }
  const allPassed = summary.passed === summary.total && !cases.some((c) => !c.ok) && summary.total > 0;
  return { verdict: allPassed ? 'Accepted' : 'Wrong Answer', passed: summary.passed, total: summary.total, cases, stdout: extra, message: r.stderr.trim() };
}

const STARTS = /^(?:[\w./-]+\.[ch]:\d+:\d+: |(?:fatal )?error: |warning: |wasm-ld: |In file included from )/;
const NOTE = /^[\w./-]+\.[ch]:\d+:\d+: note: /;
const COUNT = /^(?:\d+ (?:warning|error)s?(?: and \d+ errors?)? generated\.|fatal error: too many errors emitted)/;
const ERROR_AT = /^[\w.-]+\.c:\d+:\d+: (?:fatal )?error: /;
const NONE_INSIDE = 'None of the errors point into your code. Check for a missing } or ; near the end of your code.';

/** When an error stands in the test code (a missing brace does that), the messages that point into the reader's code,
 *  directly or through a note, come first; the rest follow under "Compiler details". */
function readerFirst(diag: string, inside: (line: number) => boolean): string {
  const head: string[] = [], foot: string[] = [], groups: { lines: string[]; mine: boolean }[] = [];
  let group: (typeof groups)[number] | undefined;
  for (const line of diag.replace(/\n+$/, '').split('\n')) {
    if (COUNT.test(line)) { foot.push(line); group = undefined; continue; }
    const note = NOTE.test(line), starts = note || STARTS.test(line);
    if (starts && !(note && group)) groups.push((group = { lines: [], mine: false }));
    (group ? group.lines : head).push(line);
    const at = starts && line.match(/\.c:(\d+):\d+:/);
    if (at && group && inside(+at[1])) group.mine = true;
  }
  const errors = groups.filter((g) => ERROR_AT.test(g.lines[0])), mine = groups.filter((g) => g.mine), rest = groups.filter((g) => !g.mine);
  if (!errors.length || !rest.length) return diag;
  const hint = errors.some((g) => g.mine) ? [] : [NONE_INSIDE, ''];
  return [...head, ...hint, ...mine.flatMap((g) => g.lines), ...(mine.length ? [''] : []), 'Compiler details:', ...rest.flatMap((g) => g.lines), ...foot].join('\n');
}

/** Compiler messages name lines of the whole program; the editor shows only the reader's part, so shift them. */
export function relocateDiagnostics(diag: string, prefixLines: number, codeLines: number): string {
  const inside = (line: number) => line - prefixLines >= 1 && line - prefixLines <= codeLines;
  // A function the reader's own code calls without declaring it is their slip, not one the tests ask for.
  for (const m of diag.matchAll(/^main\.c:(\d+):\d+: warning: implicit declaration of function '(\w+)'/gm))
    if (inside(+m[1])) diag = diag.replace(notDefined(m[2]), `Your code calls ${m[2]}, but there is no such function here. Check the spelling.`);
  return readerFirst(diag, inside).replace(/\b([\w.-]+\.c):(\d+):(\d+):/g, (_m, f, l, c) =>
    inside(+l) ? `line ${+l - prefixLines}, col ${c}:` : `${f}:${l}:${c} (outside your code):`);
}

/** The program the compiler gets: the given code, the reader's function(s), then the tests. */
export const assemble = (prefix: string, code: string, suffix: string) => prefix + code.replace(/\s*$/, '') + '\n' + suffix;
export const countLines = (s: string) => (s.match(/\n/g) || []).length;
/** Lines the reader's code takes in the assembled program, with or without a final newline. */
export const codeLines = (code: string) => countLines(assemble('', code, ''));

/* ---------- syntax highlighting (reference solutions) ---------- */
const KEYWORDS = new Set('if else for while do switch case default break continue return goto sizeof typedef struct union enum static extern const volatile register inline restrict'.split(' '));
const TYPES = new Set('void char short int long float double signed unsigned bool size_t ssize_t uint8_t uint16_t uint32_t uint64_t int8_t int16_t int32_t int64_t uintptr_t intptr_t ptrdiff_t FILE NULL true false'.split(' '));
const TOKEN = /(\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*)|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)|(^[ \t]*#[ \t]*\w+)|(\b0[xX][0-9a-fA-F]+[uUlL]*\b|\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?[uUlLfF]*\b)|(\b[A-Za-z_]\w*\b)/gm;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function highlightC(code: string): string {
  let out = '', last = 0, m: RegExpExecArray | null;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(code))) {
    out += esc(code.slice(last, m.index)); last = m.index + m[0].length;
    const [t, comment, str, pre, num, word] = m;
    const cls = comment ? 'c' : str ? 's' : pre ? 'p' : num ? 'n' : word ? (KEYWORDS.has(word) ? 'k' : TYPES.has(word) ? 't' : /^\s*\(/.test(code.slice(last)) ? 'f' : '') : '';
    out += cls ? `<span class="tk-${cls}">${esc(t)}</span>` : esc(t);
  }
  return out + esc(code.slice(last));
}
