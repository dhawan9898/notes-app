// Flags measurements quoted in a lesson's prose (times, ratios, counts with units) that appear in none of the lesson's
// captured output blocks. Re-running a generator re-measures timings, which leaves quoted numbers stale; this finds them.
// It is a heuristic for review, not a gate: a flagged number may be derived (a ratio computed from two outputs) or general
// knowledge. Usage: node scripts/check-quoted-numbers.mjs [path-substring]
import { loadLessons, loadLabs, ROOT } from './lib/content.mjs';
import path from 'node:path';

const only = process.argv[2];
const UNIT = String.raw`(?:ns|µs|us|ms|s|×|x|%|KiB|MiB|GiB|KB|MB|GB|M items/s|M/s|items/s|cycles|calls|frames|comparisons|steps|probes|bytes|nodes)`;
const QUOTE = new RegExp(String.raw`(?<![\w.])~?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s?(${UNIT})(?![\w])`, 'g');
const norm = (n) => n.replace(/,/g, '');
let flagged = 0, files = 0;
for (const it of [...loadLessons(), ...loadLabs()]) {
  const rel = path.relative(ROOT, it.file);
  if (only && !rel.includes(only)) continue;
  const outputs = [...it.body.matchAll(/```text\n([\s\S]*?)```/g)].map((m) => m[1]).join('\n');
  if (!outputs) continue;
  const outNums = new Set((outputs.match(/\d[\d,]*(?:\.\d+)?/g) || []).flatMap((n) => [norm(n), String(Math.round(Number(norm(n))))]));
  const prose = it.body.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  const misses = [];
  for (const m of prose.matchAll(QUOTE)) {
    const n = norm(m[1]);
    if (outNums.has(n) || outNums.has(String(Math.round(Number(n))))) continue;
    // ignore small integers and round numbers that are usually general statements (64 bytes, 8 MiB, 4 KiB, 100 %)
    if (/^(0|1|2|3|4|8|16|32|64|100|128|256|512|1000|1024|4096)$/.test(n)) continue;
    const at = Math.max(0, m.index - 50);
    misses.push(`${m[0].trim()}  … ${prose.slice(at, m.index + 40).replace(/\s+/g, ' ')}`);
  }
  if (misses.length) { files++; flagged += misses.length; console.log(`\n${rel}`); for (const x of misses) console.log('  ' + x); }
}
console.log(`\n${flagged} quoted measurement(s) not found in output, in ${files} file(s)`);
