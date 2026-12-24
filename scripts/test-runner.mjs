// The in-app C compiler and its file system (public/runner/cc.js), with the real wasm files. Needs `npm run fetch-runner`.
import fs from 'node:fs'; import path from 'node:path';
const DIR = path.resolve(new URL('../public/runner/', import.meta.url).pathname) + '/';
await import(DIR + 'cc.js');
const runner = new globalThis.CRunner({
  loadBytes: async (n) => { const b = fs.readFileSync(DIR + n); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); },
  compileModule: (b) => WebAssembly.compile(b), now: () => performance.now(),
});
let bad = 0;
const HEAD = '#include <stdio.h>\n#include <stdlib.h>\n#include <string.h>\n#include <fcntl.h>\n#include <unistd.h>\n';
const run = (body) => runner.runC(`${HEAD}int main(void) {\n${body}\nreturn 0;\n}\n`);
async function prints(name, body, expected) {
  const r = await run(body);
  const ok = r.exitCode === 0 && r.stdout === expected;
  if (!ok) bad++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify({ code: r.exitCode, out: r.stdout.slice(0, 200), err: r.stderr, diag: r.diagnostics.slice(0, 200) }));
}
const make = (text) => `FILE *f = fopen("t", "w"); fputs("${text}", f); fclose(f);`;

await prints('fgets stops at the end of a file', `${make('one\\ntwo\\n')}
  f = fopen("t", "r"); char b[64]; int n = 0; while (n < 5 && fgets(b, sizeof b, f)) { printf("[%s]", b); n++; }`, '[one\n][two\n]');
await prints('fgetc reaches EOF', `${make('abc')}
  f = fopen("t", "r"); int c, n = 0; while (n < 100 && (c = fgetc(f)) != EOF) n++; printf("%d %d", n, feof(f) != 0);`, '3 1');
await prints('fread returns what is there', `${make('abcdefgh')}
  f = fopen("t", "r"); char b[64]; size_t a = fread(b, 1, 3, f), c = fread(b, 1, sizeof b, f), d = fread(b, 1, sizeof b, f); printf("%zu %zu %zu", a, c, d);`, '3 5 0');
await prints('read() never returns more than was asked for', `${make('abcdefgh')}
  int d = open("t", O_RDONLY); char b[8] = "zzzzzzz"; int n = (int)read(d, b, 3); printf("%d %.3s %c", n, b, b[3]);`, '3 abc z');
await prints('fscanf, fseek and ftell', `${make('12 34 56')}
  f = fopen("t", "r"); int x, s = 0; while (fscanf(f, "%d", &x) == 1) s += x; fseek(f, 3, SEEK_SET); if (fscanf(f, "%d", &x) != 1) return 1; printf("%d %d %ld", s, x, ftell(f));`, '102 34 5');
await prints('an empty file', `${make('')} f = fopen("t", "r"); printf("%d", fgetc(f) == EOF);`, '1');
await prints('a large file in small pieces', `FILE *f = fopen("t", "w"); for (int i = 0; i < 20000; i++) fprintf(f, "%d\\n", i); fclose(f);
  f = fopen("t", "r"); int x, n = 0; long s = 0; while (fscanf(f, "%d", &x) == 1) { n++; s += x; } printf("%d %ld", n, s);`, '20000 199990000');
await prints('appending to a new and an existing file', `FILE *f = fopen("a", "a"); fputs("x", f); fclose(f); f = fopen("a", "a"); fputs("y", f); fclose(f);
  f = fopen("a", "a+"); fseek(f, 0, SEEK_SET); fputs("z", f); fclose(f); f = fopen("a", "r"); char b[8] = {0}; fread(b, 1, 7, f); printf("%s", b);`, 'xyz');

await prints('a removed file leaves nothing behind', `${make('abcdef')} remove("t"); ${'f = fopen("t", "w"); fputs("zz", f); fclose(f);'}
  f = fopen("t", "r"); char b[16] = {0}; size_t n = fread(b, 1, 15, f); printf("%zu %s", n, b);`, '2 zz');
await prints('rewriting a file empties it', `${make('abcdef')} f = fopen("t", "w"); fclose(f); f = fopen("t", "r"); fseek(f, 0, SEEK_END); printf("%ld", ftell(f));`, '0');
{ const r = await runner.runC('#include <stdio.h>\n#include <errno.h>\n#include <string.h>\nint main(void) { errno = 0; FILE *f = fopen("missing", "r"); printf("%d %d", f == NULL, errno != 0); return 0; }');
  const ok = r.stdout === '1 1'; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', 'errno compiles and is set', ok ? '' : r.diagnostics.slice(0, 300) + r.stderr); }
await run('FILE *f = fopen("include/stdio.h", "w"); fputs("broken", f); fclose(f); f = fopen("kept", "w"); fputs("k", f); fclose(f);');
await prints('one program cannot break or feed the next', 'printf("%d", fopen("kept", "r") == NULL);', '1');

const trap = await run('__builtin_trap();');
const explained = /\[runtime error\] unreachable/.test(trap.stderr) && /must never run/.test(trap.stderr);
if (!explained) bad++;
console.log(explained ? 'ok  ' : 'FAIL', 'a trap is explained in words');
process.exit(bad ? 1 : 0);
