"""licenses_test.py - everything in the built app that somebody else made has its license in the app's THIRD_PARTY_LICENSES.
Two ways: the parts known by name, and whatever in the app looks like somebody else's work (a license file, a font, a framework, a _vendor folder, a Python package, a minified script),
so that a part that comes in later is not forgotten.
Usage: licenses_test.py <Bilingual-Reader.app>   -> "N parts", or what is missing and exit code 1"""
import pathlib, re, sys

APP = pathlib.Path(sys.argv[1]) / "Contents"
R = APP / "Resources"
text = (R / "THIRD_PARTY_LICENSES").read_text(encoding="utf-8")
flat = re.sub(r"\s+", " ", text)
KNOWN = {"Python": "Python Software Foundation License", "Sparkle": "Andy Matuschak", "bsdiff in Sparkle": "Colin Percival", "sais-lite in Sparkle": "Yuta Mori", "Ed25519 in Sparkle": "Orson Peters",
         "SUSignatureVerifier in Sparkle": "Mark Hamlin", "Amiri": "The Amiri Project Authors", "simplemma": "Adrien Barbaresi", "simplemma's data": "Open Database License", "CEFR-J": "Yukio Tono",
         "Floating UI": "Floating UI", "Feather Icons": "Cole Bemis"}
missing = [k for k, v in KNOWN.items() if v not in flat]
found = 0


def told(what, name):
    global found
    found += 1
    if name.lower() not in flat.lower():
        missing.append(f"{what}: {name}")


for f in sorted((APP / "Frameworks").iterdir()):
    told("framework", f.stem)
for f in sorted((R / "scripts").rglob("*")):
    rel = str(f.relative_to(R))
    if f.is_dir():
        if f.parent.name == "_vendor" and f.name != "__pycache__":
            told("_vendor", f.name)
    elif re.search(r"(LICEN[CS]E|COPYING|OFL|NOTICE)", f.name):
        line = re.search(r"Copyright[^\n]+", f.read_text(encoding="utf-8", errors="replace"))
        told(rel, re.sub(r"\s+", " ", line[0]).strip() if line else f.stem)
    elif f.suffix in (".woff", ".woff2", ".ttf", ".otf"):
        told("font", f.name.split("-")[0])
    elif re.search(r"\.min\.(js|css)$", f.name):
        told("minified", f.name.split(".")[0].replace("-", " "))
for f in sorted(R.glob("python/lib/python3*/site-packages/*.dist-info")):
    told("Python package", f.name.split("-")[0])
if missing:
    sys.exit("no license in THIRD_PARTY_LICENSES: " + "; ".join(missing))
print(f"{len(KNOWN)} parts by name, {found} found in the app")
