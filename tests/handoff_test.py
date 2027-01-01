"""handoff_test.py - what a job of the command line hands to the app (bilingual-reader://finished?d=…), read from the file the URL was written to.
Usage: handoff_test.py <file>  -> address, ready, failed, the first ready one is a page, the first failed one is missing.md"""
import base64, json, sys, urllib.parse
url = open(sys.argv[1]).read()
q = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)["d"][0]
d = json.loads(base64.urlsafe_b64decode(q + "=" * (-len(q) % 4)))
print(url.split("?")[0], len(d["results"]), len(d["errors"]), d["results"][0]["html"].endswith(".html"), d["errors"][0]["source"].endswith("missing.md"))
