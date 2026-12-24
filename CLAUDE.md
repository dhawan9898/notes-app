# CLAUDE.md — DeepNotes project context

Hand-off document for any Claude Code session in this repository. Read it before changing anything. The product and platform design is in `docs/design.md`; this file is the working manual.

## 0. Working here with few tokens

Do not explore broadly: sections 2 to 4 say where everything is. Never open `node_modules/`, `dist/`, `public/vm/`, `public/runner/`, `src/data/generated/` or `package-lock.json`. Re-run only the checks that failed.

Role agents are in `.claude/agents/`. Use one when the job is big enough to repay a cold start; do small edits directly.

| Agent | Model, effort | For |
|---|---|---|
| `scout` | Haiku | finding code and content |
| `developer` | Sonnet, medium | a decided change with tests |
| `debugger` | Sonnet, high | root cause of a failure |
| `qa` | Sonnet, medium | real-browser testing |
| `ux-reviewer` | Sonnet, high | usability, accessibility, motion |
| `reviewer` | Opus, medium | the final review of a diff |

## 1. What this is

**DeepNotes** is a static learning platform for one author today, built to be released to anyone from students to veterans: source-backed lessons, practice problems and labs on **C, data structures and algorithms (in C), Linux and networking (L2/L3)**. Static site on GitHub Pages (`dhawan9898/notes-app`, base path `/notes-app`), wrapped for Android with Capacitor. No server, no accounts: progress and saved code live in the browser's `localStorage` (and the app's WebView).

## 2. Content model (three kinds, one home each)

| Kind | Where | Notes |
|---|---|---|
| **Lesson** | `src/content/notes/<track>/<NN-module>/<NN-name>.md` | Explanation only. Must end with `## Key takeaways`. No exercises or answers. Front matter: `title, track, module, moduleOrder, order, level, summary, prerequisites[], sources[]` (quote `title`/`summary` that contain `: `). `module` is the same string in every lesson of a module; file number = `order`. |
| **Lab** | `src/content/labs/<track>/<NN-module>/<NN-name>.md` | Guided hands-on session; same front matter plus `minutes` and `env`. `module` names an existing lesson module. Needs ≥ 1 lesson prerequisite. `env: browser` = runs in the in-app Linux terminal and lists `terminal: [commands]` (verified by `npm run terminal:verify`); `env: machine` = needs the reader's own Linux machine (namespaces, bridges, `tc`, compilers, GNU tools) and shows a banner saying so. Labs use C or shell, never Python. |
| **Problem** | `authoring/practice/<track>/<NN-module>/<NN-slug>.md` | `kind: code` (a starter program under `authoring/examples/<track>/starters/**` with `.solution.c`; front matter has `starter`, `examples`, `constraints`, `hints`) or `kind: question` (statement, then `## Explanation` with the answer). Body = statement; text after `## Explanation` = explanation. |

Modules are derived from lessons; stages derive from `moduleOrder` (0 getting started, below 1 essentials, 1+ core). Learning paths are `src/data/paths.json` (ordered `{track, module}` lists). Glossary: `src/data/glossary.json` (`see` must be a lesson title). Old ids that were renamed are mapped in `src/data/id-aliases.json` so saved progress survives.

C and DSA lessons and the C labs, and every lab with a program, are generated from `authoring/templates/<track>/…` (labs under `authoring/templates/<track>/labs/…`) by `python3 authoring/build.py [substring…]`, embedding tested sources and real command output (`{{include}}`, `{{run}}` on the host, `{{vm :: cmd}}` inside the in-browser Linux, `{{vm mem=1024 :: cmd}}` with 1 GiB of memory). Edit the template, then rebuild only that note (a full rebuild re-measures timings and makes quoted ratios stale). After a rebuild, re-read the prose numbers against the new output (`check-quoted-numbers.mjs` lists the suspects). Templates and `src/content` have drifted in places: diff them before regenerating, or fixes made only in `src/content` are lost. Linux and networking notes are written directly in `src/content` (the Linux lesson templates under `authoring/templates/linux/` are out of date; see `docs/content-review.md`).

## 3. Repository layout

```text
astro.config.mjs              base/site from env SITE and BASE; rehype: glossary links, runnable C blocks, shiki compaction
src/content.config.ts         types for the notes and labs collections (validate.mjs holds the real rules)
src/lib/content.ts            the one content API for pages: tracks, lessons, labs, problems, modules, paths, urls
src/layouts/Base.astro        shell: top bar, bottom bar, search sheet, preferences before first paint, page-transition types
src/components/               Icon, TopicGlyph, Ring, TrackCard, PathCard, LessonRow, ProblemRow, PracticeNav, SearchPanel, ReadingPage (lessons and labs)
src/pages/                    index (first-visit and returning states), start (Get started: two questions → a plan), learn, [track], [track]/[...slug] (lesson), paths, practice (hub, problems, labs, playground), you, search, glossary, about, 404
src/scripts/                  shell.ts (every page), meters.ts (declarative progress), start.ts, lesson.ts, problem.ts, practice-list.ts, playground.ts, terminal.ts, search.ts, you.ts, runner.ts (C compiler worker client)
src/scripts/lib/              store.ts (versioned storage), progress.ts, practice.ts, playground.ts, settings.ts, backup.ts, safety.ts, versions.ts, versions-list.ts, save-file.ts, judge.ts, editor.ts (CodeMirror 6), keyboard.ts (on-screen keyboard), search.ts, search-ui.ts (the search panel), sheet.ts (sheets and Back), thumb.ts and lens.ts (glass), stages.ts (run stages), terminal-queue.ts, terminal-engine.ts (v86), ui.ts, manifest.ts
src/styles/                   fonts.css, tokens.css (looks), base.css, components.css (shared + list pages), reading.css, problem.css, terminal.css
src/plugins/                  rehype-glossary, rehype-runnable, shiki-compact
src/data/                     paths.json, glossary.json, playground.json, id-aliases.json, runnable.json (validated snippets), generated/ (git-ignored)
public/                       manifest, service worker, icon, runner/ (WebAssembly clang) and vm/ (Linux kernel, BIOS, lab programs): both fetched or built, git-ignored
scripts/                      validate, build-data, check-dist, lint-ui, test-lib, test-ui, verify-starters, verify-practice, verify-terminal, validate-snippets, fetch-runner, fetch-linux, vm-run, make-app-icons, check-links.py; lib/ has the shared loaders, the VM runner (vm.mjs) and the 32-bit toolchain (vm-assets.mjs)
android/                      Capacitor 9 project
docs/                         design.md, release-checklist.md, backlog.md, fact-check-log.md, content-review.md
```

**Offline:** `public/sw.js` is a template. At the end of `astro build`, `src/plugins/offline-manifest.mjs` writes every file's hash into `dist/sw.js`; each release downloads only what changed before it takes over. A new large lazy part (like Mermaid) belongs in that plugin's `PARTS`. The You page's "Download everything" is `src/scripts/offline.ts`. `e2e/offline.spec.ts` covers it, with the network off.

URL scheme: lessons `/{track}/{module}/{lesson}/` (numeric prefixes stripped), tracks `/{track}/`, labs `/practice/labs/{track}/{lab}/`, problems `/practice/{track}/{slug}/`, paths `/paths/{id}/`, plus `/start/ /learn/ /practice/ /practice/labs/ /practice/terminal/ /practice/playground/ /you/ /search/ /glossary/ /about/`.

## 4. Commands

```bash
npm run validate        # content gate: front matter, lesson template, problems, paths, glossary, references (--fix re-quotes label: values)
npm run data            # generates src/data/generated/{practice,search-index,manifest}.json and public/search-index.json
npm test                # unit tests: store, progress, practice, settings, backup, judge, search
npm run test:runner     # the in-app compiler and its file system (needs fetch-runner)
npm run lint:ui         # classes used are defined, defined classes are used, data-* hooks match
npm run build           # validate --fix, data, astro build   (SITE=https://dhawan9898.github.io BASE=/notes-app for the Pages build)
npm run check:dist      # links, anchors, h1, titles, accessible names in dist/
npm run test:ui         # jsdom + real page scripts + real compiler (needs a build)
npm run starters        # every starter fails as shipped and passes with its solution under ASan/UBSan (native cc)
npm run practice:verify # every code problem in the in-app WebAssembly compiler: starter not accepted, solution accepted
npm run fetch-linux     # downloads the Linux kernel image and BIOS (SHA-256 pinned) and builds the lab programs into public/vm (needs clang with x86, ld.lld, llvm-ar; first run builds musl, about 5 minutes on a phone)
npm run terminal:verify # the terminal page examples and the in-app labs' commands run in the real VM; add --blocks (npm run terminal:blocks) to rescan lesson command blocks into src/data/terminal-blocks.json
node scripts/vm-run.mjs "cmd" …  # run commands in the in-browser Linux headlessly and print a transcript
npm run snippets        # which C blocks in lessons can run in the app (src/data/runnable.json); re-run after editing C blocks
npm run typecheck       # tsc over src/scripts
npm run test:e2e        # Playwright in Chromium, desktop and phone, over the built site (needs a build; set BASE as the build did)
npm run check           # validate + data + typecheck + test + lint:ui
npm run audit           # editorial report (long lessons, takeaway counts, spelling, thin explanations, tables, Mermaid traps); never fails
node scripts/check-quoted-numbers.mjs [path]  # measurements quoted in prose that are missing from the lesson's output blocks (heuristic; run after regenerating a lesson)
```

**Claude cloud sessions:** Node's `fetch` needs `NODE_USE_ENV_PROXY=1` for `fetch-runner` and `fetch-linux`, and the hosts `binji.github.io` and `i.copy.sh` must be allowed. The musl sites are blocked; put the same tarball in place first (the pinned SHA-256 still checks it): `curl -fo .cache/vm/musl-1.2.5.tar.gz http://archive.ubuntu.com/ubuntu/pool/universe/m/musl/musl_1.2.5.orig.tar.gz`.

## 4a. The in-browser Linux (terminal and labs)

- **What it is:** the v86 PC emulator (WebAssembly, `npm` package `v86`) running a Buildroot Linux 5.6 with BusyBox (i686) and 128 MiB of RAM; serial console in xterm.js on `/practice/terminal/`. Assets in `public/vm/`: `bzImage.bin` (the Android app serves a path without an extension as the home page), `seabios.bin`, `vgabios.bin` (downloaded, SHA-256 pinned in `scripts/lib/vm-assets.mjs`) and `labs.cpio` (built: an initramfs unpacked under `/labs`). Booting is on demand (about 5 to 20 seconds); nothing persists.
- **Lab programs:** every file in `authoring/examples/vm/` is installed in `/labs`: `*.c` is compiled to a static 32-bit executable (clang, lld, a musl libc built once into `.cache/vm` with the compiler-rt integer helpers; musl has no `linux/*.h` headers, so use `<netinet/if_ether.h>`, `<netpacket/packet.h>`), `*.sh` and `*.log/.txt/.csv/.conf` are copied. Pure-computation programs stay portable C so lessons can also give them a Run button.
- **Capabilities:** root, loopback networking, raw packet sockets, `/proc`, BusyBox applets. **Missing:** bridges, veth, network namespaces, `unshare`, `tc`, nftables, `/proc/net/igmp`, `stat`, GNU option sets, a compiler, bash, enforcement of `RLIMIT_AS`, more than 128 MiB (the initrd sits at 64 MiB; the capture tool can boot with more). Labs needing these are `env: machine`.
- **Honest outputs:** `{{vm :: …}}` captures real output from this VM, so lab text must not claim host-specific values. The QoS lab (`env: machine`) keeps transcripts captured earlier on a real machine and says so.
- **Hand-over:** `terminal-queue.ts` turns commands into `?c=` links; the terminal page queues them and types each one only when the shell shows its marked prompt (`terminal-queue.ts`). The window size goes over a second serial port to a helper in the guest, never into the shell. Lesson command blocks that pass `terminal:blocks` get a "Run in terminal" button (`rehype-terminal.mjs`).

## 5. Rules for changes

- **UI**: tokens only (no raw colours outside `tokens.css`/syntax palettes); one implementation per component; no per-page override layers. Touch targets ≥ 44 px.
- **Look**: three looks (`petrol`, the default, `bench` and `blackout`) × light and dark, chosen on the You page (`settings.look`, set as `html[data-look]` before first paint). A look is only a block of raw values at the top of `tokens.css` (palette, topic colors, typefaces, corner size) plus its name in `LOOKS` (`settings.ts`) and a swatch; components never test for a look. To change the default, reorder `LOOKS` and change the fallback in `Base.astro`. Typefaces are self-hosted (`src/assets/fonts`, `fonts.css`).
- **Color**: each topic has one flat field color (`--field`, text on it `--on-field`) and one readable text tint (`--tint`, `--accent`), set by `data-tint`. The field is for the card that leads to a page and that page's header (`.band`); everything else is clear glass. `e2e/design.spec.ts` measures the contrast of text from screenshots, in every look and theme.
- **Material**: liquid glass on every surface, at the owner's request. Soft light in the page's color lies behind everything (`body::before` in `base.css`, colors `--light-*`; it moves with the scroll, never with time). Surfaces that lie on the page are clear fills with a lit edge (`--surface`, `--rim`, `--sheen`) and have no blur; what floats over content blurs too (`--glass`, `--blur`). Two selector lists at the top of `components.css` apply this: add a new surface there. Set `background-color`, not `background`, to change a surface's color, or the sheen is lost. Where text must cover something (a button over code, a full-screen panel), use the opaque `--solid`, `--solid-2`. `lib/lens.ts` bends the rim of `[data-lens]` bars with an SVG filter (Chromium only) and falls back to the blur when frames are late. `html[data-glass='solid']` and `prefers-reduced-transparency` make everything opaque.
- **Layout on phones**: one floating bar at the bottom (`.dock`): the four tabs, or on lessons and problems that page's own controls (slot `dock` of `Base.astro`), never both. The top bar slides away while reading down. Sheets are native `<dialog class="sheet">` opened with `openSheet` (`lib/sheet.ts`: drag down, tap outside, Escape); Android's Back asks `window.dnBack()` first, so anything else that Back should close registers with `onBack`.
- **Motion**: animate only `opacity` and `transform` (the one exception is the height of a folded section); springs are the tokens `--fluid` (settles) and `--gel` (wobbles once); the chosen option of a `.seg` or `.tabs` lies on a drop of glass that slides (`lib/thumb.ts`); all of it is off under reduce-motion (scripted scrolling uses `scrollBehavior()`). Pages change with cross-document View Transitions whose type (next, prev, in, out, morph) is worked out in `Base.astro`'s head script and styled in `base.css`; the opt-in must stay inline in the head. Give an element a `view-transition-name` only under `html[data-vt]` (set while a page changes): a name at rest stops the blur of glass inside that element. `data-morph` makes a tapped card grow into the next page's header.
- **JavaScript**: pages run no JS beyond `shell.ts` unless they import a page script; the C compiler (≈ 58 MB) is fetched only when a reader presses Run.
- **Data hooks**: pages declare behaviour with `data-*` (documented at the top of `meters.ts`); `lint-ui` fails on mismatches.
- **Storage**: only through `src/scripts/lib/store.ts` stores (`dn:progress`, `dn:practice`, `dn:settings`, `dn:playground`, `dn:recent-searches`); change a shape → bump `version` and add a migration plus a test. A new *optional* field needs no new version, and should not get one: stores keep fields they do not know, while a new version locks the data for every copy of the app that is still older.
- **Saved work is never lost silently**: whatever replaces or erases what a reader wrote keeps the old copy (`versions.ts` for drafts, `safety.ts` for whole snapshots in IndexedDB) and offers Undo; a failed write is shown, never reported as saved (`update`/`replace` return false). Unreadable data is copied to `<key>:corrupt` before anything is written; newer data is never written over. New stored data goes into `backup.ts` (read, merge, preview) and `resetAll`.
- **Spelling**: US English in lessons, labs, problems, glossary and UI ("behavior", "neighbor", "optimize"). `npm run audit` flags British forms.
- **Lessons**: concepts first, from the standard/mechanism; tables for layouts and rules; real commands with captured output; Pitfalls only for real failure modes; 3–6 Key takeaways; sources. Don't embed machine-specific values (hostnames, UIDs, home paths, keys). Every lesson above beginner level needs a prerequisite that is the exact title of another lesson.
- **Problems**: tests must catch the classic wrong answer, not only the empty stub; check expected values with the solution; the explanation must stand alone (no "the program above").
- **Be honest about verification**: say what was run and what was not; never invent command output. An explanation inside an output block must follow `<-` so it cannot be mistaken for program output; never edit what a program printed.

## 6. Traps already hit

- YAML: a colon+space in an unquoted value breaks the build. `validate --fix` quotes `label:`; quote `title:`/`summary:` yourself.
- Mermaid: in `sequenceDiagram` a `;` in a message is a separator; in `flowchart` quote node labels. Diagrams have never been rendered on the authoring machine.
- Notes write `<details>` as raw HTML; at rehype time it is a run of sibling `raw` nodes. After changing a rehype plugin delete `.astro` and `node_modules/.astro` (rendered Markdown is cached).
- `build.py` captures stdout and stderr in one pipe, but pipe buffering can still reorder them; when the order matters (an error message before an exit status), capture in a terminal with `script -q -c '…' /dev/null`.
- C demos: compute values into variables before `printf`; print to stderr or flush when a crash is part of the demo; `-O1+` hides branch effects; gcov needs separate object compilation.
- The headless runner's quiet shell (`stty -echo`, `TERM=dumb`) has no line editing: a background job ending while it waits makes it exit and restart. The app's shell is not affected (`e2e/failures.spec.ts`).
- `pkill -f <pattern>` in a tool command kills the tool's own shell; use `pgrep -x` + `kill`.
- The in-app compiler is LLVM 8 for wasm32: pointers and `long` are 4 bytes, no threads/sockets/signals/`mmap`/`<stdatomic.h>`; it crashes on common symbols, so `cc.js` passes `-fno-common`.

## 7. Environment notes

Authoring happens on a Debian VM or in Termux on Android. In Termux: `find`/`grep`/`rg` are broken shell wrappers (use `command grep`), `npm run` cannot find `astro` (run `node node_modules/astro/astro.js build`), there is no browser (use `npm run test:ui` and the checks above), and there is no `/bin/bash`. Node 24 or newer is required. The Android build needs JDK 21 and the Android SDK (platform 37); `.github/workflows/publish.yml` builds the APK in CI.

## 8. Android app and releases

Capacitor 9 wraps `dist/` (Android 8.0 or newer; drawn edge to edge, so fixed bars must pad with `--safe-t`/`--safe-b`, and `shell.ts` matches the system bar icons to the app theme) (`npm run app:sync`, then `cd android && ./gradlew assembleDebug`). The app uses `adjustResize`; the service worker is not registered inside it; folder links are rewritten to `…/index.html` by `shell.ts` because the in-app server answers extension-less paths with the home page. One workflow, `.github/workflows/publish.yml`, runs on every push to `main`: job `checks` runs the whole of `checks.yml` and everything else waits for it (the release gate), then job `site` fetches the compiler and the in-browser Linux once (the built musl toolchain is cached as `vm-toolchain-v1`) and builds the Pages site, `deploy` publishes it, and `app` (skipped when only the top-level Markdown, `docs/`, `.claude/` or workflow files changed; lesson Markdown does release) reuses the fetched files, computes a version from commit messages (`BREAKING CHANGE`/`#major` → major, `feat:`/`#minor` → minor, else patch; a `Release-As: X.Y.Z` line in a commit message sets it instead), builds a signed APK, and `release` (the only job that can write to the repository) tags and publishes it (keystore `android/app/deepnotes.keystore`, or the `ANDROID_*` secrets). A failing app build does not block the Pages deploy. Pull requests also build a debug APK (job `android` in `checks.yml`). Actions are pinned to commit SHAs with the version in a comment; update both together. Downloads in `scripts/lib/vm-assets.mjs` are SHA-256 pinned and may list `mirrors`; musl.libc.org is often unreachable from CI runners.

## 9. Git and publishing

Commit or push only when asked; never force-push. Commits made in these sessions end with the attribution trailer given in the session. Do not put model identifiers in code, comments or notes. Do not create PRs unless asked. The refactor described in `docs/design.md` was developed on branch `refactor/platform`.

## 10. Verification status (read before trusting)

Run and passing on the authoring machine: validator, unit tests, UI lint, dist check, jsdom UI tests (including the real compiler and a fake xterm/engine for the terminal page), starters and practice verification, terminal verification in the real VM, full static build. Every page type has been rendered and screenshotted in headless Chromium at desktop and phone width, light and dark (layout, looks, horizontal overflow). **Never done:** a real device (touch feel, soft-keyboard behaviour, glass performance on a mid-range phone), Mermaid rendering, **v86 and xterm.js in the Android WebView** (they run in desktop Chromium, at desktop and phone size, in `e2e/failures.spec.ts`; boot time and memory use on a phone are unmeasured), and the Android build in this environment. Protocol/standard facts in networking and Linux lessons come from the author's knowledge and cited sources, not from fetching the standards: spot-check before publishing (`docs/fact-check-log.md`).
