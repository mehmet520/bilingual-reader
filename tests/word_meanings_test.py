"""word_meanings_test.py - word meanings with the mock engine (word_meanings.py, make_reader --word-meanings): every source
paragraph gets its words with dictionary form and meaning in the first target language, only words that stand in their
sentence; a malformed answer leaves the page without them and warns; a rebuild keeps them; an edited paragraph gets new
ones while the others stay. Usage: python3 word_meanings_test.py <repo>"""
import json, os, re, shutil, subprocess, sys, tempfile
K = sys.argv[1]
n = 0


def html_in(d):
    return next((os.path.join(r, f) for r, _, fs in os.walk(d) for f in fs if f.endswith(".html")), None)


def ok(cond, what):
    global n
    if not cond:
        print("FAIL: " + what); sys.exit(1)
    n += 1


def words(page):
    return json.loads(re.search(r'id="buildinfo">(.*?)</script>', open(page, encoding="utf-8").read(), re.S).group(1)).get("words")


T = tempfile.mkdtemp(prefix="words-test-")
try:
    base = dict(os.environ, OKUMA_CACHE="off", OKUMA_SESSIZ="1", OKUMA_UI_LANG="en")
    run = lambda *a, env=None: subprocess.run([sys.executable, os.path.join(K, "make_reader.py")] + list(a), env=env or base,
                                              capture_output=True, text=True, timeout=300)
    src = os.path.join(T, "a.txt")
    open(src, "w").write("Heute lernen wir eine schwierige Sprache. Geduld braucht jeder Mensch.\n\nWir spielen gemeinsam im Garten.\n")
    MOCK = ["--langs", "tr,en", "--engine", "mock", "--fallback", "none"]
    run(src, "--hedef", os.path.join(T, "w"), "--word-meanings", *MOCK)
    p = html_in(os.path.join(T, "w"))
    w = words(p) or {}
    it = w.get("items", {})
    ok(w.get("lang") == "tr" and set(it) == {"a0-0:0", "a0-0:1"}, "a list per paragraph, meanings in the first target language: %r" % w)
    ok({"w": "schwierige", "m": "[tr] schwierige"} in it["a0-0:0"] and {"w": "Geduld", "l": "geduld", "m": "[tr] geduld"} in it["a0-0:0"]
       and all(len(x["w"]) >= 6 for x in it["a0-0:0"]),
       "word, dictionary form, meaning: %r" % it["a0-0:0"])
    r = run(src, "--hedef", os.path.join(T, "bad"), "--word-meanings", "--events", *MOCK, env=dict(base, OKUMA_MOCK_WORDS="badjson"))
    pb = html_in(os.path.join(T, "bad"))
    ok(pb and words(pb) is None and "words_failed" in r.stdout, "malformed answer: no meanings, a warning")
    run(p, "--hedef", os.path.join(T, "r"), *MOCK)
    ok(words(html_in(os.path.join(T, "r"))) == w, "a rebuild keeps them")
    ef = os.path.join(T, "e.json")
    json.dump([{"k": "a0-0:1", "old": ["Wir spielen gemeinsam im Garten."], "new": [{"t": "Wir arbeiten zusammen draussen.", "from": [0], "changed": True}]}], open(ef, "w"))
    run(p, "--hedef", os.path.join(T, "e"), "--edits", ef, "--word-meanings", *MOCK)
    it2 = (words(html_in(os.path.join(T, "e"))) or {}).get("items", {})
    ok(it2.get("a0-0:0") == it["a0-0:0"] and [x["w"] for x in it2.get("a0-0:1", [])] == ["arbeiten", "zusammen", "draussen"],
       "the edited paragraph gets new words, the other keeps its own: %r" % it2)
finally:
    shutil.rmtree(T, ignore_errors=True)
print("%d checks" % n)
