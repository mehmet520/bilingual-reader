"""word_rebuild_test.py - the words of a page that is made again: kept; new for an edited paragraph; asked again after another word level or with more
candidates, not with the same; added to a page made without them; nothing asked when the numbers are 0. Mock engine.
Usage: python3 word_rebuild_test.py <repo>  -> the number of checks"""
import json, os

from word_test import EVERYDAY, LONG, MOCK, T, base, done, flat, html_in, many, ok, report, run, words

run(EVERYDAY, "--hedef", os.path.join(T, "w"), "--word-meanings", "--word-range", "250-300", *MOCK)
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
r = run(EVERYDAY, "--hedef", os.path.join(T, "bad"), "--word-meanings", "--events", *MOCK, env=dict(base, OKUMA_MOCK_WORDS="badjson"))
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
# the page with the long words, made again below
run(LONG, "--hedef", os.path.join(T, "r1"), "--word-meanings", "--word-range", "100-125", *MOCK, env=many)
p1 = html_in(os.path.join(T, "r1"))
# the page's candidates and what they were chosen with: another word level asks every paragraph again with the new level
r = run(p1, "--hedef", os.path.join(T, "lvl"), "--word-meanings", "--word-level", "C2", "--word-range", "100-125", "--events", *MOCK, env=many)
wlv = words(html_in(os.path.join(T, "lvl"))) or {}
ok(wlv.get("level") == "C2" and report(r).get("sentences", 0) > 0 and all(len(x["w"]) >= 11 for x in flat(wlv)),
   "another word level on a rebuild: asked again, words of the new level: %r %r" % (wlv.get("level"), [x["w"] for x in flat(wlv)]))
# more candidates than the page asked for: every paragraph asked again; the same number: no request
run(LONG, "--hedef", os.path.join(T, "c1"), "--word-meanings", "--word-range", "100-125", *MOCK)
pc = html_in(os.path.join(T, "c1"))
r = run(pc, "--hedef", os.path.join(T, "c2"), "--word-meanings", "--word-range", "100-125", "--events", *MOCK)
r2 = run(pc, "--hedef", os.path.join(T, "c3"), "--word-meanings", "--word-range", "100-125", "--word-candidates", "300", "--events", *MOCK)
ok((words(pc) or {}).get("cands") == {"word": 125, "term": 15} and report(r).get("sentences") == 0 and report(r2).get("sentences", 0) > 0,
   "candidates raised on a rebuild ask again, the same do not: %r %r" % (report(r).get("sentences"), report(r2).get("sentences")))
# an older reading file without meanings gets them on a rebuild with Word meanings on
run(EVERYDAY, "--hedef", os.path.join(T, "old"), *MOCK)
po = html_in(os.path.join(T, "old"))
r = run(po, "--hedef", os.path.join(T, "old2"), "--word-meanings", "--events", *MOCK)
ok(words(po) is None and flat(words(html_in(os.path.join(T, "old2")))) and report(r).get("sentences", 0) > 0,
   "a reading file made without meanings gets them on a rebuild")
# a changed paragraph whose old words still stand in it, and a paragraph added with Edit Text, are asked again (paragraph hashes)
ef2 = os.path.join(T, "e2.json")
json.dump([{"k": "a0-0:1", "old": ["Wir spielen gemeinsam im Garten hinter dem Krankenhaus."],
            "new": [{"t": "Wir spielen gemeinsam im Garten hinter dem Krankenhaus und lesen Zeitungsberichte.", "from": [0], "changed": True}]}], open(ef2, "w"))
r = run(p, "--hedef", os.path.join(T, "e2"), "--edits", ef2, "--word-meanings", "--events", *MOCK)
w2_ = words(html_in(os.path.join(T, "e2"))) or {}
ok(w2_.get("h") and report(r).get("sentences", 0) >= 1 and any(x["w"] == "Zeitungsberichte" for x in w2_.get("items", {}).get("a0-0:1", [])),
   "a changed paragraph that still holds its old words is asked again: %r" % w2_.get("items", {}).get("a0-0:1"))
# all numbers 0 and no abbreviations: the engine is not asked; malformed or infinite answers; an example from another paragraph
r = run(EVERYDAY, "--hedef", os.path.join(T, "zero"), "--word-meanings", "--word-range", "0-0", "--term-range", "0-0", "--events", *MOCK)
ok(report(r).get("sentences") == 0, "numbers all 0: no request: %r" % report(r).get("sentences"))
done()
