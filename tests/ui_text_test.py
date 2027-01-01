#!/usr/bin/env python3
"""ui_text_test.py - the interface texts of the reading page and of the app, all three languages in one place. Usage: python3 ui_text_test.py <repo>
Last line "N texts, M page keys"; a "FAIL …" line and exit 1 for each text that
- is used by the page (T('…') in the page's JavaScript, bilingual-reader/assets/page, a label or tip of a Settings row) and has no row in ui_text.json (or a shared module's table): it would stay English;
- stands in ui_text.json and nowhere in the code of the page or its builder;
- lacks a language, or has other placeholders ({n}, %s, %@) in German or Turkish than in English;
- says Sie to the reader in German: the rule is address_check.py's (sayfa-cekirdegi; vendor/ carries a copy). A capital "Sie" that means they or she stands
  with its reason in address_ok.json beside this file;
- puts a Turkish ending on a placeholder ("{name}'a": the ending depends on the name) or German quotation marks („) into a Turkish text."""
import json
import os
import pathlib
import re
import sys

K = pathlib.Path(sys.argv[1]).resolve()
READER = pathlib.Path(os.environ.get("OKUMA_READER") or K / "vendor/bilingual-reader/scripts")
SKILLS = READER.parents[1]                      # vendor/ or ~/.agent-skills: the shared modules stand beside bilingual-reader
PAGE = READER.parent / "assets/page"           # the page's own JavaScript, one file a topic (assets/page.js names them)
sys.path[:0] = [str(READER), str(SKILLS / "sayfa-cekirdegi/scripts")]
import address_check
import reader_page

failed = []


def fail(what, text):
    failed.append("FAIL %s: %s" % (what, text))


def load(p):
    return json.loads(pathlib.Path(p).read_text(encoding="utf-8"))


def strings(lang, name):
    """a .strings file of the app: {key: text}"""
    un = lambda s: re.sub(r"\\(.)", lambda m: {"n": "\n", "t": "\t"}.get(m[1], m[1]), s)
    t = (K / "src/app/Resources" / (lang + ".lproj") / (name + ".strings")).read_text(encoding="utf-8")
    return {un(m[1]): un(m[2]) for m in re.finditer(r'^"((?:[^"\\]|\\.)*)"\s*=\s*"((?:[^"\\]|\\.)*)"\s*;', t, re.M)}


# every text as [English, Turkish, German], by file
tables = {"ui_text.json": load(READER / "ui_text.json")}
for name, p in (("messages.json", K / "messages.json"), ("reader messages.json", READER / "messages.json")):
    tables[name] = [[en, v.get("tr") or "", v.get("de") or ""] for en, v in load(p).items()]
app = {l: strings(l, "Localizable") for l in ("tr", "de")}
tables["Localizable.strings"] = [[en, app["tr"].get(en, ""), app["de"].get(en, "")] for en in dict.fromkeys([*app["tr"], *app["de"]])]
info = {l: strings(l, "InfoPlist") for l in ("en", "tr", "de")}
tables["InfoPlist.strings"] = [[v, info["tr"].get(k, ""), info["de"].get(k, "")] for k, v in info["en"].items()]
tables["languages.json"] = [["(sample)", x["sample"], x["sample"]] for x in load(READER / "languages.json") if x["code"] == "de"]

PLACE = re.compile(r"\{\w+(?::\w+)?\}|%(?:\d+\$)?(?:@|lld|\.\d+f|[ds])")
for name, rows in tables.items():
    if not rows:
        fail(name, "no texts read")
    for r in rows:
        if len(r) != 3 or not all(isinstance(x, str) and x.strip() for x in r):
            fail(name + ", a language is missing", r); continue
        en, tr, de = r
        for l, t in (("tr", tr), ("de", de)):
            if name != "languages.json" and sorted(re.sub(r"\d+\$", "", x) for x in PLACE.findall(t)) != sorted(re.sub(r"\d+\$", "", x) for x in PLACE.findall(en)):
                fail("%s, other placeholders in %s" % (name, l), "%s -> %s" % (en, t))
        if re.search(r"(?:%s)['’]\w" % PLACE.pattern, tr):
            fail(name + ", an ending on a placeholder", tr)
        if "„" in tr:
            fail(name + ", German quotation marks in Turkish", tr)

# the German texts say du; those written in the page builder's own code too
ok = load(pathlib.Path(__file__).parent / "address_ok.json")
code = [r for f in address_check.files([READER, PAGE]) if f.suffix != ".json" for r in address_check.rows_of(f)]
every = [r for rows in tables.values() for r in rows if len(r) == 3]
for de, words, en in address_check.problems(every + code, ok):
    fail("German says " + words, de)
for t in set(ok) - {r[2] for r in every + code}:
    fail("address_ok.json allows a text that no longer exists", t)

# what the page asks for: the literals of T(…)'s first argument and the labels and tips of the Settings rows
STR = r"""'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*\""""
LIT = re.compile(STR)


def literals(s, i):
    """the string literals a call may hand over as its first argument, from the index behind its "(": those of a?'x':'y' too, not one compared or inside another call"""
    out, depth = [], 0
    while i < len(s):
        m = LIT.match(s, i)
        if m:
            if depth == 0 and not re.search(r"[=!]==?\s*$", s[max(0, i - 60):i]) and not re.match(r"\s*[=!]==?", s[m.end():m.end() + 60]):
                out.append(m[0])
            i = m.end(); continue
        c = s[i]
        if c in "([{":
            depth += 1
        elif c in ")]}":
            if depth == 0:
                break
            depth -= 1
        elif c == "," and depth == 0:
            break
        i += 1
    return out


used = {}
scripts = {f.name: f.read_text(encoding="utf-8") for f in sorted(PAGE.glob("*.js"))}
for file, source in scripts.items():
    # reader_page.py takes the spaces at both ends of every line out of the page: a text in ` ` may not go over several lines
    for n, line in enumerate(source.split("\n"), 1):
        if line.count("`") % 2 and not line.strip().startswith("//"):
            fail("%s:%d, a text in ` ` over several lines" % (file, n), line.strip()[:80])
    for m in re.finditer(r"(?<![\w.$])T\(", source):
        for x in literals(source, m.end()):
            used.setdefault(address_check._text(x), file + ", T(…)")
    for m in re.finditer(r"\b(label|tip|resetNote):\s*(%s)" % STR, source):
        used.setdefault(address_check._text(m[2]), file + ", " + m[1])
known = {r[0] for r in tables["ui_text.json"] + reader_page.WMP.text_rows() + (reader_page.WCP.text_rows() if reader_page.WCP else [])}
for k, where in used.items():
    if k not in known:
        fail("%s without a row in ui_text.json" % where, k)
# the other way round: a row whose text stands nowhere in the page's code (its comments aside) or in the page builder's: it would be translated on and mislead
# whoever looks for it. A text may also stand inside longer HTML, so the whole code is looked through, not only its strings
written = "\n".join(re.sub(r"^\s*(?://|#).*$", "", f.read_text(encoding="utf-8"), flags=re.M)
                    for f in [*PAGE.rglob("*.js"), *(p for p in READER.rglob("*.py") if "tests" not in p.parts)]).replace("\\'", "'").replace('\\"', '"')
for r in tables["ui_text.json"]:
    if not re.search(r"(?<!\w)%s(?!\w)" % re.escape(r[0]), written):
        fail("ui_text.json has a row nothing asks for", r[0])
if len(used) < 100:                             # the reading above found nothing: the check would pass empty
    fail("assets/page", "only %d texts found" % len(used))

print("\n".join(failed + ["%d texts, %d page keys" % (sum(map(len, tables.values())), len(used))]))
sys.exit(1 if failed else 0)
