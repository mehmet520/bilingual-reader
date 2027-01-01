"""app_texts_test.py - every interface text of the app has German and Turkish, and every row of the two tables is a text the app has. Usage: app_texts_test.py
<repo>  -> "checked <number>"; before it the texts without a translation ("missing de …") and the rows nothing in the app asks for ("unused de …"). A text is asked
for when it stands as it is in a string of the source, or as a name in [[ ]] of an info text (InfoView.swift looks such a name up), in the source or in a translation"""
import glob, re, sys

k = sys.argv[1]
plain = lambda s: re.sub(r"\\(?:u\{([0-9a-fA-F]+)\}|(.))", lambda m: chr(int(m[1], 16)) if m[1] else {"n": "\n", "t": "\t"}.get(m[2], m[2]), s)
names = lambda texts: {n for t in texts for n in re.findall(r"\[\[(.+?)\]\]", t)}
source = "\n".join(open(f, encoding="utf-8").read() for f in glob.glob(k + "/src/app/*.swift"))
asked = {plain(m[1]) for m in re.finditer(r'\b(?:L|LF)\("((?:[^"\\]|\\.)*)"', source)}
strings = {plain(m[1]) for m in re.finditer(r'"((?:[^"\\\n]|\\.)*)"', source)}
for l in ("de", "tr"):
    table = open(f"{k}/src/app/Resources/{l}.lproj/Localizable.strings", encoding="utf-8").read()
    rows = {plain(m[1]): plain(m[2]) for m in re.finditer(r'^"((?:[^"\\]|\\.)*)"\s*=\s*"((?:[^"\\]|\\.)*)"\s*;', table, re.M)}
    used = strings | names(strings)
    used |= names(v for x, v in rows.items() if x in used)
    for x in sorted(asked - set(rows)): print("missing", l, x)
    for x in sorted(set(rows) - used): print("unused", l, x)
print("checked", len(asked))
