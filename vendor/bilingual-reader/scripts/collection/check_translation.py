# Checks a page translation: has pages/<lang>/<name>.json the structure of pages/blocks/<name>.json (build_collection.py --export)?
# Usage: python3 check_translation.py <source> <lang> [<name> ...]   (without names: all in pages/blocks)
import json, pathlib, re, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from reader_messages import msg  # noqa: E402

root, lang, stems, bad = pathlib.Path(sys.argv[1]).expanduser() / "pages", sys.argv[2], sys.argv[3:], 0
stems = stems or sorted(p.stem for p in (root / "blocks").glob("*.json"))
if not stems:
    sys.exit(msg("pages/blocks empty: run build_collection.py <source> --export first"))
for stem in stems:
    src = json.loads((root / "blocks" / f"{stem}.json").read_text())
    f = root / lang / f"{stem}.json"
    if not f.exists():
        print(f"MISSING {lang}/{stem}"); bad += 1; continue
    try:
        tr = json.loads(f.read_text())
    except Exception as e:
        print(f"BAD JSON {lang}/{stem}: {e}"); bad += 1; continue
    errs = []
    if tr.get("source") != src["source"]:
        errs.append("source hash differs")
    a, b = src["blocks"], tr.get("blocks", [])
    if len(a) != len(b):
        errs.append(f"block count {len(b)} != {len(a)}")
    for i, (x, y) in enumerate(zip(a, b)):
        if x is None:
            if y is not None:
                errs.append(f"#{i} code block must stay null")
            continue
        if not isinstance(y, str) or not y.strip():
            errs.append(f"#{i} empty"); continue
        if re.findall(r"\]\((\S+?)\)", x) != re.findall(r"\]\((\S+?)\)", y):
            errs.append(f"#{i} link URLs changed")
        if sorted(re.findall(r"`[^`]+`", x)) != sorted(re.findall(r"`[^`]+`", y)):
            errs.append(f"#{i} inline code changed")
        if x.count("**") != y.count("**"):
            errs.append(f"#{i} bold markers differ")
    if errs:
        bad += 1
        print(f"FAIL {lang}/{stem}: " + "; ".join(errs[:8]))
    else:
        print(f"OK   {lang}/{stem} ({len(a)} blocks)")
print(msg("%d pages, %d with problems") % (len(stems), bad))
sys.exit(1 if bad else 0)
