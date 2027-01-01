"""language_colors_test.py - the colours of the six languages: at least 7:1 on every background, light and dark.
Usage: scripts/language_colors.py … --json | language_colors_test.py  -> ok or bad, with every contrast"""
import json, sys
d = json.load(sys.stdin)
c = {mode + " " + lang: v for mode in d for lang, v in d[mode]["contrast"].items()}
print(("ok " if len(c) == 12 and min(c.values()) >= 7 else "bad ") + " ".join("%s %.2f" % x for x in c.items()))
