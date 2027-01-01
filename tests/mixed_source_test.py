"""mixed_source_test.py - the marks of other languages in a mixed source: blocks, a sentence in a paragraph, short and long Arabic. Usage:
mixed_source_test.py <folder of the reading file karisik>"""
import json, re, sys
d = sys.argv[1]; m = json.load(open(d + "/meta.json")); h = open(d + "/karisik.html", encoding="utf-8").read()
want = {"0-0": {"0": {"s": [["Das ist ein ganz kurzer deutscher Satz hier.", "de"]]}, "1": {"l": "ar"}, "2": {"l": "en"}}}
ok = (m.get("block_langs") == want and '<p data-p="1" lang="ar">' in h and '<p data-p="2" lang="en">' in h
      and '<span lang="de" class="ol">Das ist' in h and '<span lang="ar" dir="rtl">بسم الله</span> deriz' in h
      and '<span lang="ar" dir="rtl" class="arl">بسم الله الرحمن الرحيم</span>' in h and ' data-arabic' in h and "@font-face" in h)
sys.exit(0 if ok else 1)
