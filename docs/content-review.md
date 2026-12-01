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
