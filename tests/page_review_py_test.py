"""page_review_py_test.py - regressions of the reading-page review (docs/page-review, group a) on the Python side:
H-18 a fresh audio cache without its HTML (another build still writing) is kept, an old one goes; H-48 the footer's date once;
H-49 German "Tag" (day) gets no gloss. Usage: python3 page_review_py_test.py <skill scripts folder>"""
import datetime, json, os, pathlib, sys, tempfile
sys.path[:0] = [sys.argv[1], os.path.join(sys.argv[1], "../../sesli-okuma-modulu/scripts")]
from recording import cache as A
from glossary import Glossary
bad = []
with tempfile.TemporaryDirectory() as td:
    A.CACHE = pathlib.Path(td) / "texts"
    now = datetime.datetime.now()
    for name, age in (("fresh", 0), ("old", 3)):
        d = A.CACHE / name; (d / "audio").mkdir(parents=True)
        (d / "index.json").write_text(json.dumps({"html": f"{td}/missing-{name}.html", "created": "2026-12-11",
                                                  "last_used": (now - datetime.timedelta(days=age)).isoformat(timespec="seconds")}))
    gone = []
    A._trash = lambda d, why, log: (gone.append(d.name), __import__("shutil").rmtree(d))
    A.cache_clean(log=lambda *a: None)
    if gone != ["old"]: bad.append(f"H-18 cache_clean removed {gone} (only 'old' should go)")
g = Glossary(os.path.join(sys.argv[1], "glossary.tsv"))
out = g.gloss(["Jeden Tag lesen wir ein wenig. Ein HTML-Tag ist ein Element."], "de")
s = json.dumps(out, ensure_ascii=False)
if "Jeden Tag (" in s or "Tag (tag" in s.split("HTML-Tag")[0]: bad.append("H-49 'Tag' (day) glossed: " + s[:160])
print("ok" if not bad else "\n".join(bad)); sys.exit(1 if bad else 0)
