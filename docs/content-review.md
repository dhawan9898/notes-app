# Content review log

What was reviewed, what was changed and what was not. Add a section per review pass.

## Pass 1 (December 2026)

### How

- **Automated editorial audit of everything** (180 lessons, 28 labs, 59 problems): `npm run audit` (`scripts/audit-content.mjs`, added in this pass). It checks what `npm run validate` cannot decide mechanically: lesson length, Key-takeaway counts, repeated words, machine-specific values, code fences without a language, very long paragraphs, thin summaries and problem explanations, uneven tables, Mermaid traps from CLAUDE.md, and spelling consistency.
- **Spell check** of lessons, labs, problems, glossary and UI with `codespell`; every hit was read (most were correct technical terms: Clos, ECT, THA, `chage`, SA-IS, paper titles such as Dijkstra's "connexion").
- **Rendered tables** in `dist/` checked for rows whose cell count differs from the header (409 tables).
- **Targeted searches for classic misconceptions** across all lessons: signed overflow described as wrapping, IPv6 broadcast, `char` signedness or `long` size stated as universal, `malloc` returning zeroed memory, "arrays are pointers", MAC addresses as always unique, `ping` over TCP/UDP, IP TTL in seconds, `rm -rf /` claims.
- **Close reading** (every sentence and every listing checked against its output) of the entry lessons a new reader meets first: *C From Zero: Your First Programs*, *Pointers for Beginners*, *Thinking in Data Structures*, *Linux Command Line Basics*, *What Is a Network?*, and all nine "Getting Started" practice problems' explanations against their reference solutions.

### Fixed

| Where | Problem | Fix |
|---|---|---|
| Problem *Valid palindrome* | The statement says letters **and digits** count; the reference solution used `isalpha`, so `"1a2"` was accepted as a palindrome. | Solution uses `isalnum`; three tests added (`"1a2"`, `"No 1 on, 1"`, `"12321"`); the old answer is kept as `ex2-palindrome.wrong-skips-digits.c`, which `npm run starters` must reject. Verified with ASan/UBSan. |
| Nine beginner problems (DSA Getting Started, C *Largest element*) | Explanations were one line ("**Cost.** O(n), O(1).") and did not explain anything. | Each now gives the idea, why it works, the classic mistakes and the cost in plain words; claims checked against the solutions and the `wrong-*` variants. |
| *C From Zero* (Pitfalls) | "`int` … larger results wrap around": signed overflow is undefined behavior, not wrap-around. | States UB for signed, wrap-around only for unsigned. |
| *Pointers for Beginners* | "`sizeof p` gives 8", but the lesson's code has Run buttons and the in-app compiler is 32-bit (prints 4). | Qualified: 8 on a 64-bit system, 4 in the app's compiler. |
| *Linux Command Line Basics* | "`rm -rf "$dir/"` with an empty `$dir` is `rm -rf /`": GNU `rm` refuses `/` by default; the real danger is `"$dir"/*` → `/*`. | Corrected, with `"${dir:?}"` as the guard. |
| *Disks, Mounts, Archives and Backups* | `tar t` explained as "test"; it lists the contents. | "list the contents (table of contents)". |
| *What Is a Network?* | `/etc/hosts` "checked first": the order is configurable. | "usually checked first (order set in `/etc/nsswitch.conf`)". |
| *Linux Namespaces* | A real hostname in captured output. | Replaced with `host.example.com` (redaction only; the command and its behavior are unchanged). |
| *eBPF* | A table row with two cells in a three-column table. | Row completed. |
| *Pointers, Arrays and Decay*, *The Preprocessor and Macros* | Nine Key takeaways each (the rule is 3–6). | Merged into six without dropping any fact. |
| ~500 words in lessons, labs, problems, glossary and UI | Mixed British and US spelling (the notes were mostly US: 317 to 68). | Normalized to US in prose only (code, inline code, URLs, link targets and source labels untouched). Titles *IPv6 Addresses and Neighbor Discovery* (RFC 4861's own spelling) and *Data-Center Fabrics…* renamed with every reference; lesson ids are file names, so saved progress is unaffected. |

C and DSA lessons (and the Linux ones that have templates) were edited in both `authoring/templates/**` and `src/content/**` with identical text, so a later rebuild keeps the fixes.

### Not done (honest list)

- Close reading of the other ~170 lessons, and a line-by-line fact check of protocol and kernel details against the standards (`docs/fact-check-log.md` still applies).
- The six lessons over 25 minutes and seven paragraphs over 170 words (see `npm run audit`) were left as they are: splitting them is an editorial decision for the author.
- `authoring/templates/linux/**` lesson templates are **out of date** with `src/content/notes/linux/**` (for example they still say "*Practice: Linux Exercises*"). CLAUDE.md says Linux lessons are written directly in `src/content`, so these templates look like leftovers: delete them or bring them up to date before ever regenerating a Linux lesson.
- `npm run practice:verify` (the in-app WebAssembly compiler) could not be run in this environment: the compiler download host was blocked. Native `npm run starters` passed for every changed problem.

## Pass 2 (December 2026): close reading of every lesson and lab

### How

- **Every lesson and lab was read** (all four tracks), prose first with code blocks folded, then the captured output blocks, checking each claim and each number against the output, the standard or the arithmetic.
- **`scripts/check-quoted-numbers.mjs`** (new) lists measurements quoted in prose (`ms`, `ns`, `MB/s`, `×`, `%`, …) that do not occur in the lesson's own output blocks. It is a heuristic: most hits are protocol constants and defaults, but it found every stale benchmark below. Run it with `node scripts/check-quoted-numbers.mjs [path-substring]` after regenerating a lesson.
- **Cross-reference check**: every italic reference that looks like a title was matched against lesson and lab titles; four pointed at titles that do not exist.
- Fixes were applied with exact old→new replacements to `src/content/**` and, where the text is identical, to the matching `authoring/templates/**` file, so a rebuild keeps them. 127 changes in all (C 41, DSA 36, Linux 24, Networking 26).

### What was wrong, by kind

| Kind | Examples |
|---|---|
| **Stale benchmark prose** after a lesson was regenerated (the numbers in the text no longer matched the output) | dynamic-array growth timings, sort timings and ratios, radix vs `qsort`, binary-search latency, B-tree ns/key, BFS speedup, `memmem` and Aho–Corasick ratios, segmented sieve (now 2× faster, the text said "about as fast"), NTT growth factors, LRU requests/s (34 M, not 10–20 M), lock-free vs mutex queue (2–4× slower at every size), real-time wake-up medians |
| **Output that the program cannot print** | the matrix-walk lab showed `(22.0x slower: the same work, …)` although its `printf` prints only `(%.1fx slower)`; replaced with two real runs (9–11×) and the prose adjusted |
| **Generator artifacts** | `build.py` captured stderr after stdout, so exit statuses appeared before error messages; it now captures both in one pipe, and the affected outputs were re-captured in a terminal |
| **Wrong facts or formulas** | 64-bit cross-product headroom (it fits, the text said it did not); M/M/1 wait is ρ/(1−ρ), not 1/(1−ρ); 16-bit IP ID wraps in about 80 ms at 10 Gb/s, not "a few ms"; outgoing capture taps run after the qdisc (the loss explanation was backwards); superblocks are per filesystem instance, not per mount; VRRP accept mode covers all packets to the VIP; KR4 vs KP4 FEC codes; Linux load average includes D-state tasks; `rm *` option injection explained by the wrong expansion step; `{ a; b; } > f` is the shared-description example, not two separate redirections |
| **Outdated references and figures** | RFC 5549 → RFC 8950; private ASNs are RFC 6996; Security Considerations were required long before RFC 3552; RFC 6177 does not mandate /48; x86-64 has well over 400 syscalls; 802.1Q PCP traffic-type names; public TLS certificate lifetime (200 days since March 2026); Android takes neither addresses nor DNS from DHCPv6 |
| **Attribution** | union–find optimality (Tarjan 1975 upper bound; lower bounds by Tarjan 1979 and Fredman–Saks 1989) |
| **Dangling references** | "*Practice: …*" notes that no longer exist (all tracks); *Bits, I/O and Byte Order*, *NTP and Time Synchronization*, *Profiling and Tracing* (short form), *VLSM, Summarisation…* lab title (British spelling in a title, fixed; file name and URL kept so progress survives) |
| **Commands that relied on files never built** | the stack-frames lesson's `objdump` and depth commands now build what they read |

The audit's British-spelling check now also covers titles and summaries and a wider word list (`-ise/-isation` forms, *neighbour*, *centre*, *licence*, *grey*, …).

### Not done (honest list)

- **Standards were not fetched**: protocol and kernel facts were checked against the author's sources, arithmetic and my own knowledge, not against the RFC/IEEE text. `docs/fact-check-log.md` still applies before publishing.
- **Only one benchmark was re-run** (the matrix walk). The other timing fixes bring the prose in line with the output already in the lesson; they do not re-measure.
- **Annotated output**: several output blocks carry explanations after `<-` (for example `<- lost updates; varies run to run`). These are clearly marked and were left; any annotation must use `<-` so it cannot be mistaken for program output.
- **Template drift**: `authoring/templates/**` and `src/content/**` differ in places (old "*Practice:*" lines in the Linux templates; the Clos lesson's template text differs from the published lesson, so one fix there went to `src/content` only). Diff the two before regenerating any lesson.
- `npm run practice:verify` still cannot run here (compiler download host blocked).
