"""word_terms_test.py - technical texts: terms with an equivalent and an explanation (an answer without them goes to the next engine), the text type chosen by the
user, the word level and the level lists, the kinds switched off. Mock engine. Usage: python3 word_terms_test.py <repo>  -> the number of checks"""
import json, os, re

from word_test import MOCK, SENTENCE, T, TECHNICAL, base, buildinfo, done, flat, html_in, ok, report, run, text, wm, words

# a technical text: terms explained in the text's own language with an equivalent, one per sentence; and rare words
run(TECHNICAL, "--hedef", os.path.join(T, "q"), "--word-meanings", "--word-range", "0-1000", "--term-range", "0-1000", *MOCK)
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
r = run(TECHNICAL, "--hedef", os.path.join(T, "qn"), "--word-meanings", "--events", *MOCK, env=dict(base, OKUMA_MOCK_WORDS="noterm"))
ok(report(r).get("engines", {}).get("mock", {}).get("rejected", 0) >= 1 and "words_failed" in r.stdout, "terms without an equivalent: rejected: %r" % report(r))
st = {"terms": 0, "no_equivalent": 0, "long": 0}
g = wm.check_terms({"1": [{"w": "A", "m": " ".join("w%d" % i for i in range(25)), "k": "term", "t": "a"},
                          {"w": "B", "m": "kurz", "k": "term"}, {"w": "C", "m": "kurz", "k": "term", "t": "c"}]}, "de", "tr", st)
ok([x["w"] for x in g["1"]] == ["A", "C"] and g["1"][0]["m"].endswith(" …") and len(g["1"][0]["m"].split()) == 21 and st == {"terms": 3, "no_equivalent": 1, "long": 1},
   "a single term without an equivalent dropped, a long explanation cut: %r %r" % (g, st))
# the word level: chosen independently of the translation level, a higher level gives rarer words; the page records it
got = {}
for lv in ("A2", "C2"):
    run(SENTENCE, "--hedef", os.path.join(T, lv), "--word-meanings", "--word-level", lv, "--word-range", "0-1000", *MOCK)
    wl = words(html_in(os.path.join(T, lv))) or {}
    got[lv] = (wl.get("level"), [x["w"] for x in flat(wl)])
ok(got["A2"] == ("A2", ["Bundesregierung", "beschloss", "gestern"]) and got["C2"] == ("C2", ["Bundesregierung", "weitreichende", "Energieverschwendung"]), "word level A2 and C2: %r" % got)
# the level lists (the module's filter, after the engine): a word a list puts below the word level is dropped, the next candidate
# takes its place; a term stays even when a list has it
lvd = os.path.join(T, "levels")
os.makedirs(os.path.join(lvd, "de"))
open(os.path.join(lvd, "de", "test.tsv"), "w").write("gestern\tA1\t\nbeschließen\tB2\t\n")
r = run(SENTENCE, "--hedef", os.path.join(T, "lvA2"), "--word-meanings", "--word-level", "A2", "--word-range", "0-1000", "--events", *MOCK,
        env=dict(base, WORD_LEVELS_DIR=lvd, OKUMA_CANDIDATES="1000"))
wf = words(html_in(os.path.join(T, "lvA2"))) or {}
fev = next((json.loads(l) for l in r.stdout.splitlines() if l.startswith("{") and '"words_filter"' in l), {})
ok([x["w"] for x in flat(wf)] == ["Bundesregierung", "beschloss"] and [d["w"] for d in fev.get("langs", {}).get("de", {}).get("dropped", [])] == ["gestern"],
   "the level filter: gestern (A1) dropped at A2, beschloss (B2) stays; the event names it: %r %r" % (flat(wf), fev))
# Text type: the user's choice overrides the engine (a technical text read as general, a general one as technical)
run(TECHNICAL, "--hedef", os.path.join(T, "qg"), "--word-meanings", "--text-type", "general", "--word-range", "0-1000", *MOCK)
wg = words(html_in(os.path.join(T, "qg"))) or {}
run(SENTENCE, "--hedef", os.path.join(T, "ht"), "--word-meanings", "--text-type", "technical", "--word-range", "0-1000", *MOCK)
wt = words(html_in(os.path.join(T, "ht"))) or {}
ok(wg.get("technical") is False and not any(x.get("k") for x in flat(wg)) and wt.get("technical") is True and any(x.get("k") == "term" for x in flat(wt)),
   "text type general / technical: %r %r" % (wg, wt))
# Text type changed on a rebuild: General -> Technical gets terms; back to Auto the engine decides again
pg = html_in(os.path.join(T, "qg"))
r = run(pg, "--hedef", os.path.join(T, "qg2"), "--word-meanings", "--text-type", "technical", "--word-range", "0-1000", "--term-range", "0-1000", "--events", *MOCK)
wq2 = words(html_in(os.path.join(T, "qg2"))) or {}
r2 = run(pg, "--hedef", os.path.join(T, "qg3"), "--word-meanings", "--word-range", "0-1000", "--term-range", "0-1000", "--events", *MOCK)
wq3 = words(html_in(os.path.join(T, "qg3"))) or {}
ok(wg.get("type") == "general" and wq2.get("type") == "technical" and any(x.get("k") == "term" for x in flat(wq2))
   and wq3.get("type") == "auto" and wq3.get("technical") is True and any(x.get("k") == "term" for x in flat(wq3)),
   "text type General -> Technical / Auto on a rebuild: terms: %r %r" % (flat(wq2)[:2], wq3.get("technical")))
# the kinds switched off (--word-kinds): words off leaves only the terms of a technical text; none switched on: no lists
run(TECHNICAL, "--hedef", os.path.join(T, "kt"), "--word-meanings", "--word-kinds", "term", "--word-range", "0-1000", "--term-range", "0-1000", *MOCK)
wk = words(html_in(os.path.join(T, "kt"))) or {}
ok(wk.get("kinds") == ["term"] and flat(wk) and all(x.get("k") == "term" for x in flat(wk)), "only terms: %r" % flat(wk))
r = run(TECHNICAL, "--hedef", os.path.join(T, "k0"), "--word-meanings", "--word-kinds", "", "--events", *MOCK)
ok(words(html_in(os.path.join(T, "k0"))) is None and report(r).get("sentences") == 0, "no kind: nothing asked, no lists")
done()
