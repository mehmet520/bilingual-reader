"""app_texts_test.py - every interface text of the app has German and Turkish. Usage: app_texts_test.py <repo>  -> checked <number>, the missing ones
before it"""
import re, glob, sys
k = sys.argv[1]; keys = set()
for f in glob.glob(k + "/src/app/*.swift"):
    keys |= {m.group(1).encode().decode("unicode_escape").encode("latin-1").decode("utf-8") for m in re.finditer(r'\b(?:L|LF)\("((?:[^"\\]|\\.)*)"', open(f).read())}
for l in ("de", "tr"):
    t = open(f"{k}/src/app/Resources/{l}.lproj/Localizable.strings").read()
    have = {m.group(1).encode().decode("unicode_escape").encode("latin-1").decode("utf-8") for m in re.finditer(r'^"((?:[^"\\]|\\.)*)" =', t, re.M)}
    for x in sorted(keys - have): print(l, x)
print("checked", len(keys))
