"""word_meanings_test.py - word meanings with the mock engine (word_meanings.py, make_reader --word-meanings): every source
paragraph gets its words with dictionary form and meaning in the meanings' language, only words that stand in their sentence;
a range per text (the most worth teaching first; below the minimum asked once more); a rebuild keeps them, a larger range adds,
a smaller one removes the least worth teaching; an edited paragraph gets new ones; technical texts get terms with an equivalent
(an answer without them goes to the next engine); text type and meanings language set by the user; a malformed answer warns.
Usage: python3 word_meanings_test.py <repo>"""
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


def flat(w):
    return [x for v in ((w or {}).get("items") or {}).values() for x in v]


def strip_r(v):
    return [{k: x for k, x in e.items() if k != "r"} for e in v]


T = tempfile.mkdtemp(prefix="words-test-")
try:
    base = dict(os.environ, OKUMA_CACHE="off", OKUMA_SESSIZ="1", OKUMA_UI_LANG="en")
    run = lambda *a, env=None: subprocess.run([sys.executable, os.path.join(K, "make_reader.py")] + list(a), env=env or base,
                                              capture_output=True, text=True, timeout=300)
    report = lambda r: next((json.loads(l) for l in r.stdout.splitlines() if l.startswith("{") and '"words_report"' in l), {})
    MOCK = ["--langs", "tr,en", "--engine", "mock", "--fallback", "none"]
    src = os.path.join(T, "a.txt")
    open(src, "w").write("Heute lernen wir eine schwierige Sprache. Ausdauer brauchen wirklich unbedingt Menschen.\n\n"
                         "Wir spielen gemeinsam im Garten hinter dem Krankenhaus.\n")
    run(src, "--hedef", os.path.join(T, "w"), "--word-meanings", "--word-range", "5-8", *MOCK)
    p = html_in(os.path.join(T, "w"))
    w = words(p) or {}
    it = w.get("items", {})
    ok(w.get("lang") == "tr" and set(it) == {"a0-0:0", "a0-0:1"} and w.get("range") == {"words": [5, 8], "terms": [0, 5]},
       "a list per paragraph, meanings in the first target language, the range recorded: %r" % w)
    ok({"w": "schwierige", "m": "schwierige"} in strip_r(it["a0-0:0"]) and {"w": "Ausdauer", "l": "ausdauer", "m": "ausdauer"} in strip_r(it["a0-0:0"])
       and all(x.get("r") == 3 for x in it["a0-0:0"]), "word, dictionary form, meaning without the engine's [tr] tag, its rank: %r" % it["a0-0:0"])
    ok(not any(x["w"] in ("wirklich", "unbedingt") for x in flat(w)) and len(flat(w)) == 5, "at most 2 words per sentence: %r" % flat(w))
    # the range: the most worth teaching (r 5: 12 letters or more in the mock engine) up to the maximum, in document order
    rsrc = os.path.join(T, "r.txt")
    open(rsrc, "w").write("Die Bundesregierung beschloss gestern weitreichende Massnahmen. Die Energieverschwendung steigt jedes Jahr "
                          "deutlich an. Viele Unternehmen investieren inzwischen erhebliche Summen. Klimaschutzprogramme kosten "
                          "Steuerzahler enorme Betraege.\n")
    run(rsrc, "--hedef", os.path.join(T, "r1"), "--word-meanings", "--word-range", "2-3", *MOCK)
    p1 = html_in(os.path.join(T, "r1"))
    ok([x["w"] for x in flat(words(p1))] == ["Bundesregierung", "Energieverschwendung", "Klimaschutzprogramme"],
       "range 2-3: the three most worth teaching: %r" % flat(words(p1)))
    # a larger range on a rebuild only adds; the lemmas it has are not asked again
    r = run(p1, "--hedef", os.path.join(T, "r2"), "--word-meanings", "--word-range", "5-6", "--events", *MOCK)
    p2 = html_in(os.path.join(T, "r2"))
    w2 = [x["w"] for x in flat(words(p2))]
    ok(w2 == ["Bundesregierung", "weitreichende", "Energieverschwendung", "Klimaschutzprogramme", "Steuerzahler"] and report(r).get("sentences") == 4,
       "range 5-6 on a rebuild: the three kept, two added: %r %r" % (w2, report(r)))
    # a smaller range removes the least worth teaching, without asking the engine
    r = run(p2, "--hedef", os.path.join(T, "r3"), "--word-meanings", "--word-range", "1-1", "--events", *MOCK)
    ok([x["w"] for x in flat(words(html_in(os.path.join(T, "r3"))))] == ["Bundesregierung"] and report(r).get("sentences") == 0,
       "range 1-1: the most worth teaching stays, no request: %r" % report(r))
    # below the minimum: asked once more (the mock engine then takes shorter words)
    msrc = os.path.join(T, "m.txt")
    open(msrc, "w").write("Heute lernen wir Sprache. Morgen kommt der Lehrer.\n")
    r = run(msrc, "--hedef", os.path.join(T, "m"), "--word-meanings", "--word-range", "3-4", "--events", *MOCK)
    ok(len(flat(words(html_in(os.path.join(T, "m"))))) == 3 and report(r).get("sentences") == 4,
       "minimum 3: a second request gave them: %r" % report(r))
    # a technical text: terms explained in the text's own language with an equivalent, one per sentence; and rare words
    tsrc = os.path.join(T, "q.txt")
    open(tsrc, "w").write("Quantenverschraenkung verbindet Teilchen miteinander. Die Wellenfunktion beschreibt Zustaende.\n")
    run(tsrc, "--hedef", os.path.join(T, "q"), "--word-meanings", "--word-range", "0-2", *MOCK)
    tq = flat(words(html_in(os.path.join(T, "q"))))
    terms = [x for x in tq if x.get("k") == "term"]
    ok([x["w"] for x in terms] == ["Quantenverschraenkung", "Wellenfunktion"] and all(x["m"].startswith("(Erklärung) ") and x.get("t") and not x["t"].startswith("[") for x in terms)
       and [x["w"] for x in tq if not x.get("k")] == ["verbindet", "beschreibt"], "technical: terms with an equivalent, and words: %r" % tq)
    qh = open(html_in(os.path.join(T, "q")), encoding="utf-8").read()
    ok(qh.index('<p class="wlh">Terms</p>') < qh.index('<p class="wlh">Words</p>') and
       '<b>quantenverschraenkung</b> — <span lang="tr">quantenverschraenkung (tr)</span></div><div class="wl2 wle">(Erklärung) Quantenverschraenkung</div>' in qh,
       "Words and Terms: terms first, a term's equivalent, its explanation under it")
    # terms without the equivalent: the answer does not follow the instructions, the next engine is asked (here none: a warning)
    r = run(tsrc, "--hedef", os.path.join(T, "qn"), "--word-meanings", "--events", *MOCK, env=dict(base, OKUMA_MOCK_WORDS="noterm"))
    ok(report(r).get("engines", {}).get("mock", {}).get("rejected", 0) >= 1 and "words_failed" in r.stdout, "terms without an equivalent: rejected: %r" % report(r))
    sys.path.insert(0, K)
    import word_meanings as wm
    st = {"terms": 0, "no_equivalent": 0, "long": 0}
    g = wm.check_terms({"1": [{"w": "A", "m": "eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn", "k": "term", "t": "a"},
                              {"w": "B", "m": "kurz", "k": "term"}, {"w": "C", "m": "kurz", "k": "term", "t": "c"}]}, "de", "tr", st)
    ok([x["w"] for x in g["1"]] == ["A", "C"] and g["1"][0]["m"].endswith(" …") and len(g["1"][0]["m"].split()) == 11 and st == {"terms": 3, "no_equivalent": 1, "long": 1},
       "a single term without an equivalent dropped, a long explanation cut: %r %r" % (g, st))
    r = run(src, "--hedef", os.path.join(T, "bad"), "--word-meanings", "--events", *MOCK, env=dict(base, OKUMA_MOCK_WORDS="badjson"))
    pb = html_in(os.path.join(T, "bad"))
    ok(pb and words(pb) is None and "words_failed" in r.stdout, "malformed answer: no meanings, a warning")
    run(p, "--hedef", os.path.join(T, "keep"), *MOCK)
    ok(words(html_in(os.path.join(T, "keep"))) == w, "a rebuild keeps them")
    ef = os.path.join(T, "e.json")
    json.dump([{"k": "a0-0:1", "old": ["Wir spielen gemeinsam im Garten hinter dem Krankenhaus."], "new": [{"t": "Wir arbeiten zusammen draussen beim Spielplatz.", "from": [0], "changed": True}]}], open(ef, "w"))
    run(p, "--hedef", os.path.join(T, "e"), "--edits", ef, "--word-meanings", *MOCK)
    it2 = (words(html_in(os.path.join(T, "e"))) or {}).get("items", {})
    ok(it2.get("a0-0:0") == it["a0-0:0"] and [x["w"] for x in it2.get("a0-0:1", [])] == ["arbeiten", "zusammen"],
       "the edited paragraph gets new words, the other keeps its own: %r" % it2)
    # the word level: chosen independently of the translation level, a higher level gives rarer words; the page records it
    hsrc = os.path.join(T, "h.txt")
    open(hsrc, "w").write("Die Bundesregierung beschloss gestern weitreichende Massnahmen gegen Energieverschwendung.\n")
    got = {}
    for lv in ("A2", "C2"):
        run(hsrc, "--hedef", os.path.join(T, lv), "--word-meanings", "--word-level", lv, "--word-range", "0-5", *MOCK)
        wl = words(html_in(os.path.join(T, lv))) or {}
        got[lv] = (wl.get("level"), [x["w"] for x in flat(wl)])
    ok(got["A2"] == ("A2", ["Bundesregierung", "beschloss"]) and got["C2"] == ("C2", ["Bundesregierung", "weitreichende"]), "word level A2 and C2: %r" % got)
    # Text type: the user's choice overrides the engine (a technical text read as general, a general one as technical)
    run(tsrc, "--hedef", os.path.join(T, "qg"), "--word-meanings", "--text-type", "general", "--word-range", "0-5", *MOCK)
    wg = words(html_in(os.path.join(T, "qg"))) or {}
    run(hsrc, "--hedef", os.path.join(T, "ht"), "--word-meanings", "--text-type", "technical", "--word-range", "0-5", *MOCK)
    wt = words(html_in(os.path.join(T, "ht"))) or {}
    ok(wg.get("technical") is False and not any(x.get("k") for x in flat(wg)) and wt.get("technical") is True and any(x.get("k") == "term" for x in flat(wt)),
       "text type general / technical: %r %r" % (wg, wt))
    # Meanings In: another language than the first translation language; a rebuild asking for a third one gets all lists new
    run(src, "--hedef", os.path.join(T, "en"), "--word-meanings", "--word-lang", "en", *MOCK)
    pe = html_in(os.path.join(T, "en"))
    ok((words(pe) or {}).get("lang") == "en", "meanings in English while Turkish is the first translation language")
    r2 = run(pe, "--hedef", os.path.join(T, "en2"), "--word-meanings", "--word-lang", "de", "--events", *MOCK)
    ok((words(html_in(os.path.join(T, "en2"))) or {}).get("lang") == "de" and report(r2).get("sentences", 0) > 0, "a rebuild in another meanings language asks again")
    # the range counts over the whole file, not each "## " part (a news page's subheadings)
    psrc = os.path.join(T, "parts.md")
    open(psrc, "w").write("# Bericht\n\n## Erster Teil\n\nDie Bundesregierung beschloss weitreichende Massnahmen.\n\n"
                          "## Zweiter Teil\n\nKlimaschutzprogramme kosten Steuerzahler enorme Betraege.\n")
    run(psrc, "--hedef", os.path.join(T, "parts"), "--word-meanings", "--word-range", "0-2", *MOCK)
    wp = words(html_in(os.path.join(T, "parts"))) or {}
    ph = open(html_in(os.path.join(T, "parts")), encoding="utf-8").read()
    ok(len(flat(wp)) == 2 and len({k.split(":")[0] for k in wp.get("items", {})}) == 2, "range per file over two parts: %r" % wp)
    ok(ph.count('<details class="wlist"') == 1 and ph.count('<li class="wl"><a href="#s0-words">') == 1
       and ph.index('<details class="wlist"') > ph.index('id="a0-1"'), "one Words and Terms list, after the section's last text, in the contents")
    pr = wm.prompt("de", "tr", [], "B2", aim=(7, 0))
    ok("CEFR level B2 or higher" in pr and "A1–B1" in pr and "Goethe-Institut" in pr and "Smartphone" in pr and "about 7 in all" in pr and "\"r\"" in pr,
       "the prompt names the word level, its reference, the number wanted and the rank")
    tp = wm.technical_prompt("de", "x")
    ok("for children" in tp and "children's encyclopedia" in tp, "a children's or general-knowledge text is not technical")
finally:
    shutil.rmtree(T, ignore_errors=True)
print("%d checks" % n)
