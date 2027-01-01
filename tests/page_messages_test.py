"""page_messages_test.py - every message of the page builder has German and Turkish in its messages.json. Usage: page_messages_test.py <page builder
folder>  -> the ones that have not"""
import ast, json, pathlib, re, sys
d = pathlib.Path(sys.argv[1]); msgs = json.loads((d / "messages.json").read_text(encoding="utf-8")); used = set()
for f in list(d.glob("*.py")) + list(d.glob("collection/*.py")):
    for n in ast.walk(ast.parse(f.read_text(encoding="utf-8"))):     # AST: joins implicitly concatenated strings
        if isinstance(n, ast.Call) and getattr(n.func, "id", None) == "msg" and n.args and isinstance(n.args[0], ast.Constant):
            used.add(n.args[0].value)
for f in d.glob("*.mjs"):
    used |= set(re.findall(r"\bmsg\('((?:[^'\\]|\\.)*)'\)", f.read_text(encoding="utf-8")))
ph = lambda t: sorted(re.findall(r"%[sd]|%\.\d+f", t))
bad = [m for m in used if m not in msgs or any(not msgs[m].get(l) or ph(msgs[m][l]) != ph(m) for l in ("de", "tr"))]
print("\n".join(bad)); sys.exit(0 if used and not bad else 1)
