"""palette_contrast_test.py - the shipped palettes: text and highlight text at least 7:1, the frame 4.5:1, in every theme.
Usage: scripts/palette_contrast.py … --json | palette_contrast_test.py  -> ok <palette:light/dark …>, or bad <what is too low>"""
import json, sys
palettes = json.load(sys.stdin)
LIMITS = (("text", 7), ("hl", 7), ("frame", 4.5))
bad = [f"{name} {mode} {k} {v[mode][k]}" for name, v in palettes.items() for mode in ("light", "dark") for k, limit in LIMITS
       if v[mode][k] is not None and v[mode][k] < limit]
if len(palettes) >= 3 and not bad:
    print("ok " + " ".join("%s:%s/%s" % (name, v["light"]["text"], v["dark"]["text"]) for name, v in palettes.items()))
else:
    print("bad " + " ".join(bad))
