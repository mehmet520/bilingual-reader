"""word_ranges_test.py - how many words of a text get a meaning: a range per 1000 words, the most worth teaching first, over the whole file; below the minimum
asked once more; a page made again takes the next ones or drops the least; the reader's order, removals, moves and requests (Edit Text, Add Meaning); the
candidates. Mock engine. Usage: python3 word_ranges_test.py <repo>  -> the number of checks"""
import json, os

from word_test import EVERYDAY, LONG, MOCK, T, done, flat, html_in, many, ok, report, run, text, wm, words

# the range per 1000 words: the most worth teaching (r 9: 12 letters or more in the mock engine) marked up to the maximum, in
# document order; the other ranked candidates kept as "more" (OKUMA_CANDIDATES: as many as the tiny text has)
run(LONG, "--hedef", os.path.join(T, "r1"), "--word-meanings", "--word-range", "100-125", *MOCK, env=many)
p1 = html_in(os.path.join(T, "r1"))
w1 = words(p1)
ok([x["w"] for x in flat(w1)] == ["Bundesregierung", "weitreichende", "Energieverschwendung"] and sum(len(v) for v in w1["more"].values()) == 8,
   "range 100-125 per 1000 words (24 words: 2-3): the three most worth teaching marked, eight more: %r" % w1)
# the reader's changes to the word lists (page: removed entries and the order, sent with Edit Text's changes): the rebuild marks the
# first ones within the range from that order, without the engine; a removed lemma is never shown again
wf = os.path.join(T, "wed.json")
json.dump({"edits": [], "words": {"removed": ["a0-0:0|weitreichende"], "order": {"word": [
    "a0-0:0|Steuerzahler", "a0-0:0|Bundesregierung", "a0-0:0|deutlich", "a0-0:0|Energieverschwendung"]}}}, open(wf, "w"))
r = run(p1, "--hedef", os.path.join(T, "rw"), "--edits", wf, "--events", *MOCK, env=many)
ww = words(html_in(os.path.join(T, "rw"))) or {}
ok([x["w"] for x in flat(ww)] == ["Bundesregierung", "deutlich", "Steuerzahler"] and ww.get("removed") == ["weitreichende"]
   and not any(x["w"] == "weitreichende" for v in ww.get("more", {}).values() for x in v) and report(r).get("sentences") == 0,
   "the reader's order and removal: %r" % ww)
# entries moved between Words and Off-list words (count): exactly the first "count" of the edited order are marked, also beyond
# the range, the others stay candidates
json.dump({"edits": [], "words": {"removed": [], "count": {"word": 4}, "order": {"word": [
    "a0-0:0|Steuerzahler", "a0-0:0|Bundesregierung", "a0-0:0|deutlich", "a0-0:0|Energieverschwendung", "a0-0:0|weitreichende"]}}}, open(wf, "w"))
r = run(p1, "--hedef", os.path.join(T, "rc"), "--edits", wf, "--events", *MOCK, env=many)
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
r = run(p1, "--hedef", os.path.join(T, "rq"), "--edits", wf, "--events", *MOCK, env=many)
pq = html_in(os.path.join(T, "rq"))
wq = words(pq) or {}
q = {x["w"]: x for x in flat(wq) if x.get("q")}
ok(set(q) == {"gestern", "jedes", cand} and q["gestern"].get("x", "").startswith("Beispiel mit ") and not any(x["w"] == cand for v in wq.get("more", {}).values() for x in v)
   and wq.get("requested") == [{"k": "a0-0:0", "w": "Fehlwort", "lang": "de", "why": "gone"}] and '"words_requested"' in r.stdout,
   "Add Meaning: two words written by the engine, a candidate moved into the list, a word not in the text kept with its reason: %r %r" % (sorted(q), wq.get("requested")))
json.dump({"edits": [], "words": {"dropped": ["a0-0:0|Fehlwort"]}}, open(wf, "w"))
run(pq, "--hedef", os.path.join(T, "rq2"), "--edits", wf, "--events", *MOCK, env=many)
wq2 = words(html_in(os.path.join(T, "rq2"))) or {}
ok("requested" not in wq2 and {x["w"] for x in flat(wq2) if x.get("q")} == set(q), "a request taken off goes; the requested words stay marked: %r" % wq2.get("requested"))
# a larger range on a rebuild takes the next ranked candidates, without asking the engine
r = run(p1, "--hedef", os.path.join(T, "r2"), "--word-meanings", "--word-range", "200-250", "--events", *MOCK, env=many)
p2 = html_in(os.path.join(T, "r2"))
w2 = [x["w"] for x in flat(words(p2))]
ok(w2 == ["Bundesregierung", "beschloss", "weitreichende", "Energieverschwendung", "Klimaschutzprogramme", "Steuerzahler"] and report(r).get("sentences") == 0,
   "range 200-250 on a rebuild: the next three from the ranked list, no request: %r %r" % (w2, report(r)))
# a smaller range removes the least worth teaching, without asking the engine
r = run(p2, "--hedef", os.path.join(T, "r3"), "--word-meanings", "--word-range", "40-40", "--events", *MOCK, env=many)
ok([x["w"] for x in flat(words(html_in(os.path.join(T, "r3"))))] == ["Bundesregierung"] and report(r).get("sentences") == 0,
   "range 40-40 (one word): the most worth teaching stays, no request: %r" % report(r))
# below the minimum: asked once more (the mock engine then takes shorter words)
msrc = os.path.join(T, "m.txt")
open(msrc, "w").write("Heute lernen wir Sprache. Morgen kommt der Lehrer.\n")
r = run(msrc, "--hedef", os.path.join(T, "m"), "--word-meanings", "--word-range", "400-500", "--events", *MOCK)
ok(len(flat(words(html_in(os.path.join(T, "m"))))) == 4 and report(r).get("sentences") == 4,
   "minimum 400 per 1000 words (3 of 8 words): a second request gave them: %r" % report(r))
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
# candidates per 1000 words: the range's maximum by default (no extra cost), the reader's larger number (no upper limit), a larger range
# maximum above that; the worker passes them on
d0 = wm.norm_ranges(None)
ok(wm.cands_of(d0, None) == {"word": 30, "term": 15} and wm.cands_of(d0, {"words": 10, "terms": 60}) == {"word": 30, "term": 60}
   and wm.cands_of(d0, {"words": 500}) == {"word": 500, "term": 15} and wm.cands_of(wm.norm_ranges({"words": (100, 200)}), {"words": 50})["word"] == 200,
   "candidates: never below the range maximum, no upper limit")
r = run(EVERYDAY, "--hedef", os.path.join(T, "cand"), "--word-meanings", "--word-candidates", "60", "--events", *MOCK)
ok(report(r).get("asked_candidates") == {"word": 60, "term": 15}, "--word-candidates reaches the engine request: %r" % report(r).get("asked_candidates"))
# Words and Technical terms 0–0: the page keeps its candidates (All Words), none marked
run(LONG, "--hedef", os.path.join(T, "z"), "--word-meanings", "--word-range", "0-0", "--term-range", "0-0", *MOCK, env=many)
wz = words(html_in(os.path.join(T, "z"))) or {}
ok(not flat(wz) and sum(len(v) for v in (wz.get("more") or {}).values()) > 0, "ranges 0–0: candidates kept: %r" % wz)
done()
