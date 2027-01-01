"""worker_messages_test.py - every message of the worker has German and Turkish in messages.json, with the same placeholders. Usage:
worker_messages_test.py <repo>  -> the ones that have not"""
import json, re, sys
import glob
k = sys.argv[1]; msgs = json.load(open(k + "/messages.json", encoding="utf-8"))
# make_reader.py and its parts: every file that takes its messages from worker_base.py or youtube_source.py
parts = [s for s in (open(f, encoding="utf-8").read() for f in glob.glob(k + "/*.py")) if re.search(r"^def _\(|^ *from (?:worker_base|youtube_source) import .*\b_\b", s, re.M)]
used = {m for s in parts for m in re.findall(r'\b_\("((?:[^"\\]|\\.)*)"\)', s)}
ph = lambda t: sorted(re.findall(r"%[sd]", t))
bad = [m for m in used if m not in msgs or any(not msgs[m].get(l) or ph(msgs[m][l]) != ph(m) for l in ("de", "tr"))]
print("\n".join(bad)); sys.exit(0 if used and not bad else 1)
