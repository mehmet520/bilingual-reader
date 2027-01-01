"""voice_catalog_test.py - the voices of every language of languages.json, Auto set in each. Usage: voice_catalog.py list | voice_catalog_test.py <languages.json>
-> Mac voices, Microsoft voices, languages"""
import json, sys
voices = json.load(sys.stdin)
langs = [x["code"] for x in json.load(open(sys.argv[1], encoding="utf-8"))]
ok = (set(voices) == set(langs) and len(langs) >= 40 and all(v["auto_microsoft"] for v in voices.values())
      and all((v["auto_mac"] is None) == (not v["mac_good"]) for v in voices.values()))
if not ok:
    sys.exit(1)
print(sum(len(v["mac"]) for v in voices.values()), sum(len(v["microsoft"]) for v in voices.values()), len(langs))
