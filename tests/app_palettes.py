"""app_palettes.py - the palettes the app ships (PageColors.swift), as the app passes them to the worker. Usage:
  all <PageColors.swift>      every palette with its name (--palettes)
  first <what all printed>    the first one's colours (--colors)"""
import json, re, sys
NAMES = {"pastel": "Pastel", "highContrast": "High Contrast", "warm": "Warm", "bright": "Bright"}
if sys.argv[1] == "all":
    palettes = json.loads(re.search(r'shippedJSON = """\n(.*?)\n\s*"""', open(sys.argv[2], encoding="utf-8").read(), re.S).group(1))
    for p in palettes:
        p["name"] = NAMES[p["id"]]
    print(json.dumps(palettes))
else:
    p = json.loads(sys.argv[2])[0]
    print(json.dumps({k: v for k, v in p.items() if k not in ("id", "name")}))
