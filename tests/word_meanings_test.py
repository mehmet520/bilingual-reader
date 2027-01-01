"""word_meanings_test.py - word meanings with the mock engine (reader_words.py with the shared module word_meanings, make_reader
--word-meanings): every source
paragraph gets its words with dictionary form and meaning in the meanings' language, only words that stand in their sentence;
a range per text (the most worth teaching first; below the minimum asked once more); a rebuild keeps them, a larger range adds,
a smaller one removes the least worth teaching; an edited paragraph gets new ones; technical texts get terms with an equivalent
(an answer without them goes to the next engine); text type and meanings language set by the user; a malformed answer warns;
a rebuild asks again when the word level, the text type or the candidates change; a page without meanings gets them.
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
    # no level list of this Mac's own (Settings > Components fetches them): one would leave out the easy words the checks ask for
    base = dict(os.environ, OKUMA_CACHE="off", OKUMA_SESSIZ="1", OKUMA_UI_LANG="en", WORD_LEVELS_DIR=os.path.join(T, "no-lists"))
    run = lambda *a, env=None: subprocess.run([sys.executable, os.path.join(K, "make_reader.py")] + list(a), env=env or base,
                                              capture_output=True, text=True, timeout=300)
    report = lambda r: next((json.loads(l) for l in r.stdout.splitlines() if l.startswith("{") and '"words_report"' in l), {})
    MOCK = ["--langs", "tr,en", "--engine", "mock", "--fallback", "none"]
    src = os.path.join(T, "a.txt")
    open(src, "w").write("Heute lernen wir eine schwierige Sprache. Ausdauer brauchen wirklich unbedingt Menschen.\n\n"
                         "Wir spielen gemeinsam im Garten hinter dem Krankenhaus.\n")
    run(src, "--hedef", os.path.join(T, "w"), "--word-meanings", "--word-range", "250-300", *MOCK)
    p = html_in(os.path.join(T, "w"))
    w = words(p) or {}
    it = w.get("items", {})
    ok(w.get("lang") == "tr" and set(it) == {"a0-0:0", "a0-0:1"} and w.get("range") == {"words": [250, 300], "terms": [10, 15]},
       "a list per paragraph, meanings in the first target language, the range recorded: %r" % w)
    ok(all(x.get("x", "").startswith("Beispiel mit ") and x.get("xt", "").startswith("örnek: ") for x in flat(w)),
       "an example sentence of the engine's own and its translation, without the engine's tags: %r" % flat(w)[:1])
    ok({"w": "schwierige", "m": "schwierige"} in [{k: v for k, v in e.items() if k in ("w", "l", "m")} for e in it["a0-0:0"]] and {"w": "Ausdauer", "l": "ausdauer", "m": "ausdauer"} in [{k: v for k, v in e.items() if k in ("w", "l", "m")} for e in it["a0-0:0"]]
       and all(x.get("r") == 5 for x in it["a0-0:0"]), "word, dictionary form, meaning without the engine's [tr] tag, its rank: %r" % it["a0-0:0"])
    ok(not any(x["w"] == "unbedingt" for x in flat(w)) and len(flat(w)) == 6 and w.get("more") == {}, "at most 3 candidates per sentence: %r" % flat(w))
    # the range per 1000 words: the most worth teaching (r 9: 12 letters or more in the mock engine) marked up to the maximum, in
    # document order; the other ranked candidates kept as "more" (OKUMA_CANDIDATES: as many as the tiny text has)
    cbase = dict(base, OKUMA_CANDIDATES="1000")
    rsrc = os.path.join(T, "r.txt")
    open(rsrc, "w").write("Die Bundesregierung beschloss gestern weitreichende Massnahmen. Die Energieverschwendung steigt jedes Jahr "
                          "deutlich an. Viele Unternehmen investieren inzwischen erhebliche Summen. Klimaschutzprogramme kosten "
                          "Steuerzahler enorme Betraege.\n")
    run(rsrc, "--hedef", os.path.join(T, "r1"), "--word-meanings", "--word-range", "100-125", *MOCK, env=cbase)
    p1 = html_in(os.path.join(T, "r1"))
    w1 = words(p1)
    ok([x["w"] for x in flat(w1)] == ["Bundesregierung", "weitreichende", "Energieverschwendung"] and sum(len(v) for v in w1["more"].values()) == 8,
       "range 100-125 per 1000 words (24 words: 2-3): the three most worth teaching marked, eight more: %r" % w1)
    # the reader's changes to the word lists (page: removed entries and the order, sent with Edit Text's changes): the rebuild marks the
    # first ones within the range from that order, without the engine; a removed lemma is never shown again
    wf = os.path.join(T, "wed.json")
    json.dump({"edits": [], "words": {"removed": ["a0-0:0|weitreichende"], "order": {"word": [
        "a0-0:0|Steuerzahler", "a0-0:0|Bundesregierung", "a0-0:0|deutlich", "a0-0:0|Energieverschwendung"]}}}, open(wf, "w"))
    r = run(p1, "--hedef", os.path.join(T, "rw"), "--edits", wf, "--events", *MOCK, env=cbase)
    ww = words(html_in(os.path.join(T, "rw"))) or {}
    ok([x["w"] for x in flat(ww)] == ["Bundesregierung", "deutlich", "Steuerzahler"] and ww.get("removed") == ["weitreichende"]
       and not any(x["w"] == "weitreichende" for v in ww.get("more", {}).values() for x in v) and report(r).get("sentences") == 0,
       "the reader's order and removal: %r" % ww)
    # entries moved between Words and Off-list words (count): exactly the first "count" of the edited order are marked, also beyond
    # the range, the others stay candidates
    json.dump({"edits": [], "words": {"removed": [], "count": {"word": 4}, "order": {"word": [
        "a0-0:0|Steuerzahler", "a0-0:0|Bundesregierung", "a0-0:0|deutlich", "a0-0:0|Energieverschwendung", "a0-0:0|weitreichende"]}}}, open(wf, "w"))
    r = run(p1, "--hedef", os.path.join(T, "rc"), "--edits", wf, "--events", *MOCK, env=cbase)
    wc = words(html_in(os.path.join(T, "rc"))) or {}
    ok(sorted(x["w"] for x in flat(wc)) == ["Bundesregierung", "Energieverschwendung", "Steuerzahler", "deutlich"]
       and any(x["w"] == "weitreichende" for v in wc.get("more", {}).values() for x in v) and report(r).get("sentences") == 0,
       "moves between a list and its off-list (count 4): those four marked: %r" % [x["w"] for x in flat(wc)])
    # the words the reader asked a meaning for on the page (Add Meaning, sent with the list edits): the rebuild writes them with the
    # engine and files them by their kind, marked and flagged "q" (the level filter keeps them); a candidate already there is marked
    # without asking; one that cannot get a meaning stays in "requested" with the reason; taken off (dropped) it goes
    cand = next(x["w"] for v in w1["more"].values() for x in v)
    json.dump({"edits": [], "words": {"requested": [{"k": "a0-0:0", "w": "gestern", "lang": "de", "s": "Die Bundesregierung beschloss gestern weitreichende Massnahmen."},
                                                    {"k": "a0-0:0", "w": "jedes", "lang": "de"}, {"k": "a0-0:0", "w": cand, "lang": "de"},
                                                    {"k": "a0-0:0", "w": "Fehlwort", "lang": "de"}]}}, open(wf, "w"))
    r = run(p1, "--hedef", os.path.join(T, "rq"), "--edits", wf, "--events", *MOCK, env=cbase)
    pq = html_in(os.path.join(T, "rq"))
    wq = words(pq) or {}
    q = {x["w"]: x for x in flat(wq) if x.get("q")}
    ok(set(q) == {"gestern", "jedes", cand} and q["gestern"].get("x", "").startswith("Beispiel mit ") and not any(x["w"] == cand for v in wq.get("more", {}).values() for x in v)
       and wq.get("requested") == [{"k": "a0-0:0", "w": "Fehlwort", "lang": "de", "why": "gone"}] and '"words_requested"' in r.stdout,
       "Add Meaning: two words written by the engine, a candidate moved into the list, a word not in the text kept with its reason: %r %r" % (sorted(q), wq.get("requested")))
    json.dump({"edits": [], "words": {"dropped": ["a0-0:0|Fehlwort"]}}, open(wf, "w"))
    run(pq, "--hedef", os.path.join(T, "rq2"), "--edits", wf, "--events", *MOCK, env=cbase)
    wq2 = words(html_in(os.path.join(T, "rq2"))) or {}
    ok("requested" not in wq2 and {x["w"] for x in flat(wq2) if x.get("q")} == set(q), "a request taken off goes; the requested words stay marked: %r" % wq2.get("requested"))
    # a larger range on a rebuild takes the next ranked candidates, without asking the engine
    r = run(p1, "--hedef", os.path.join(T, "r2"), "--word-meanings", "--word-range", "200-250", "--events", *MOCK, env=cbase)
    p2 = html_in(os.path.join(T, "r2"))
    w2 = [x["w"] for x in flat(words(p2))]
    ok(w2 == ["Bundesregierung", "beschloss", "weitreichende", "Energieverschwendung", "Klimaschutzprogramme", "Steuerzahler"] and report(r).get("sentences") == 0,
       "range 200-250 on a rebuild: the next three from the ranked list, no request: %r %r" % (w2, report(r)))
    # a smaller range removes the least worth teaching, without asking the engine
    r = run(p2, "--hedef", os.path.join(T, "r3"), "--word-meanings", "--word-range", "40-40", "--events", *MOCK, env=cbase)
    ok([x["w"] for x in flat(words(html_in(os.path.join(T, "r3"))))] == ["Bundesregierung"] and report(r).get("sentences") == 0,
       "range 40-40 (one word): the most worth teaching stays, no request: %r" % report(r))
    # below the minimum: asked once more (the mock engine then takes shorter words)
    msrc = os.path.join(T, "m.txt")
    open(msrc, "w").write("Heute lernen wir Sprache. Morgen kommt der Lehrer.\n")
    r = run(msrc, "--hedef", os.path.join(T, "m"), "--word-meanings", "--word-range", "400-500", "--events", *MOCK)
    ok(len(flat(words(html_in(os.path.join(T, "m"))))) == 4 and report(r).get("sentences") == 4,
       "minimum 400 per 1000 words (3 of 8 words): a second request gave them: %r" % report(r))
    # a technical text: terms explained in the text's own language with an equivalent, one per sentence; and rare words
    tsrc = os.path.join(T, "q.txt")
    open(tsrc, "w").write("Quantenverschraenkung verbindet Teilchen miteinander. Die Wellenfunktion beschreibt Zustaende.\n")
    run(tsrc, "--hedef", os.path.join(T, "q"), "--word-meanings", "--word-range", "0-1000", "--term-range", "0-1000", *MOCK)
    tq = flat(words(html_in(os.path.join(T, "q"))))
    terms = [x for x in tq if x.get("k") == "term"]
    ok([x["w"] for x in terms] == ["Quantenverschraenkung", "Wellenfunktion"] and all(x["m"].startswith("(Erklärung) ") and x.get("t") and not x["t"].startswith("[") for x in terms)
       and [x["w"] for x in tq if not x.get("k")] == ["verbindet", "Teilchen", "miteinander", "beschreibt", "Zustaende"], "technical: terms with an equivalent, and words: %r" % tq)
    qh = open(html_in(os.path.join(T, "q")), encoding="utf-8").read()
    ok(qh.index('id="toc-wl-term"') < qh.index('id="toc-wl-word"') and qh.count('id="wm-lists"') == 1,
       "the lists Terms and Words at the end, Terms first in the contents")
    # a term's explanation in the explanation language too (ÖNERİ-482; here tr, the first translation language): "d"; the page records it
    wq = words(html_in(os.path.join(T, "q"))) or {}
    ok(wq.get("term_expl_langs") == ["tr"] and all(x.get("d") for x in terms), "technical: each term explained in Turkish too: %r" % terms[:1])
    # a page made before (terms without "d"): made again with word meanings, its terms' paragraphs are asked again
    qp = html_in(os.path.join(T, "q")); qs = open(qp, encoding="utf-8").read()
    bi = json.loads(re.search(r'id="buildinfo">(.*?)</script>', qs, re.S).group(1))
    bi["words"].pop("term_expl_langs", None)
    for v in list(bi["words"]["items"].values()) + list((bi["words"].get("more") or {}).values()):
        for e in v:
            e.pop("d", None)
    old_p = os.path.join(T, "qold.html")
    open(old_p, "w", encoding="utf-8").write(qs.replace(re.search(r'id="buildinfo">(.*?)</script>', qs, re.S).group(1), json.dumps(bi, ensure_ascii=False)))
    r = run(old_p, "--hedef", os.path.join(T, "qre"), "--word-meanings", "--word-range", "0-1000", "--term-range", "0-1000", "--events", *MOCK)
    tre = [x for x in flat(words(html_in(os.path.join(T, "qre")))) if x.get("k") == "term"]
    ok(report(r).get("sentences", 0) > 0 and tre and all(x.get("d") for x in tre),
       "a page made before: its terms asked again and explained in Turkish: %r %r" % (report(r), tre[:1]))
    # terms without the equivalent: the answer does not follow the instructions, the next engine is asked (here none: a warning)
    r = run(tsrc, "--hedef", os.path.join(T, "qn"), "--word-meanings", "--events", *MOCK, env=dict(base, OKUMA_MOCK_WORDS="noterm"))
    ok(report(r).get("engines", {}).get("mock", {}).get("rejected", 0) >= 1 and "words_failed" in r.stdout, "terms without an equivalent: rejected: %r" % report(r))
    sys.path.insert(0, K)
    import reader_words as wm
    st = {"terms": 0, "no_equivalent": 0, "long": 0}
    g = wm.check_terms({"1": [{"w": "A", "m": " ".join("w%d" % i for i in range(25)), "k": "term", "t": "a"},
                              {"w": "B", "m": "kurz", "k": "term"}, {"w": "C", "m": "kurz", "k": "term", "t": "c"}]}, "de", "tr", st)
    ok([x["w"] for x in g["1"]] == ["A", "C"] and g["1"][0]["m"].endswith(" …") and len(g["1"][0]["m"].split()) == 21 and st == {"terms": 3, "no_equivalent": 1, "long": 1},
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
    ok(it2.get("a0-0:0") == it["a0-0:0"] and [x["w"] for x in it2.get("a0-0:1", [])] == ["arbeiten"],
       "the edited paragraph gets new words, the other keeps its own: %r" % it2)
    # the word level: chosen independently of the translation level, a higher level gives rarer words; the page records it
    hsrc = os.path.join(T, "h.txt")
    open(hsrc, "w").write("Die Bundesregierung beschloss gestern weitreichende Massnahmen gegen Energieverschwendung.\n")
    got = {}
    for lv in ("A2", "C2"):
        run(hsrc, "--hedef", os.path.join(T, lv), "--word-meanings", "--word-level", lv, "--word-range", "0-1000", *MOCK)
        wl = words(html_in(os.path.join(T, lv))) or {}
        got[lv] = (wl.get("level"), [x["w"] for x in flat(wl)])
    ok(got["A2"] == ("A2", ["Bundesregierung", "beschloss", "gestern"]) and got["C2"] == ("C2", ["Bundesregierung", "weitreichende", "Energieverschwendung"]), "word level A2 and C2: %r" % got)
    # the level lists (the module's filter, after the engine): a word a list puts below the word level is dropped, the next candidate
    # takes its place; a term stays even when a list has it
    lvd = os.path.join(T, "levels")
    os.makedirs(os.path.join(lvd, "de"))
    open(os.path.join(lvd, "de", "test.tsv"), "w").write("gestern\tA1\t\nbeschließen\tB2\t\n")
    r = run(hsrc, "--hedef", os.path.join(T, "lvA2"), "--word-meanings", "--word-level", "A2", "--word-range", "0-1000", "--events", *MOCK,
            env=dict(base, WORD_LEVELS_DIR=lvd, OKUMA_CANDIDATES="1000"))
    wf = words(html_in(os.path.join(T, "lvA2"))) or {}
    fev = next((json.loads(l) for l in r.stdout.splitlines() if l.startswith("{") and '"words_filter"' in l), {})
    ok([x["w"] for x in flat(wf)] == ["Bundesregierung", "beschloss"] and [d["w"] for d in fev.get("langs", {}).get("de", {}).get("dropped", [])] == ["gestern"],
       "the level filter: gestern (A1) dropped at A2, beschloss (B2) stays; the event names it: %r %r" % (flat(wf), fev))
    # Text type: the user's choice overrides the engine (a technical text read as general, a general one as technical)
    run(tsrc, "--hedef", os.path.join(T, "qg"), "--word-meanings", "--text-type", "general", "--word-range", "0-1000", *MOCK)
    wg = words(html_in(os.path.join(T, "qg"))) or {}
    run(hsrc, "--hedef", os.path.join(T, "ht"), "--word-meanings", "--text-type", "technical", "--word-range", "0-1000", *MOCK)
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
    run(psrc, "--hedef", os.path.join(T, "parts"), "--word-meanings", "--word-range", "0-180", *MOCK)
    wp = words(html_in(os.path.join(T, "parts"))) or {}
    ph = open(html_in(os.path.join(T, "parts")), encoding="utf-8").read()
    ok(len(flat(wp)) == 2, "the range counts over the whole file (180 per 1000 of 11 words: 2), not per part: %r" % wp)
    ok(ph.count('id="wm-lists"') == 1 and ph.count('id="toc-wl-word"') == 1
       and ph.index('id="wm-lists"') > ph.index('id="a0-1"'), "one place for the lists, after the file's last text, in the contents")
    # Show the original's structure: the translation is asked for it (the mock engine tags it ":S"), the page records it, a rebuild
    # keeps it, and the word meanings are asked the same way
    run(src, "--hedef", os.path.join(T, "st"), "--structure", "--word-meanings", *MOCK)
    sh = open(html_in(os.path.join(T, "st")), encoding="utf-8").read()
    bi = json.loads(re.search(r'id="buildinfo">(.*?)</script>', sh, re.S).group(1))
    run(html_in(os.path.join(T, "st")), "--hedef", os.path.join(T, "st2"), *MOCK)
    bi2 = json.loads(re.search(r'id="buildinfo">(.*?)</script>', open(html_in(os.path.join(T, "st2")), encoding="utf-8").read(), re.S).group(1))
    os.environ["OKUMA_STRUCTURE"] = "1"
    import translate_engines as TE
    ok("[tr:S]" in sh and bi.get("structure") is True and bi2.get("structure") is True and "how the German word is built" in wm.prompt("de", "tr", [], "B1")
       and "Ich erinnere mich" in TE.instructions("de", "tr"), "structure: translation, page, rebuild, meanings")
    del os.environ["OKUMA_STRUCTURE"]
    # candidates per 1000 words: the range's maximum by default (no extra cost), the reader's larger number (no upper limit), a larger range
    # maximum above that; the worker passes them on
    d0 = wm.norm_ranges(None)
    ok(wm.cands_of(d0, None) == {"word": 30, "term": 15} and wm.cands_of(d0, {"words": 10, "terms": 60}) == {"word": 30, "term": 60}
       and wm.cands_of(d0, {"words": 500}) == {"word": 500, "term": 15} and wm.cands_of(wm.norm_ranges({"words": (100, 200)}), {"words": 50})["word"] == 200,
       "candidates: never below the range maximum, no upper limit")
    r = run(src, "--hedef", os.path.join(T, "cand"), "--word-meanings", "--word-candidates", "60", "--events", *MOCK)
    ok(report(r).get("asked_candidates") == {"word": 60, "term": 15}, "--word-candidates reaches the engine request: %r" % report(r).get("asked_candidates"))
    # a web page's glossary in a list ("- ### Lettland Lettland ist …", nachrichtenleicht.de): no raw heading marks on the page
    gsrc = os.path.join(T, "g.md")
    open(gsrc, "w").write("#### Wörter-Buch\n\n- ### Lettland Lettland ist ein Land in Nord-Europa. Es liegt an der Ostsee.\n- ### Iran Der Iran ist ein Land in Asien.\n")
    run(gsrc, "--hedef", os.path.join(T, "g"), *MOCK)
    gh = open(html_in(os.path.join(T, "g")), encoding="utf-8").read()
    ok("###" not in re.sub(r"<script.*?</script>", "", gh, flags=re.S) and "<li" in gh, "no raw ### in list items")
    # Terms (term equivalents, glossary.tsv): shown only when asked; a page made with them and rebuilt without shows none
    vsrc = os.path.join(T, "v.txt")
    open(vsrc, "w").write("Der Text ist verständlich und die Anwendung ist einfach.\n")
    run(vsrc, "--hedef", os.path.join(T, "v1"), "--langs", "en,tr", "--engine", "mock", "--fallback", "none", "--terms")
    v1 = html_in(os.path.join(T, "v1"))
    run(v1, "--hedef", os.path.join(T, "v2"), "--langs", "en,tr", "--engine", "mock", "--fallback", "none")
    ok('class="gl"' in open(v1, encoding="utf-8").read() and 'class="gl"' not in open(html_in(os.path.join(T, "v2")), encoding="utf-8").read(),
       "term equivalents only with Terms on, gone on a rebuild with Terms off")
    pr = wm.prompt("de", "tr", [], "B2", aim=(7, 0))
    ok("CEFR level B2 or higher" in pr and "A1–B1" in pr and "Goethe-Institut" in pr and "Smartphone" in pr and "up to 7 in all" in pr and "\"r\"" in pr,
       "the prompt names the word level, its reference, the number wanted and the rank")
    tp = wm.technical_prompt("de", "x")
    ok("for children" in tp and "children's encyclopedia" in tp, "a children's or general-knowledge text is not technical")
    # the page's candidates and what they were chosen with: another word level asks every paragraph again with the new level
    r = run(p1, "--hedef", os.path.join(T, "lvl"), "--word-meanings", "--word-level", "C2", "--word-range", "100-125", "--events", *MOCK, env=cbase)
    wlv = words(html_in(os.path.join(T, "lvl"))) or {}
    ok(wlv.get("level") == "C2" and report(r).get("sentences", 0) > 0 and all(len(x["w"]) >= 11 for x in flat(wlv)),
       "another word level on a rebuild: asked again, words of the new level: %r %r" % (wlv.get("level"), [x["w"] for x in flat(wlv)]))
    # more candidates than the page asked for: every paragraph asked again; the same number: no request
    run(rsrc, "--hedef", os.path.join(T, "c1"), "--word-meanings", "--word-range", "100-125", *MOCK)
    pc = html_in(os.path.join(T, "c1"))
    r = run(pc, "--hedef", os.path.join(T, "c2"), "--word-meanings", "--word-range", "100-125", "--events", *MOCK)
    r2 = run(pc, "--hedef", os.path.join(T, "c3"), "--word-meanings", "--word-range", "100-125", "--word-candidates", "300", "--events", *MOCK)
    ok((words(pc) or {}).get("cands") == {"word": 125, "term": 15} and report(r).get("sentences") == 0 and report(r2).get("sentences", 0) > 0,
       "candidates raised on a rebuild ask again, the same do not: %r %r" % (report(r).get("sentences"), report(r2).get("sentences")))
    # Text type changed on a rebuild: General -> Technical gets terms; back to Auto the engine decides again
    pg = html_in(os.path.join(T, "qg"))
    r = run(pg, "--hedef", os.path.join(T, "qg2"), "--word-meanings", "--text-type", "technical", "--word-range", "0-1000", "--term-range", "0-1000", "--events", *MOCK)
    wq2 = words(html_in(os.path.join(T, "qg2"))) or {}
    r2 = run(pg, "--hedef", os.path.join(T, "qg3"), "--word-meanings", "--word-range", "0-1000", "--term-range", "0-1000", "--events", *MOCK)
    wq3 = words(html_in(os.path.join(T, "qg3"))) or {}
    ok(wg.get("type") == "general" and wq2.get("type") == "technical" and any(x.get("k") == "term" for x in flat(wq2))
       and wq3.get("type") == "auto" and wq3.get("technical") is True and any(x.get("k") == "term" for x in flat(wq3)),
       "text type General -> Technical / Auto on a rebuild: terms: %r %r" % (flat(wq2)[:2], wq3.get("technical")))
    # Words and Technical terms 0–0: the page keeps its candidates (All Words), none marked
    run(rsrc, "--hedef", os.path.join(T, "z"), "--word-meanings", "--word-range", "0-0", "--term-range", "0-0", *MOCK, env=cbase)
    wz = words(html_in(os.path.join(T, "z"))) or {}
    ok(not flat(wz) and sum(len(v) for v in (wz.get("more") or {}).values()) > 0, "ranges 0–0: candidates kept: %r" % wz)
    # an older reading file without meanings gets them on a rebuild with Word meanings on
    run(src, "--hedef", os.path.join(T, "old"), *MOCK)
    po = html_in(os.path.join(T, "old"))
    r = run(po, "--hedef", os.path.join(T, "old2"), "--word-meanings", "--events", *MOCK)
    ok(words(po) is None and flat(words(html_in(os.path.join(T, "old2")))) and report(r).get("sentences", 0) > 0,
       "a reading file made without meanings gets them on a rebuild")
    # the engine's answer: entries with a wrong type dropped, whole words only, a "false" string is no answer, missing sentences go
    # to the next engine, an entry with a long example is incomplete and asked again
    got = wm.parse('{"s":[{"id":"1","w":[{"w":"a","m":"b","l":7},{"w":"c","m":"d","l":"c"}]}]}', {"1"})
    ok([x["w"] for x in got["1"]] == ["c"], "an entry whose dictionary form is not text is dropped: %r" % got)
    ok(not wm.stands_in("haus", "Wir gehen ins Krankenhaus.") and wm.stands_in("Haus", "Das Haus, das ich sah."), "whole words only")
    real_ask = wm._ask
    try:
        wm._ask = lambda name, p, host=None: '{"technical": "false"}'
        ok(wm.is_technical(["x"], "de", "Text", None) is None, "a string \"false\" is no answer")
        fd = os.path.join(T, "unit"); os.makedirs(fd)
        open(os.path.join(fd, "de.md"), "w").write("# Bericht\n\n## Teil\n\nDie Bundesregierung beschloss Massnahmen. Klimaschutzprogramme kosten Steuerzahler viel.\n")
        asked = []
        def fake(name, p, host=None):
            items = json.loads(p.rstrip().splitlines()[-1])["items"]
            asked.append((name, [x["id"] for x in items]))
            ws = [{"id": x["id"], "w": [{"w": w, "l": w.lower(), "m": "m " + w, "k": "word", "r": 5,
                                         "x": ("lang " * 15 if name == "a" else "Ein kurzer Satz mit %s." % w), "xt": "örnek"}
                                        for w in re.findall(r"\w{12,}", x["t"])]} for x in items]
            return json.dumps({"s": ws[:1] if name == "a" else ws})
        wm._ask = fake
        mk, mo, rep = wm.meanings(fd, "de", "tr", ["a", "b"], None, text_type="general", ranges={"words": (0, 1000)})
        es = [e for v in mk.values() for e in v]
        ok(asked == [("a", ["0.0", "0.1"]), ("a", ["0.0", "0.1"]), ("b", ["0.0", "0.1"])]
           and [e["w"] for e in es][:2] == ["Bundesregierung", "Klimaschutzprogramme"] and all(e.get("x") for e in es),
           "missing sentences asked from the next engine; an entry with a 15-word example is incomplete: asked once more, then from "
           "the next engine: %r %r" % (asked, es))
    finally:
        wm._ask = real_ask
    tpr = wm.prompt("de", "tr", [], "B1", technical=True, aim=(3, 2))
    ok("in its field's technical sense is a term, never a word (in physics Kraft, Feld" in tpr and "The same word is never given as both" in tpr,
       "everyday words in a field's technical sense are terms, never words")
    # abbreviations (Settings > Words): in the same request, all kept outside the numbers, a rebuild keeps them, off removes them
    asrc = os.path.join(T, "ab.txt")
    open(asrc, "w").write("Auf der IEDM zeigte die Firma einen Speicherbaustein. Die EU fördert die Forschung am CERN.\n")
    r = run(asrc, "--hedef", os.path.join(T, "ab"), "--word-meanings", "--abbreviations", "--word-range", "0-1000", "--events", *MOCK)
    wa = words(html_in(os.path.join(T, "ab"))) or {}
    ab = [x for x in flat(wa) if x.get("k") == "abbr"]
    ok([x["w"] for x in ab] == ["IEDM", "CERN"] and all(x["m"].startswith("(Langform) ") and x.get("t") and not x["t"].startswith("[") for x in ab)
       and "abbr" in (wa.get("kinds") or []) and report(r).get("abbreviations") == 2 and "Also abbreviations" in wm.prompt("de", "tr", [], abbr=True)
       and "(EU, USA" in wm.prompt("de", "tr", [], abbr=True), "abbreviations: unknown ones with full form and translation, EU skipped: %r" % ab)
    ok(all(x.get("al") == "en" and x.get("e") == " ".join(c + "xx" for c in x["w"]) for x in ab),
       "an abbreviation from another language keeps its own full form and language: %r" % ab)
    ok(wm.abbr_ok("DRAM", "Dynamic Random-Access Memory") and wm.abbr_ok("Kfz", "Kraftfahrzeug", compound=True) and wm.abbr_ok("z. B.", "zum Beispiel")
       and wm.abbr_ok("FeNAND", "Ferroelectric NAND") and wm.abbr_ok("ZDF", "Zweites Deutsches Fernsehen")
       and not wm.abbr_ok("DRAM", "Dynamischer Speicher mit wahlfreiem Zugriff") and not wm.abbr_ok("DRAM", "Wrong Thing"),
       "strict: each letter starts a word or hyphenated part of the full form (a one-word compound in German: its parts)")
    ok(wm.abbr_ok("BRD", "Bundesrepublik Deutschland", compound=True) and wm.abbr_ok("LKW", "Lastkraftwagen", compound=True)
       and not wm.abbr_ok("BRD", "Bundesrepublik Deutschland") and not wm.abbr_ok("DRAM", "Dynamischer Speicher mit wahlfreiem Zugriff"),
       "an abbreviation in the text's own language may take letters from compound parts (BRD); one from another language may not")
    gb = {"1": [{"w": "BRD", "k": "abbr", "al": "de", "m": "Bundesrepublik Deutschland"}, {"w": "DRAM", "k": "abbr", "al": "en", "e": "Dynamischer Speicher mit wahlfreiem Zugriff", "m": "x"}]}
    ok(wm.check_abbr(gb, {}, "de") == {"1"} and [x["w"] for x in gb["1"]] == ["BRD"], "check_abbr: BRD kept in a German text, DRAM with a German full form dropped: %r" % gb)
    r = run(asrc, "--hedef", os.path.join(T, "abx"), "--word-meanings", "--abbreviations", "--word-range", "0-1000", "--events", *MOCK,
            env=dict(base, OKUMA_MOCK_WORDS="badabbr"))
    abx = [x for x in flat(words(html_in(os.path.join(T, "abx")))) if x.get("k") == "abbr"]
    ok(report(r).get("engines", {}).get("mock", {}).get("abbr_mismatch", 0) >= 1 and [x["w"] for x in abx] == ["IEDM", "CERN"]
       and all(x["e"] != "Wrong Thing" for x in abx), "a full form that does not give the abbreviation: asked again: %r" % abx)
    run(html_in(os.path.join(T, "ab")), "--hedef", os.path.join(T, "ab2"), *MOCK)
    run(html_in(os.path.join(T, "ab")), "--hedef", os.path.join(T, "ab3"), "--word-meanings", "--no-abbreviations", *MOCK)
    ok([x["w"] for x in flat(words(html_in(os.path.join(T, "ab2")))) if x.get("k") == "abbr"] == ["IEDM", "CERN"]
       and not [x for x in flat(words(html_in(os.path.join(T, "ab3")))) if x.get("k") == "abbr"], "a rebuild keeps the abbreviations; switched off they go")
    # a changed paragraph whose old words still stand in it, and a paragraph added with Edit Text, are asked again (paragraph hashes)
    ef2 = os.path.join(T, "e2.json")
    json.dump([{"k": "a0-0:1", "old": ["Wir spielen gemeinsam im Garten hinter dem Krankenhaus."],
                "new": [{"t": "Wir spielen gemeinsam im Garten hinter dem Krankenhaus und lesen Zeitungsberichte.", "from": [0], "changed": True}]}], open(ef2, "w"))
    r = run(p, "--hedef", os.path.join(T, "e2"), "--edits", ef2, "--word-meanings", "--events", *MOCK)
    w2_ = words(html_in(os.path.join(T, "e2"))) or {}
    ok(w2_.get("h") and report(r).get("sentences", 0) >= 1 and any(x["w"] == "Zeitungsberichte" for x in w2_.get("items", {}).get("a0-0:1", [])),
       "a changed paragraph that still holds its old words is asked again: %r" % w2_.get("items", {}).get("a0-0:1"))
    # all numbers 0 and no abbreviations: the engine is not asked; malformed or infinite answers; an example from another paragraph
    r = run(src, "--hedef", os.path.join(T, "zero"), "--word-meanings", "--word-range", "0-0", "--term-range", "0-0", "--events", *MOCK)
    ok(report(r).get("sentences") == 0, "numbers all 0: no request: %r" % report(r).get("sentences"))
    ok(wm.parse('{"s":[{"id":"1","w":[{"w":"a","m":7}]},{"id":"2","w":[]}]}', {"1", "2"}) == {"2": []}, "an id whose entries were all malformed is not answered")
    ok("university graduate from another field" in tpr and "(Funktion, System" in tpr, "basic terms every educated reader knows are not listed")
    os.environ["OKUMA_STRUCTURE"] = "1"
    ok(TE.prune_twins("daha hızlı çalışması (çalışması) bekleniyor ve uygun olması (uygun olması); ölçüm değerlerini (verilerini) sunmuşlar, "
                      "çıkıyor (çıkmaktadır), Polarisation (polarizasyon) aracılığıyla", "Polarisation")
       == "daha hızlı çalışması bekleniyor ve uygun olması; ölçüm değerlerini (verilerini) sunmuşlar, çıkıyor, Polarisation (polarizasyon) aracılığıyla",
       "structure mode: a (natural) twin is removed, other words and a gloss of a source word stay")
    tsd = os.path.join(T, "tw.txt")
    open(tsd, "w").write("Ich erinnere mich gern.\n")
    r = run(tsd, "--hedef", os.path.join(T, "tw"), "--structure", *MOCK)
    del os.environ["OKUMA_STRUCTURE"]
    p0 = html_in(os.path.join(T, "tw"))
    r2 = run(p0, "--hedef", os.path.join(T, "tw2"), "--no-structure", "--events", *MOCK)
    b2 = json.loads(re.search(r'id="buildinfo">(.*?)</script>', open(html_in(os.path.join(T, "tw2")), encoding="utf-8").read(), re.S).group(1))
    ok('"stage": "translate"' in r2.stdout and not b2.get("structure") and "[tr:S]" not in open(html_in(os.path.join(T, "tw2")), encoding="utf-8").read(),
       "a rebuild with structure switched off translates the kept languages again: %r" % r2.stdout[-300:])
    r3 = run(html_in(os.path.join(T, "tw2")), "--hedef", os.path.join(T, "tw3"), "--structure", "--events", *MOCK)
    ok("[tr:S]" in open(html_in(os.path.join(T, "tw3")), encoding="utf-8").read(), "a rebuild with structure switched on translates again in structure mode")
    # the kinds switched off (--word-kinds): words off leaves only the terms of a technical text; none switched on: no lists
    run(tsrc, "--hedef", os.path.join(T, "kt"), "--word-meanings", "--word-kinds", "term", "--word-range", "0-1000", "--term-range", "0-1000", *MOCK)
    wk = words(html_in(os.path.join(T, "kt"))) or {}
    ok(wk.get("kinds") == ["term"] and flat(wk) and all(x.get("k") == "term" for x in flat(wk)), "only terms: %r" % flat(wk))
    r = run(tsrc, "--hedef", os.path.join(T, "k0"), "--word-meanings", "--word-kinds", "", "--events", *MOCK)
    ok(words(html_in(os.path.join(T, "k0"))) is None and report(r).get("sentences") == 0, "no kind: nothing asked, no lists")
    # Show meanings for texts in (--word-text-langs): the translation's words too, under "<paragraph key>@<lang>"; Explanation language a list
    r = run(src, "--hedef", os.path.join(T, "tl"), "--word-meanings", "--word-text-langs", "de,en", "--word-lang", "tr", "--word-range", "0-1000", "--events", *MOCK)
    wt2 = words(html_in(os.path.join(T, "tl"))) or {}
    ok(wt2.get("text_langs") == ["de", "en"] and wt2.get("langs") == ["tr"] and any(k.endswith("@en") for k in wt2.get("items", {}))
       and any("@" not in k for k in wt2.get("items", {})), "a second text language marked: %r" % list(wt2.get("items", {})))
    # Explanation language with two languages (tr,en): the second one's fields in "o"; one language stays as it was (no "o");
    # a rebuild that adds a language asks every paragraph again (rebuild_plan)
    run(src, "--hedef", os.path.join(T, "l1"), "--word-meanings", "--word-lang", "tr", "--word-range", "0-1000", *MOCK)
    w1_ = words(html_in(os.path.join(T, "l1"))) or {}
    r = run(html_in(os.path.join(T, "l1")), "--hedef", os.path.join(T, "l2"), "--word-meanings", "--word-lang", "tr,en", "--word-range", "0-1000", "--events", *MOCK)
    w2l = words(html_in(os.path.join(T, "l2"))) or {}
    ok(w1_.get("langs") == ["tr"] and not any("o" in x for x in flat(w1_)) and w2l.get("langs") == ["tr", "en"]
       and flat(w2l) and all((x.get("o") or {}).get("en") for x in flat(w2l)) and report(r).get("sentences", 0) > 0,
       "two explanation languages; adding one asks again: %r" % flat(w2l)[:1])
    # the module's checks: a page written by hand goes through the same validate(); a violation is named
    import word_meanings as WMOD
    segs = [{"key": "s1", "text": "Die BRD liegt in Europa.", "lang": "de"}]
    good = {"langs": ["tr"], "items": {"s1": [{"w": "BRD", "k": "abbr", "m": "Bundesrepublik Deutschland", "t": "Almanya Federal Cumhuriyeti"}]}}
    # each violation named on its own (a count alone broke when kelime-verisi 1.1.1 added the "t" rule for abbreviations)
    bad = {"langs": ["tr"], "items": {"s1": [{"w": "DRAM", "k": "abbr", "al": "en", "e": "Dynamischer Speicher", "t": "Dinamik Bellek", "m": "x"}]}}
    notr = {"langs": ["tr"], "items": {"s1": [dict(good["items"]["s1"][0], t="")]}}
    pb, pt = [p_["problem"] for p_ in WMOD.validate(bad, segs)], [p_["problem"] for p_ in WMOD.validate(notr, segs)]
    ok(WMOD.validate(good, segs) == [] and len(pb) == 2 and any("as a whole word" in x for x in pb)
       and any("the full form does not give" in x for x in pb), "validate: not in the segment, a full form that does not give it: %r" % pb)
    ok(pt == ['an abbreviation needs "t", its full form in tr'], "validate: an abbreviation without its full form in the explanation language: %r" % pt)
    # Bilingual Reader checks with its own sentence splitter, as fill does with the module's: an example that is a sentence of the text fails
    cp = {"langs": ["tr"], "items": {"s1": [{"w": "BRD", "m": "Almanya", "x": "Die BRD liegt in Europa."}]}}
    ok(any("sentence of the text" in p_["problem"] for p_ in wm.validate(cp, segs, wm.sentences)), "an example that is the text's sentence")
finally:
    shutil.rmtree(T, ignore_errors=True)
print("%d checks" % n)
