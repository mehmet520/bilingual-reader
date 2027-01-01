"""word_answers_test.py - what the engine is asked for and what of its answer is taken: explanation languages and text languages, the original's structure,
abbreviations with their full form, malformed entries, missing sentences, the module's own checks; a glossary's headings, term equivalents. Mock engine.
Usage: python3 word_answers_test.py <repo>  -> the number of checks"""
import json, os, re

from word_test import EVERYDAY, MOCK, T, TE, base, buildinfo, done, flat, html_in, ok, report, run, text, wm, words

# Meanings In: another language than the first translation language; a rebuild asking for a third one gets all lists new
run(EVERYDAY, "--hedef", os.path.join(T, "en"), "--word-meanings", "--word-lang", "en", *MOCK)
pe = html_in(os.path.join(T, "en"))
ok((words(pe) or {}).get("lang") == "en", "meanings in English while Turkish is the first translation language")
r2 = run(pe, "--hedef", os.path.join(T, "en2"), "--word-meanings", "--word-lang", "de", "--events", *MOCK)
ok((words(html_in(os.path.join(T, "en2"))) or {}).get("lang") == "de" and report(r2).get("sentences", 0) > 0, "a rebuild in another meanings language asks again")
# Show the original's structure: the translation is asked for it (the mock engine tags it ":S"), the page records it, a rebuild
# keeps it, and the word meanings are asked the same way
run(EVERYDAY, "--hedef", os.path.join(T, "st"), "--structure", "--word-meanings", *MOCK)
sh = open(html_in(os.path.join(T, "st")), encoding="utf-8").read()
bi = json.loads(re.search(r'id="buildinfo">(.*?)</script>', sh, re.S).group(1))
run(html_in(os.path.join(T, "st")), "--hedef", os.path.join(T, "st2"), *MOCK)
bi2 = json.loads(re.search(r'id="buildinfo">(.*?)</script>', open(html_in(os.path.join(T, "st2")), encoding="utf-8").read(), re.S).group(1))
os.environ["OKUMA_STRUCTURE"] = "1"
ok("[tr:S]" in sh and bi.get("structure") is True and bi2.get("structure") is True and "how the German word is built" in wm.prompt("de", "tr", [], "B1")
   and "Ich erinnere mich" in TE.instructions("de", "tr"), "structure: translation, page, rebuild, meanings")
del os.environ["OKUMA_STRUCTURE"]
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
# Show meanings for texts in (--word-text-langs): the translation's words too, under "<paragraph key>@<lang>"; Explanation language a list
r = run(EVERYDAY, "--hedef", os.path.join(T, "tl"), "--word-meanings", "--word-text-langs", "de,en", "--word-lang", "tr", "--word-range", "0-1000", "--events", *MOCK)
wt2 = words(html_in(os.path.join(T, "tl"))) or {}
ok(wt2.get("text_langs") == ["de", "en"] and wt2.get("langs") == ["tr"] and any(k.endswith("@en") for k in wt2.get("items", {}))
   and any("@" not in k for k in wt2.get("items", {})), "a second text language marked: %r" % list(wt2.get("items", {})))
# Explanation language with two languages (tr,en): the second one's fields in "o"; one language stays as it was (no "o");
# a rebuild that adds a language asks every paragraph again (rebuild_plan)
run(EVERYDAY, "--hedef", os.path.join(T, "l1"), "--word-meanings", "--word-lang", "tr", "--word-range", "0-1000", *MOCK)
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
done()
