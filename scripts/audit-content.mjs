// Editorial audit of lessons, labs and problems: checks that need judgement, so it reports and never fails the build
// (validate.mjs is the gate). Long lessons, takeaway counts, repeated words, machine-specific values, code fences without a
// language, very long paragraphs, thin summaries and explanations, uneven tables, Mermaid traps, and British spellings (the notes
// use US spelling). Usage: npm run audit
import path from 'node:path';
import { ROOT, loadLessons, loadLabs, loadProblemFiles } from './lib/content.mjs';
const lessons = loadLessons(), labs = loadLabs(), problems = loadProblemFiles();
const out = {}; const add = (k, where, msg) => (out[k] ??= []).push(`${where}: ${msg}`);
const rel = (f) => path.relative(ROOT, f);
const noCode = (b) => b.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, ' CODE ');
const words = (t) => t.split(/\s+/).filter(Boolean).length;
const titles = new Set(lessons.map((l) => l.data.title));
const summaries = new Map();

for (const it of [...lessons, ...labs]) {
  const f = rel(it.file), b = it.body, prose = noCode(b), d = it.data;
  const mins = Math.ceil(words(b) / 220);
  if (it.kind === 'lesson' && mins > 25) add('long lessons (> 25 min)', f, `${mins} min`);
  if (it.kind === 'lesson' && mins < 3) add('very short lessons (< 3 min)', f, `${mins} min`);
  const kt = b.split(/^## Key takeaways\s*$/m)[1];
  if (kt) { const n = (kt.split(/^## /m)[0].match(/^\s*([-*]|\d+\.) /gm) || []).length; if (n < 3 || n > 6) add('key takeaways not 3-6', f, `${n} bullets`); }
  if (/\b(TODO|FIXME|TBD|XXX|lorem ipsum)\b/.test(prose)) add('placeholders', f, (prose.match(/\b(TODO|FIXME|TBD|XXX|lorem ipsum)\b/) || [])[0]);
  for (const m of prose.matchAll(/\b(\w+)[ \t]+\1\b/g)) if (m[1] !== 'CODE' && !/^(that|had|is|very|bye|no|do|ha|so|log|long)$/i.test(m[1]) && !/^\d+$/.test(m[1])) add('repeated words', f, `"${m[0]}"`);
  for (const m of b.matchAll(/\/home\/(?!user\b|alice\b|bob\b|you\b|me\b)[a-z][\w-]+|\bdhawan\w*|@(?:debian|ubuntu|localhost)\b|\b(?!user@host\b)[a-z]+@[a-z0-9-]+:[~/]/gi)) add('machine-specific values', f, m[0]);
  for (const m of b.matchAll(/^```\s*$/gm)) { const before = b.slice(0, m.index); if (((before.match(/^```/gm) || []).length % 2) === 0) add('code fences without a language', f, `line ${before.split('\n').length + 1}`); }
  const paras = prose.split(/\n\s*\n/).filter((p) => !/^\s*([|#>\-*<]|\d+\.)/.test(p));
  for (const p of paras) if (words(p) > 170) add('paragraphs over 170 words', f, `${words(p)} words: "${p.trim().slice(0, 60)}…"`);
  for (const pre of d.prerequisites ?? []) if (!titles.has(pre)) add('prerequisite not a lesson title', f, pre);
  if (it.kind === 'lesson' && d.level !== 'beginner' && !(d.prerequisites ?? []).length) add('non-beginner lesson without prerequisites', f, d.level);
  if (!(d.sources ?? []).length && it.kind === 'lesson') add('lessons without sources', f, '');
  const s = (d.summary || '').trim(); if (summaries.has(s)) add('duplicate summaries', f, `same as ${summaries.get(s)}`); summaries.set(s, f);
  if (s && s.length < 50) add('thin summaries (< 50 chars)', f, s);
  // tables with uneven column counts
  for (const tbl of prose.matchAll(/((?:^\|.*\|[ \t]*(?:\n|$)){2,})/gm)) { const rows = tbl[1].trim().split('\n').map((r) => r.replace(/\\\|/g, '').split('|').length); if (new Set(rows).size > 1) add('tables with uneven columns', f, `rows have ${[...new Set(rows)].join('/')} cells: ${tbl[1].split('\n')[0].slice(0, 60)}`); }
  // mermaid traps from CLAUDE.md
  for (const mm of b.matchAll(/```mermaid\n([\s\S]*?)```/g)) {
    const src = mm[1];
    if (/^\s*sequenceDiagram/.test(src)) for (const line of src.split('\n')) if (/->>?|-->>?|-x|--x/.test(line) && /:.*;/.test(line)) add('mermaid: ";" in a sequence message', f, line.trim().slice(0, 70));
    if (/^\s*(flowchart|graph)\b/.test(src)) for (const line of src.split('\n')) for (const lm of line.matchAll(/\[([^\]"]*[()<>{}#&;][^\]"]*)\]/g)) add('mermaid: unquoted flowchart label with special characters', f, lm[0].slice(0, 60));
  }
  // spelling consistency: the notes mostly use US spelling; flag British forms in prose
  // (the title and summary are checked too, since they appear in lists, search and the page heading)
  const britishRe = /\b(behaviours?|colours?|neighbours?|neighbourhoods?|favour(?:s|ed|ite)?|honours?|labour|(?:organ|optim|initial|serial|normal|summar|recogn|util|minim|maxim|priorit|virtual|visual|standard|special|central|custom|random|real|author|synchron|categor|character|emphas|apolog)is(?:e|ed|es|ing|ation|ations|able|er|ers)|analys(?:e|ed|ing)|labelled|labelling|modelling|centred|centre|catalogue|licence|defence|offence|grey)\b/gi;
  for (const m of `${d.title ?? ''}\n${d.summary ?? ''}\n${prose}`.matchAll(britishRe)) add('British spelling in US-spelled notes', f, m[0]);
}
for (const p of problems) {
  const f = rel(p.file), d = p.data;
  if (d.kind === 'code' && (d.hints ?? []).length < 1) add('code problems without hints', f, '');
  if (!p.explanation || words(p.explanation) < 25) add('thin explanations (< 25 words)', f, `${p.explanation ? words(p.explanation) : 0} words`);
  if (/\b(the program above|the code above|see above)\b/i.test(p.explanation || '')) add('explanation does not stand alone', f, '');
}
let total = 0;
for (const [k, v] of Object.entries(out)) { total += v.length; console.log(`\n## ${k} (${v.length})`); for (const x of v.slice(0, 40)) console.log('  ' + x); if (v.length > 40) console.log(`  … ${v.length - 40} more`); }
console.log(`\n${lessons.length} lessons, ${labs.length} labs, ${problems.length} problems; ${total} findings`);
