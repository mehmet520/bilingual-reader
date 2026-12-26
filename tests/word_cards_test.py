"""word_cards_test.py - words from a reading page into the page's card file (reader_cards.py with the word cards module) with the
mock engine: the card file beside the reading file, named after its title; complete cards appended under a dated heading, read
back by the Kelime Kartı reader when it is on this Mac; a card already in the file skipped; a malformed answer leaves the file
unchanged. Usage: python3 word_cards_test.py <repo>"""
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
    page = os.path.join(T, "Lesetexte.html")
    open(page, "w").write("<html></html>")
    cards = os.path.join(T, "Lesetexte_kelime-kartlari.md")
    open(cards, "w", encoding="utf-8").write("# Lesetexte\n\n## 2026-06-21 — Eski\n\n### der Termin\n- **Anlam:** randevu\n")
    def run(items, env=None):
        req = os.path.join(T, "req.json")
        json.dump({"page": page, "title": "Lesetexte", "native": {"de": "tr"}, "engines": ["apple", "mock"], "items": items},
                  open(req, "w", encoding="utf-8"))
        r = subprocess.run([sys.executable, os.path.join(K, "reader_cards.py"), req], capture_output=True, text=True,
                           env=dict(os.environ, **(env or {})), timeout=120)
        return json.loads(r.stdout or "{}"), r
    words = [{"w": "Geduld", "lang": "de", "s": "Das braucht vor allem Geduld.", "t": "Bu her şeyden önce sabır ister."},
             {"w": "Termin", "lang": "de", "s": "Ich habe einen Termin.", "t": "Bir randevum var."}]
    before = open(cards, encoding="utf-8").read()
    res, r = run(words, env={"WORD_CARDS_MOCK": "badjson"})
    ok(res.get("added") == [] and open(cards, encoding="utf-8").read() == before, "malformed answer: nothing added: %r" % (res or r.stderr[-300:]))
    res, r = run(words)
    text = open(cards, encoding="utf-8").read()
    ok(res.get("added") == ["Geduld"] and res.get("skipped") == ["Termin"] and res.get("engine") == "mock" and res.get("file") == cards,
       "the card file beside the reading file; added and skipped: %r" % (res or r.stderr[-300:]))
    ok("— Lesetexte\n\n### Geduld\n- **Anlam:**" in text and "*Das braucht vor allem Geduld.*" in text, "a dated section with the page's sentence")
    reader = os.path.expanduser("~/Agent-Works/26_Kelime-Karti/web/parse.js")
    if os.path.isfile(reader):
        r2 = subprocess.run(["node", reader, cards], capture_output=True, text=True)
        ok("Geduld" not in r2.stdout.split("\n", 1)[-1], "the Kelime Kartı reader has no problem with the new card: %r" % r2.stdout[-400:])
finally:
    shutil.rmtree(T, ignore_errors=True)
print("%d checks" % n)
