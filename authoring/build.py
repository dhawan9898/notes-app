#!/usr/bin/env python3
"""Assemble notes from templates, embedding tested source files and real command output.

Directives (each on its own line in authoring/templates/<track>/<module>/<note>.md):
  {{include c/dir/file.c}}              -> fenced code block (language from extension)
  {{include path/to/file.c 10-30}}        -> only lines 10-30
  {{run c/dir :: command}}       -> "$ command" + its stdout/stderr (run in that dir, 300 s timeout)
  {{vm :: command}}              -> "$ command" + its output, run inside the in-browser Linux (programs from examples/vm are in /labs;
                                    {{vm mem=1024 :: command}} gives the virtual machine 1 GiB instead of 128 MiB;
                                    needs `npm run fetch-linux` first). Several commands: {{vm :: cmd1 ;; cmd2}}, run in one session.
Output goes to src/content/notes/<track>/<module>/<note>.md, or to src/content/labs/<track>/<module>/<note>.md for
templates under authoring/templates/<track>/labs/.
"""
import re, shutil, subprocess, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
TPL = ROOT / "authoring" / "templates"
OUT = ROOT / "src" / "content" / "notes"
LABS = ROOT / "src" / "content" / "labs"
LANG = {".c": "c", ".h": "c", ".py": "python", ".sh": "bash", ".mk": "make", ".txt": "text", ".S": "asm", ".s": "asm", ".ld": "text"}

def include(arg):
    parts = arg.split()
    p = ROOT / "authoring" / "examples" / parts[0]
    text = p.read_text().rstrip("\n").split("\n")
    if len(parts) > 1:
        a, b = parts[1].split("-")
        text = text[int(a) - 1:int(b)]
    return "```" + LANG.get(p.suffix, "text") + "\n" + "\n".join(text) + "\n```"

def run(arg):
    where, cmd = [x.strip() for x in arg.split("::", 1)]
    # stderr goes into the same pipe as stdout, so error messages appear where the program printed them (not all at the end)
    r = subprocess.run(cmd, shell=True, cwd=ROOT / "authoring" / "examples" / where, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=300, executable=shutil.which("bash") or "/bin/bash")
    out = r.stdout.rstrip("\n")
    return "```text\n$ " + cmd + "\n" + out + "\n```"

def vm(arg):
    head, rest = arg.split("::", 1)                        # "{{vm mem=1024 :: cmd}}": mem=MiB sets the virtual machine's memory
    opts = ["--" + o for o in head.split() if o.startswith("mem=")]
    cmds = [c.strip() for c in rest.split(";;")]
    r = subprocess.run(["node", str(ROOT / "scripts" / "vm-run.mjs"), *opts, *cmds], capture_output=True, text=True, timeout=600, cwd=ROOT)
    if r.returncode != 0:
        raise SystemExit("vm directive failed: " + (r.stderr or r.stdout)[-800:])
    return "```text\n" + r.stdout.rstrip("\n") + "\n```"

def render(src):
    def sub(m):
        kind, arg = m.group(1), m.group(2).strip()
        return include(arg) if kind == "include" else run(arg) if kind == "run" else vm(arg)
    return re.sub(r"^\{\{(include|run|vm) (.+?)\}\}$", sub, src, flags=re.M)

def main():
    only = sys.argv[1:]
    n = 0
    for tpl in sorted(TPL.rglob("*.md")):
        rel = tpl.relative_to(TPL)
        if only and not any(o in str(rel) for o in only):
            continue
        parts = rel.parts
        dst = LABS / parts[0] / pathlib.Path(*parts[2:]) if len(parts) > 2 and parts[1] == "labs" else OUT / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_text(render(tpl.read_text()))
        n += 1
        print("built", rel)
    print(f"{n} note(s) built")

if __name__ == "__main__":
    main()
