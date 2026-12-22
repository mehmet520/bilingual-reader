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
    open(src, "w").write("Heute lernen wir eine schwierige Sprache. Ausdauer brauchen wirklich unbedingt Menschen.\n\n"
                         "Wir spielen gemeinsam im Garten hinter dem Krankenhaus.\n")
    MOCK = ["--langs", "tr,en", "--engine", "mock", "--fallback", "none"]
    run(src, "--hedef", os.path.join(T, "w"), "--word-meanings", *MOCK)
    p = html_in(os.path.join(T, "w"))
    w = words(p) or {}
    it = w.get("items", {})
    ok(w.get("lang") == "tr" and set(it) == {"a0-0:0", "a0-0:1"}, "a list per paragraph, meanings in the first target language: %r" % w)
    allw = [x for v in it.values() for x in v]
    ok({"w": "schwierige", "m": "schwierige"} in it["a0-0:0"] and {"w": "Ausdauer", "l": "ausdauer", "m": "ausdauer"} in it["a0-0:0"],
       "word, dictionary form, meaning without the engine's [tr] tag: %r" % it["a0-0:0"])
    ok(not any(x["w"] in ("wirklich", "unbedingt") for x in allw), "at most 2 words per sentence: %r" % it["a0-0:0"])
    ok(len(allw) <= 4, "the safety limit (30 per 1000 words, at least 3; 2 per sentence): %d" % len(allw))
    # a technical text: terms explained in the text's own language, one per sentence
    tsrc = os.path.join(T, "q.txt")
    open(tsrc, "w").write("Quantenverschraenkung verbindet Teilchen miteinander. Die Wellenfunktion beschreibt Zustaende.\n")
    run(tsrc, "--hedef", os.path.join(T, "q"), "--word-meanings", *MOCK)
    tq = [x for v in ((words(html_in(os.path.join(T, "q"))) or {}).get("items") or {}).values() for x in v]
    ok(tq and all(x.get("k") == "term" and x["m"].startswith("(Erklärung) ") and x.get("t") and not x["t"].startswith("[")
                  for x in tq) and len(tq) <= 3, "technical: terms explained, with an equivalent in the target language: %r" % tq)
    # the word level: chosen independently of the translation level, a higher level gives rarer words; the page records it
    hsrc = os.path.join(T, "h.txt")
    open(hsrc, "w").write("Die Bundesregierung beschloss gestern weitreichende Massnahmen gegen Energieverschwendung.\n")
    got = {}
    for lv in ("A2", "C2"):
        run(hsrc, "--hedef", os.path.join(T, lv), "--word-meanings", "--word-level", lv, *MOCK)
        wl = words(html_in(os.path.join(T, lv))) or {}
        got[lv] = (wl.get("level"), [x["w"] for v in (wl.get("items") or {}).values() for x in v])
    ok(got["A2"] == ("A2", ["Bundesregierung", "beschloss"]) and got["C2"] == ("C2", ["Bundesregierung", "weitreichende"]),
       "word level A2 and C2: %r" % got)
    # Text type: the user's choice overrides the engine (a technical text read as general, a general one as technical)
    run(tsrc, "--hedef", os.path.join(T, "qg"), "--word-meanings", "--text-type", "general", *MOCK)
    wg = words(html_in(os.path.join(T, "qg"))) or {}
    run(hsrc, "--hedef", os.path.join(T, "ht"), "--word-meanings", "--text-type", "technical", *MOCK)
    wt = words(html_in(os.path.join(T, "ht"))) or {}
    ok(wg.get("technical") is False and not any(x.get("k") for v in wg["items"].values() for x in v)
       and wt.get("technical") is True and all(x.get("k") == "term" for v in wt["items"].values() for x in v), "text type general / technical: %r %r" % (wg, wt))
    # Meanings In: another language than the first translation language; a rebuild asking for a third one gets all lists new
    run(src, "--hedef", os.path.join(T, "en"), "--word-meanings", "--word-lang", "en", *MOCK)
    pe = html_in(os.path.join(T, "en"))
    ok((words(pe) or {}).get("lang") == "en", "meanings in English while Turkish is the first translation language")
    r2 = run(pe, "--hedef", os.path.join(T, "en2"), "--word-meanings", "--word-lang", "de", "--events", *MOCK)
    ok((words(html_in(os.path.join(T, "en2"))) or {}).get("lang") == "de" and '"words_report"' in r2.stdout, "a rebuild in another meanings language asks again")
    from importlib import util
    spec = util.spec_from_file_location("wm", os.path.join(K, "word_meanings.py")); sys.path.insert(0, K)
    wm = util.module_from_spec(spec); spec.loader.exec_module(wm)
    pr = wm.prompt("de", "tr", [], "B2")
    ok("CEFR level B2 or higher" in pr and "A1–B1" in pr and "Goethe-Institut" in pr and "Smartphone" in pr, "the prompt names the word level and its reference")
    tp = wm.technical_prompt("de", "x")
    ok("for children" in tp and "When in doubt, answer false" in tp, "a children's or general-knowledge text is not technical")
    r = run(src, "--hedef", os.path.join(T, "bad"), "--word-meanings", "--events", *MOCK, env=dict(base, OKUMA_MOCK_WORDS="badjson"))
    pb = html_in(os.path.join(T, "bad"))
    ok(pb and words(pb) is None and "words_failed" in r.stdout, "malformed answer: no meanings, a warning")
    run(p, "--hedef", os.path.join(T, "r"), *MOCK)
    ok(words(html_in(os.path.join(T, "r"))) == w, "a rebuild keeps them")
    ef = os.path.join(T, "e.json")
    json.dump([{"k": "a0-0:1", "old": ["Wir spielen gemeinsam im Garten hinter dem Krankenhaus."], "new": [{"t": "Wir arbeiten zusammen draussen beim Spielplatz.", "from": [0], "changed": True}]}], open(ef, "w"))
    run(p, "--hedef", os.path.join(T, "e"), "--edits", ef, "--word-meanings", *MOCK)
    it2 = (words(html_in(os.path.join(T, "e"))) or {}).get("items", {})
    ok(it2.get("a0-0:0") == it["a0-0:0"] and [x["w"] for x in it2.get("a0-0:1", [])] == ["arbeiten", "zusammen"],
       "the edited paragraph gets new words, the other keeps its own: %r" % it2)
finally:
    shutil.rmtree(T, ignore_errors=True)
print("%d checks" % n)
