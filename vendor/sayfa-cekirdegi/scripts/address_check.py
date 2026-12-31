#!/usr/bin/env python3
"""address_check.py - the German interface texts say "du" to the reader, never "Sie" (arayuz-tasarimi skill, references/ui-template.md §9). The one rule for
every module and tool; a tool's own test calls it and writes no second one.

As a function:
    sys.path.insert(0, "<skills>/sayfa-cekirdegi/scripts"); import address_check
    address_check.problems(rows, ok)      # rows: [en, tr, de] each; ok: {German text: why it is right} -> [(German text, the words, English text)]
On the command line:
    python3 address_check.py [--ok OK.json] [file or folder ...]        # *.json, *.js, *.py; without one: every shared page module
    -> a FAIL line for each text, an OK line with the reason for each allowed one; the last line counts them; exit 1 when one fails

What counts: Sie, Ihnen, Ihr, Ihre, Ihrem … with a capital. "sie" (they, she) is no address and passes; at a sentence's start it has a capital too: such a
text is allowed by name, with its reason, in the OK file {"German text": "reason"} (the modules': address_ok.json beside this file). An allowed text
that no longer stands anywhere fails as well, so the list never goes stale."""
import argparse
import json
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).resolve().parent
SKILLS = HERE.parents[1]
OK_FILE = HERE / "address_ok.json"
FORMAL = re.compile(r"\b(?:Sie|Ihnen|Ihr(?:e[mnrs]?|erseits|etwegen)?)\b")
SKIP = {"vendor", "node_modules", "tests", "docs", "archive", "dist", "__pycache__", "fixtures"}
STR = r"""(?:"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')"""
ROW = re.compile(r"\[\s*(%s)\s*,\s*(%s)\s*,\s*(%s)\s*[,\]]" % (STR, STR, STR))   # a [en, tr, de] row in code
DE = re.compile(r"""["']?\bde["']?\s*:\s*(%s)""" % STR)                          # {en: …, tr: …, de: …} in code


def problems(rows, ok=None):
    """the rows [en, tr, de] whose German text says Sie to the reader and is not in ok -> [(German text, "Sie, Ihre", English text)]"""
    out = []
    for r in rows:
        words = FORMAL.findall(r[2] or "")
        if words and not str((ok or {}).get(r[2]) or "").strip():
            out.append((r[2], ", ".join(dict.fromkeys(words)), r[0]))
    return out


def _text(literal):
    return re.sub(r"\\(u[0-9a-fA-F]{4}|.)", lambda m: chr(int(m[1][1:], 16)) if len(m[1]) == 5 else {"n": "\n", "t": "\t"}.get(m[1], m[1]), literal[1:-1])


def _json_rows(x):
    if isinstance(x, dict):
        if isinstance(x.get("de"), str):
            yield [str(x.get("en") or ""), str(x.get("tr") or ""), x["de"]]
        for v in x.values():
            yield from _json_rows(v)
    elif isinstance(x, list):
        if len(x) >= 3 and all(isinstance(v, str) for v in x[:3]):
            yield x[:3]
        for v in x:
            yield from _json_rows(v)


def rows_of(path):
    """the [en, tr, de] rows of a file: a JSON table or question set, or the rows and {en, tr, de} written in a script"""
    path = pathlib.Path(path)
    s = path.read_text(encoding="utf-8")
    if path.suffix == ".json":
        return list(_json_rows(json.loads(s)))
    return [[_text(m[1]), _text(m[2]), _text(m[3])] for m in ROW.finditer(s)] + [["", "", _text(m[1])] for m in DE.finditer(s)]


def files(paths=None):
    if not paths:
        paths = [d / sub for d in sorted(SKILLS.iterdir()) if d.name.endswith("-modulu") or d.name in ("sayfa-cekirdegi", "kelime-verisi") for sub in ("assets", "scripts")]
        paths = [p for p in paths if p.is_dir()]
    out = []
    for p in map(pathlib.Path, paths):
        if p.is_dir():
            out += [f for f in sorted(p.rglob("*")) if f.suffix in (".json", ".js", ".py") and not f.name.endswith(".min.js") and not SKIP & set(f.relative_to(p).parts)]
        elif p.is_file():
            out.append(p)
        else:
            raise SystemExit("no such file or folder: %s" % p)
    return [f for f in out if f.resolve() not in (OK_FILE, pathlib.Path(__file__).resolve())]


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("paths", nargs="*")
    ap.add_argument("--ok", help='{"German text": "reason"} (default: address_ok.json, for the shared modules)')
    a = ap.parse_args(argv)
    okf = pathlib.Path(a.ok) if a.ok else None if a.paths else OK_FILE
    ok = json.loads(okf.read_text(encoding="utf-8")) if okf else {}
    n = read = bad = allowed = 0
    seen = set()
    for f in files(a.paths):
        rows = rows_of(f)
        read += bool(rows)
        n += len(rows)
        name = f.resolve().relative_to(SKILLS) if f.resolve().is_relative_to(SKILLS) else f
        for r in rows:
            if r[2] in ok and r[2] not in seen:
                seen.add(r[2])
                print("%s %s: %s  (%s)" % ("OK  " if ok[r[2]].strip() else "FAIL no reason given:", name, r[2], ok[r[2]]))
                allowed += 1
        for de, words, en in problems(rows, ok):
            bad += 1
            print("FAIL %s: [%s] %s" % (name, words, de))
    for t in ok:
        if t not in seen:
            bad += 1
            print("FAIL allowed, but no longer in any text: %s" % t)
    if not n:
        bad += 1
    print("%d German texts in %d files, %d allowed, %d fail, %s" % (n, read, allowed, bad, "failed" if bad else "passed"))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
