"""services_test.py - the three services: build_app.sh's messages are Services.swift's handlers, their menu names are German and Turkish too. Usage:
services_test.py <repo>"""
import re, sys
k = sys.argv[1]; b = open(k + "/build_app.sh").read(); sw = open(k + "/src/app/Services.swift").read()
msgs = re.findall(r"<key>NSMessage</key><string>(\w+)</string>", b)
names = re.findall(r"<key>default</key><string>([^<]+)</string>", b)
ok = msgs == ["makeReadingFile", "makeReadingFileFromSelection", "openBilingualReader"] and all(("@objc func %s(" % m) in sw for m in msgs)
for l in ("de", "tr"):
    t = open(f"{k}/src/app/Resources/{l}.lproj/ServicesMenu.strings").read()
    ok &= all(('"%s" =' % n) in t for n in names)
sys.exit(0 if ok and len(names) == 3 else 1)
