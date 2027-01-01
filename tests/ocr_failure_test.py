#!/usr/bin/env python3
"""ocr_failure_test.py - macOS's text recognition gives no answer (OCR_TEST of ocr.swift stands in for it). Usage: python3 ocr_failure_test.py <repo> <a scanned PDF of
two pages>. A page that could not be read is never taken for an empty one: it is tried again, the job goes on with the other pages and says which page is missing; a
file without any read page is an error; an empty page is no failure. The faults end at once; a real reading has its full time, so that the test holds while macOS
prepares its recognition model. Last line "N checks"; FAIL lines and exit 1 else."""
import json
import os
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

K, PDF = sys.argv[1:3]
sys.path.insert(0, K)
import app_paths

T = tempfile.mkdtemp(prefix="ocr-failure-")
failed, n = [], 0


def check(name, ok, seen):
    global n
    n += 1
    if not ok:
        failed.append("FAIL %s: %s" % (name, str(seen)[:400]))


def ocr(fault, *args, only="", sure=()):
    r = subprocess.run([app_paths.OCR, *sure, *args], capture_output=True, text=True, timeout=1300, env=dict(os.environ, OCR_TEST=fault, OCR_TEST_ONLY=only))
    return r.returncode, r.stdout, r.stderr


def pages(o):
    """the pages of --json; two empty ones when the program printed something else"""
    try:
        return json.loads(o)["pages"]
    except (ValueError, KeyError):
        return [{}, {}]


def make(fault, source, only=""):
    """make_reader.py --events -> (its events by name, the text of the reading file, the exit code)"""
    out = tempfile.mkdtemp(dir=T)
    env = dict(os.environ, OCR_TEST=fault, OCR_TEST_ONLY=only, OKUMA_LAYOUT="folder", OKUMA_SESSIZ="1", OKUMA_NO_LOG="1", OKUMA_UI_LANG="en")
    r = subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), source, "--hedef", out, "--langs", "", "--events"], capture_output=True, text=True, timeout=1300, env=env)
    ev = [json.loads(x) for x in r.stdout.splitlines() if x.startswith("{")]
    text = "".join(open(os.path.join(d, f), encoding="utf-8").read() for d, _, fs in os.walk(out) for f in fs if f.endswith(".md"))
    return {e["event"]: [x for x in ev if x["event"] == e["event"]] for e in ev}, text, r


blank = os.path.join(T, "blank.pdf")                 # one white page, no text
with open(blank, "wb") as f:
    f.write(b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n")

# every run on its own, three at a time: most of their time is the wait before another try
start = ThreadPoolExecutor(3).submit
runs = {
    "none": start(ocr, "error", PDF),
    "first": start(ocr, "error", "--json", PDF, only="#1"),
    "two_tries": start(ocr, "error:2", "--json", PDF),
    "hang_once": start(ocr, "hang:1", "--json", PDF),
    "lines_once": start(ocr, "lines:1", "--json", PDF),
    "page_told": start(make, "error", PDF, only="s1-"),
    "no_time": start(ocr, "hang", PDF, sure=("--sure", "3")),
    "file_error": start(make, "error", PDF),
    "partial": start(make, "lines", PDF),
    "all_read": start(make, "", PDF),
    "blank_page": start(ocr, "", "--json", blank),
    "blank_file": start(make, "", blank),
}

# the program itself
c, o, e = runs["none"].result()
check("no page read: code 3, the reason, nothing on stdout", c == 3 and not o.strip() and "sayfa 1" in e and "OCR_TEST 1" in e, (c, o, e))
c, o, e = runs["first"].result()
p = pages(o)
check("page 1 unread, page 2 read", c == 3 and p[0].get("error") and p[1].get("lines") and not p[1].get("error"), (c, o[:200], e))
c, o, e = runs["two_tries"].result()
check("two failed tries, then read", c == 0 and all(x.get("lines") and "error" not in x for x in pages(o)), (c, o[:200], e))
c, o, e = runs["hang_once"].result()
check("a reading that never returns is ended and tried again", c == 0 and all(x.get("lines") for x in pages(o)), (c, o[:200], e))
c, o, e = runs["lines_once"].result()
check("wide lines left out once: read again", c == 0 and all(x.get("lines") and "missing" not in x for x in pages(o)), (c, o[-200:], e))

# the reading file
ev, text, r = runs["page_told"].result()
w = [x for x in ev.get("warning", []) if x["code"] == "ocr_pages"]
check("reading file: the missing page is told", len(w) == 1 and w[0]["pages"] == [1] and "tweede pagina" in text and "eerste alinea" not in text and "page 1" in r.stderr, (w, r.stderr[-300:]))
c, o, e = runs["no_time"].result()
check("no answer within the time given", c == 3 and not o.strip() and "yanit vermedi" in e, (c, o, e))
ev, text, r = runs["file_error"].result()
err = (ev.get("file_error") or [{}])[0].get("detail", "")
check("reading file: no page read is an error that says so", "gave no answer" in err and not text and "file_done" not in ev, (err, r.stdout[-300:]))
ev, text, r = runs["partial"].result()
w = [x for x in ev.get("warning", []) if x["code"] == "ocr_partial"]
check("reading file: incomplete pages are told", len(w) == 1 and w[0]["pages"][0] == 1, (ev.get("warning"), r.stderr[-300:]))
ev, text, r = runs["all_read"].result()
check("reading file: nothing is told when all was read", "warning" not in ev and "eerste alinea" in text and "tweede pagina" in text, (ev.get("warning"), text[:200]))
c, o, e = runs["blank_page"].result()
check("an empty page is no failure", c == 0 and pages(o)[0].get("lines") == [] and not e.strip(), (c, o, e))
ev, text, r = runs["blank_file"].result()
err = (ev.get("file_error") or [{}])[0].get("detail", "")
check("an empty file: no text, not \"no answer\"", "no text to read" in err, err)

subprocess.run(["/bin/rm", "-r", T])
print("\n".join(failed + ["%d checks" % n]))
sys.exit(1 if failed else 0)
