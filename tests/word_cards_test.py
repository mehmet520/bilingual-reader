"""word_cards_test.py - words from a reading page into the word list (word_cards.py) with the mock engine: complete
entries appended under a dated heading, read back by the Kelime Kartı reader when it is on this Mac, a word already in the
list skipped, a malformed answer leaves the list unchanged. Usage: python3 word_cards_test.py <repo>"""
import json, os, shutil, subprocess, sys, tempfile
K = sys.argv[1]
n = 0


def ok(cond, what):
    global n
    if not cond:
        print("FAIL: " + what); sys.exit(1)
    n += 1


T = tempfile.mkdtemp(prefix="cards-test-")
try:
    lst = os.path.join(T, "Almanca kelime gecmisi.md")
    open(lst, "w", encoding="utf-8").write("# Almanca kelime geçmişi\n\n## 2026-06-21 — Eski\n\n### der Termin\n- **Anlam:** randevu\n")
    def run(words, env=None):
        req = os.path.join(T, "req.json")
        json.dump({"file": lst, "lang": "de", "native": "tr", "title": "Lesetexte", "engines": ["apple", "mock"], "words": words},
                  open(req, "w", encoding="utf-8"))
        r = subprocess.run([sys.executable, os.path.join(K, "word_cards.py"), req], capture_output=True, text=True,
                           env=dict(os.environ, **(env or {})), timeout=120)
        return json.loads(r.stdout or "{}"), r
    before = open(lst, encoding="utf-8").read()
    res, r = run([{"w": "Geduld", "s": "Das braucht vor allem Geduld.", "t": "Bu her şeyden önce sabır ister."},
                  {"w": "Termin", "s": "Ich habe einen Termin.", "t": "Bir randevum var."}], env={"OKUMA_MOCK_CARDS": "badjson"})
    ok(res.get("added") == [] and open(lst, encoding="utf-8").read() == before, "malformed answer: nothing added: %r" % (res or r.stderr[-300:]))
    res, r = run([{"w": "Geduld", "s": "Das braucht vor allem Geduld.", "t": "Bu her şeyden önce sabır ister."},
                  {"w": "Termin", "s": "Ich habe einen Termin.", "t": "Bir randevum var."}])
    text = open(lst, encoding="utf-8").read()
    ok(res.get("added") == ["Geduld"] and res.get("skipped") == ["Termin"] and res.get("engine") == "mock", "added and skipped: %r" % (res or r.stderr[-300:]))
    ok("— Lesetexte\n\n### Geduld\n- **Anlam:**" in text and "*Das braucht vor allem Geduld.*" in text, "a dated section with the page's sentence")
    reader = os.path.expanduser("~/Agent-Works/26_Kelime-Karti/web/parse.js")
    if os.path.isfile(reader):
        r2 = subprocess.run(["node", reader, lst], capture_output=True, text=True)
        ok("Geduld" not in r2.stdout.split("\n", 1)[-1], "the Kelime Kartı reader has no problem with the new entry: %r" % r2.stdout[-400:])
finally:
    shutil.rmtree(T, ignore_errors=True)
print("%d checks" % n)
