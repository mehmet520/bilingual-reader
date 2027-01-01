"""page_edits_test.py - the page's sentence edits written into the Markdown (page_edits.py): only the changed words change, in
every kind of block and with every kind of mark; an edit whose text is not there any more is not written somewhere else, it is found at the
one other place with its text, or reported. The same for a flagged paragraph translated again (retranslate.py) and a sentence the second engine
corrects (translation_check.py): it goes into its own paragraph, also when an earlier one reads the same. The mock engine translates. Usage: python3 page_edits_test.py <repo>"""
import json, os, shutil, sys, tempfile
K = sys.argv[1]
sys.path.insert(0, K)
os.environ.update(OKUMA_CACHE="off", READER_UI_LANG="en")
import app_paths
sys.path.insert(0, app_paths.READER)
import page_edits as E
n, failed = 0, []


def eq(got, want, what):
    global n
    n += 1
    if got != want:
        failed.append("%s\n   got:  %r\n   want: %r" % (what, got, want))


def run(edits, **mds):
    """(each language's text afterwards, the report or the error, the events); the first language is the source"""
    d, ev = tempfile.mkdtemp(prefix="page-edits-test-"), []
    try:
        for l, t in mds.items():
            open(os.path.join(d, l + ".md"), "w", encoding="utf-8").write(t)
        edits = E.load(json.dumps(edits))
        try:
            rep = E.apply(d, edits, list(mds)[0], list(mds)[1:], ["mock"], ev.append)
        except RuntimeError as e:
            rep = str(e)
        return [open(os.path.join(d, l + ".md"), encoding="utf-8").read() for l in mds], rep, ev, edits
    finally:
        shutil.rmtree(d)


def edit(k, old, *new):
    """new: (text, indexes of the old sentences it comes from[, changed])"""
    return {"k": k, "old": old, "new": [{"t": t, "from": list(f), "changed": bool(c)} for t, f, *c in new]}


def one(md, old, *new, k="a0-0:0"):
    """One edit in a text with a paragraph before and after it that must not change -> the block's new text"""
    a, z = "# S\n\n## T\n\n", "\n\nThe **end**.\n"
    (got,), rep, _, _ = run([edit(k, old, *new)], en=a + md + z)
    return got[len(a):len(got) - len(z)] if got.startswith(a) and got.endswith(z) else (got, rep)


HEAD = "# S\n\n## T\n\n"
CAT = ["The cat sits on the mat.", "It is red."]
MD = "The **cat** sits on [the mat](https://x.org/a_b_c). It is red."
# --- only what changed
eq(one(MD, CAT, (CAT[0], [0]), ("It is blue.", [1], 1)), MD.replace("red", "blue"), "another sentence's bold and link stay")
eq(one(MD, CAT, ("The dog sits on the mat.", [0], 1), (CAT[1], [1])), MD.replace("cat", "dog"), "a word changed inside bold stays bold")
eq(one(MD, CAT, ("The cat sits on a rug.", [0], 1), (CAT[1], [1])), MD.replace("the mat", "a rug"), "the words of a link")
eq(one(MD, CAT, ("The cat sat on the mat.", [0], 1), (CAT[1], [1])), MD.replace("sits", "sat"), "one word between two marks")
eq(one(MD, CAT, ("The sits on the mat.", [0], 1), (CAT[1], [1])), "The sits on [the mat](https://x.org/a_b_c). It is red.", "bold without text goes")
eq(one(MD, CAT, ("The cat sits on.", [0], 1), (CAT[1], [1])), "The **cat** sits on. It is red.", "a link without text goes")
eq(one(MD, CAT, ("The big cat sits on the mat.", [0], 1), (CAT[1], [1])), MD.replace("**cat", "big **cat"), "a word before bold")
eq(one(MD, CAT, ("The cat never sits on the mat.", [0], 1), (CAT[1], [1])), MD.replace("sits", "never sits"), "a word after bold")
eq(one("Zu sammen ist es. Ja.", ["Zu sammen ist es.", "Ja."], ("Zusammen ist es.", [0], 1), ("Ja.", [1])), "Zusammen ist es. Ja.", "only a space taken out")
# --- delete, merge, split, several at once
eq(one(MD, CAT, (CAT[1], [1])), "It is red.", "first sentence deleted")
eq(one(MD, CAT, (CAT[0], [0])), MD[:-11], "last sentence deleted")
three = "A **one** is. B *two* is. C `three` is."
T3 = ["A one is.", "B two is.", "C three is."]
eq(one(three, T3, (T3[0], [0]), (T3[2], [2])), "A **one** is. C `three` is.", "middle sentence deleted")
eq(one(three, T3, (T3[0] + " " + T3[1], [0, 1]), (T3[2], [2])), three, "a merge alone changes no word of the source")
eq(one(three, T3, ("A one is, and B two is.", [0, 1], 1), (T3[2], [2])), "A **one** is, and B *two* is. C `three` is.", "merged and changed")
eq(one(three, T3, (T3[0] + " " + T3[2], [0, 2])), "A **one** is. C `three` is.", "merged over a deleted one")
eq(one("**A long** one and [a link](u) too.", ["A long one and a link too."], ("A long one.", [0], 1), ("and a link too.", [0], 1)),
   "**A long** one. and [a link](u) too.", "split with an added period")
eq(one(three, T3, ("A 1 is.", [0], 1), (T3[1], [1]), ("C 3 is.", [2], 1)), "A **1** is. B *two* is. C `3` is.", "two sentences of one paragraph")
eq(one(three, T3, ("All new.", [], 1)), "All new.", "everything deleted, then a new text")
# --- marks
eq(one("Der Zustand {{en:state|tr:durum}} ist gut. Er {{en:he}} bleibt.", ["Der Zustand ist gut.", "Er bleibt."], ("Der Zustand ist schlecht.", [0], 1), ("Er bleibt.", [1])),
   "Der Zustand {{en:state|tr:durum}} ist schlecht. Er {{en:he}} bleibt.", "term marks stay")
eq(one("Der Zustand {{en:state}} ist gut.", ["Der Zustand ist gut."], ("Der Wert ist gut.", [0], 1)), "Der Wert ist gut.", "the term mark of a word that is gone goes")
eq(one("Der Zustand {{en:state}} ist gut.", ["Der Zustand ist gut."], ("Der Zustand hier ist gut.", [0], 1)), "Der Zustand {{en:state}} hier ist gut.", "a word behind a marked one")
eq(one("It is $U_1 = R \\cdot I_1$ here. So $a*b*c$ too.", ["It is $U_1 = R \\cdot I_1$ here.", "So $a*b*c$ too."], ("It was $U_1 = R \\cdot I_1$ here.", [0], 1), ("So $a*b*c$ too.", [1])),
   "It was $U_1 = R \\cdot I_1$ here. So $a*b*c$ too.", "a formula nobody touched")
eq(one("It is $U_1 = R \\cdot I_1$ here.", ["It is $U_1 = R \\cdot I_1$ here."], ("It is $U_2 = R \\cdot I_1$ here.", [0], 1)), "It is $U_2 = R \\cdot I_1$ here.", "one letter of a formula")
eq(one("HfO<sub>2</sub> is *very* hard. ① Yes. ② No.", ["HfO2 is very hard.", "Yes.", "No."], ("HfO2 is quite hard.", [0], 1), ("No.", [2])), "HfO<sub>2</sub> is *quite* hard. ② No.", "sub, italic and sentence numbers")
eq(one("HfO₂ is **hard** and x^(n+1) too. Yes.", ["HfO2 is hard and xn+1 too.", "Yes."], ("HfO2 is hard and xn+1 too.", [0]), ("No.", [1], 1)), "HfO₂ is **hard** and x^(n+1) too. No.", "small figures as pandoc writes them")
eq(one("HfO₂ is **hard**.", ["HfO2 is hard."], ("HfO2 is soft.", [0], 1)), "HfO₂ is **soft**.", "a small figure in the changed sentence")
eq(one("**[The mat](https://x.org)** is red.", ["The mat is red."], ("is red.", [0], 1)), "is red.", "nested marks without text go together")
eq(one("First line\\\nsecond **line** here.", ["First line second line here."], ("First line second line there.", [0], 1)), "First line\\\nsecond **line** there.", "a line break stays")
# --- kinds of block
LIST = "- **One** item. Two.\n- It is red.\n- [Three](u)."
eq(one(LIST, ["It is red."], ("It is blue.", [0], 1), k="a0-0:1"), LIST.replace("red", "blue"), "a list line")
eq(one(LIST, ["One item.", "Two."], ("One item.", [0]), ("2.", [1], 1)), LIST.replace("Two", "2"), "a list line with bold")
eq(one(LIST, ["It is red."], k="a0-0:1"), "- **One** item. Two.\n- [Three](u).", "a list line deleted")
NUM = "1. One.\n2. Two.\n3. **Three**."
eq(one(NUM, ["Two."], k="a0-0:1"), "1. One.\n2. **Three**.", "a numbered line deleted: the numbers go on")
got, rep, _, _ = run([edit("a0-0:0", ["One."]), edit("a0-0:2", ["Three."]), edit("a0-0:3", ["Four."], ("4.", [0], 1))], en=HEAD + "1. One.\n2. Two.\n3. Three.\n4. Four.\n")
eq(got, [HEAD + "1. Two.\n2. 4.\n"], "two numbered lines deleted and one changed in one go")
eq(one("### A *small* heading", ["A small heading"], ("A big heading", [0], 1)), "### A *big* heading", "a heading")
eq(one("> A **quote** is here. Yes.", ["A quote is here.", "Yes."], ("A quote is here.", [0]), ("No.", [1], 1)), "> A **quote** is here. No.", "a quote")
TAB = "| **Name** | Wert |\n| --- | --- |\n| a | [b](u) |"
told = "| Name | Wert | | --- | --- | | a | b |"
eq(one(TAB, [told], (told.replace("a | b", "c | b"), [0], 1)).replace("\n", " "), TAB.replace("| a", "| c").replace("\n", " "), "a table line")
eq(one("```\nx = 1  # a\ny  = 2\n```", ["x = 1 # a y = 2"], ("x = 1 # a y = 3", [0], 1)), "```\nx = 1  # a\ny  = 3\n```", "code keeps its lines and spaces, also from a page that sent it as one line")
CODE = "x = 1  # a\ny  = 2"
eq(one("```\n" + CODE + "\n```", [CODE], (CODE + "\nz_1 = 3", [0], 1)), "```\n" + CODE + "\nz_1 = 3\n```", "a new line of code")
eq(one("```\nif a_b:\n  c\n```", ["if ab:\n  c"], ("if ab:\n  d", [0], 1)), "```\nif a_b:\n  c\n```", "other code: nothing is written")
# --- the same text means the same words and signs (Codex 4)
for source, old, why in (("The rapist left.", "Therapist left.", "two words for one"), ("If x > y, stop.", "If x < y, stop.", "another sign"), ("It is not safe!", "It is not safe.", "another end"),
                         ("Die Strecke a_b ist lang.", "Die Strecke ab ist lang.", "a sign that can be a mark")):
    eq(one(source, [old], (old.replace("left", "stayed").replace("stop", "wait").replace("safe", "here").replace("lang", "kurz"), [0], 1)), source, why + ": another text, nothing is written")
AR = "هذا **كتاب** جديد. [القلم](u) أحمر. «نعم»، قال."
ARO = ["هذا كتاب جديد.", "القلم أحمر.", "«نعم»، قال."]
eq(one(AR, ARO, (ARO[0], [0]), ("القلم أزرق.", [1], 1), (ARO[2], [2])), AR.replace("أحمر", "أزرق"), "an Arabic line")
VOW = "إِنَّ **اللَّهَ** غَفُورٌ. رَحِيمٌ."
eq(one(VOW, ["إِنَّ اللَّهَ غَفُورٌ.", "رَحِيمٌ."], ("إِنَّ اللَّهَ غَفُورٌ.", [0]), ("رَحِيمٌ جِدًّا.", [1], 1)), VOW[:-1] + " جِدًّا.", "an Arabic line with vowel signs")
eq(one("[13:28] Verse **one** here.", ["Verse one here."], ("Verse one there.", [0], 1)), "[13:28] Verse **one** there.", "a verse mark stays")
# --- the file has changed since the edit was made
NEW = HEAD + "A new first paragraph.\n\n" + MD + "\n\nLast.\n"
blue = edit("a0-0:0", CAT, (CAT[0], [0]), ("It is blue.", [1], 1))
(got,), rep, ev, ed = run([blue], en=NEW)
eq(got, NEW.replace("red", "blue"), "a paragraph before it: the edit goes to its own text")
eq((rep.get("moved"), rep.get("skipped"), ed[0]["k"], ev), (1, 0, "a0-0:1", []), "the key it was applied at")
(got,), rep, ev, _ = run([blue], en=NEW.replace("mat", "sofa"))
eq(got, NEW.replace("mat", "sofa"), "the text changed: nothing is written")
eq(rep, "The text to correct was not found in the file, or it stands there more than once. Nothing was changed: “The cat sits on the mat. It is red.”", "and the error names the edit")
TWICE = HEAD + "New.\n\n" + MD + "\n\n" + MD + "\n"
(got,), rep, _, _ = run([blue], en=TWICE)
eq((got, isinstance(rep, str)), (TWICE, True), "its text in two other places: nothing is written")
(got,), rep, _, _ = run([dict(blue, k="a0-0:2")], en=TWICE)
eq(got, HEAD + "New.\n\n" + MD + "\n\n" + MD.replace("red", "blue") + "\n", "two equal paragraphs: the one at its key")
(got,), rep, ev, ed = run([blue, edit("a0-0:2", ["Gone long ago."], ("Here.", [0], 1)), edit("a0-0:1", ["Last."])], en=NEW)
eq((got, rep["paragraphs"], rep.get("skipped"), len(ed)), (NEW.replace("red", "blue").replace("\nLast.\n", ""), 2, 1, 2), "the others are applied, each at its text")
eq([(e["code"], e["detail"]) for e in ev], [("edits_not_applied", "Not corrected, because the text was not found in the file or stands there more than once: “Gone long ago.”")], "the one that was not is said")
(got,), rep, _, _ = run([edit("a0-0:0", CAT, ("- It is a list now.", [0, 1], 1))], en=HEAD + MD + "\n\nLast.\n")
eq((got, isinstance(rep, str)), (HEAD + MD + "\n\nLast.\n", True), "a text that would become another kind of block is not written")
# --- translations
TR = "**Kedi** [hasırda](https://x.org) oturur. O kırmızı."
(en, tr), rep, _, _ = run([blue], en=HEAD + MD + "\n", tr=HEAD + TR + "\n")
eq((tr, rep["translated"]), (HEAD + "**Kedi** [hasırda](https://x.org) oturur. [tr] It is blue.\n", 1), "the other sentence's translation stays as it was")
(en, tr), _, _, _ = run([edit("a0-0:0", CAT, ("The dog sits on the mat.", [0], 1), (CAT[1], [1]))], en=HEAD + MD + "\n", tr=HEAD + TR + "\n")
eq(tr, HEAD + "[tr] The **dog** sits on [the mat](https://x.org/a_b_c). O kırmızı.\n", "the changed sentence is translated with its marks")
(en, tr), _, _, _ = run([edit("a0-0:0", CAT, (CAT[1], [1]))], en=HEAD + MD + "\n", tr=HEAD + TR + "\n")
eq(tr, HEAD + "O kırmızı.\n", "a deleted sentence goes in the translation")
(en, tr), _, _, _ = run([blue], en=HEAD + MD + "\n", tr=HEAD + "Tek cümle.\n")
eq(tr, HEAD + "[tr] " + MD.replace("It is red", "[tr] It is blue") + "\n", "another number of sentences: the paragraph is translated again, with its marks")
(en, tr), _, _, _ = run([edit("a0-0:0", T3, (T3[0] + " " + T3[1], [0, 1]), (T3[2], [2])), edit("a0-0:1", ["Last one."])], en=HEAD + three + "\n\nLast one.\n", tr=HEAD + "Bir **var**. İki var. Üç var.\n\nSon.\n")
eq((en, tr), (HEAD + three + "\n", HEAD + "Bir **var**. İki var. Üç var.\n"), "a merge needs no translation; a deleted paragraph goes in every language")
# --- the page that made the edit cut the paragraph otherwise (an earlier version): its numbers name other sentences, the whole paragraph is translated
DATE = "Er kommt am 16. Dezember. Dann essen wir."
got, *_ = run([edit("a0-0:0", ["Er kommt am 16.", "Dezember.", "Dann essen wir."], ("Er kommt am 16.", [0]), ("Dezember.", [1]), ("Dann lesen wir.", [2], 1))],
              de=HEAD + DATE + "\n", tr=HEAD + "O gelir. Aralık’ta. Yemek yeriz.\n")
eq(got, [HEAD + DATE.replace("essen", "lesen") + "\n", HEAD + "[tr] Er kommt am 16. Dezember. [tr] Dann lesen wir.\n"], "an edit of a page that cut the sentences otherwise")
got, *_ = run([edit("a0-0:0", ["Eins. Und noch.", "Zwei."], ("Eins. Und noch.", [0]), ("Drei.", [1], 1))], de=HEAD + "Eins. Und noch.\\\nZwei.\n", tr=HEAD + "Bir. Ve dahası.\\\nİki.\n")
eq(got, [HEAD + "Eins. Und noch.\\\nDrei.\n", HEAD + "Bir. Ve dahası.\\\n[tr] Drei.\n"], "a line of a paragraph with line breaks: the other line keeps its translation")
# --- a flagged paragraph translated again, and the second engine's correction: two paragraphs that read the same
import retranslate as RT
import translation_check as TC


def files(what, **mds):
    """The texts after what(folder) was run on them, and what it gave back"""
    d = tempfile.mkdtemp(prefix="page-edits-test-")
    try:
        for l, t in mds.items():
            open(os.path.join(d, l + ".md"), "w", encoding="utf-8").write(t)
        try:
            r = what(d)
        except RuntimeError as e:
            r = str(e)
        return [open(os.path.join(d, l + ".md"), encoding="utf-8").read() for l in mds] + [r]
    finally:
        shutil.rmtree(d)


again = lambda *keys: lambda d: RT.splice(d, list(keys), "en", ["tr"], ["mock"])
en, tr, r = files(again("a0-0:1"), en=HEAD + "Open it.\n\nOpen up.\n\nEnd.\n", tr=HEAD + "Aç.\n\nAç.\n\nSon.\n")
eq((tr, r), (HEAD + "Aç.\n\n[tr] Open up.\n\nSon.\n", 1), "the second of two equal translations is flagged: the second changes")
en, tr, r = files(again("a0-0:1", "a0-0:0"), en=HEAD + "- Open it.\n- Open up.\n", tr=HEAD + "- Aç.\n- Aç.\n")
eq((tr, r), (HEAD + "- [tr] Open it.\n- [tr] Open up.\n", 2), "both flagged, in a list")
en, tr, r = files(again("a0-0:0"), en=HEAD + "[13:28] First line\\\nsecond **line**.\n\nEnd.\n", tr=HEAD + "[13:28] Bir\\\niki.\n\nSon.\n")
eq((tr, r), (HEAD + "[13:28] [tr] First line\\\n[tr] second **line**.\n\nSon.\n", 1), "a paragraph of two lines with a verse mark keeps both")
en, tr, r = files(again("a0-0:1", "a0-0:0"), en=HEAD + "One.\n\n```\na = 1\nb = 2\n```\n", tr=HEAD + "Bir.\n\n```\na = 1\nb = 2\n```\n")
eq((tr, r), (HEAD + "[tr] One.\n\n```\na = 1\nb = 2\n```\n", 1), "flagged code stays as it is")
check = lambda keys: lambda d: TC.check(d, "en", ["tr"], ["mock"], "mock", keys)
en, tr, r = files(check(["a0-0:1"]), en=HEAD + "Open it.\n\nIt is WRONG.\n", tr=HEAD + "O WRONG.\n\nO WRONG.\n")
eq((tr, r["corrected"], r["failed"]), (HEAD + "O WRONG.\n\n[tr] It is right.\n", 1, []), "the second engine corrects the second of two equal translations")
en, tr, r = files(check(None), en=HEAD + "It is good.\\\nIt is WRONG.\n", tr=HEAD + "O **iyi** [bir](u) şey.\\\nO WRONG.\n")
eq((tr, r["corrected"]), (HEAD + "O **iyi** [bir](u) şey.\\\n[tr] It is right.\n", 1), "the sentence beside a corrected one keeps its line break")
# --- a translation the reader corrected: written as it is, its sentence not translated again, and kept when the paragraph was flagged too
DE = HEAD + "Die **Katze** sitzt. Sie ist rot.\n\nEnde.\n"
TR = HEAD + "**Kedi** oturuyor. O kırmızıdır.\n\nSon.\n"


def hand(items, edits=(), flagged="", de=DE, tr=TR, notes=None, ask=None):
    """(the texts, which sentences are by hand or the error, the questions put to the engine)"""
    import translation_check as C
    import retranslate as R
    d, asked, was = tempfile.mkdtemp(prefix="page-edits-test-"), [], C._ask
    C._ask = lambda name, text, host=None: (asked.append(text), ask(text) if ask else was(name, text, host))[1]
    try:
        for l, x in (("de", de), ("tr", tr)):
            open(os.path.join(d, l + ".md"), "w", encoding="utf-8").write(x)
        s = json.dumps({"edits": list(edits), "translations": items, "notes": notes or {}})
        try:
            done = E.by_hand(d, E.translations(s), "de", ["de", "tr"])
            if flagged:
                R.splice(d, R.keys_of(flagged), "de", ["tr"], ["mock"], EV.append, notes=E.notes(s), hand=done)
            if edits:
                E.apply(d, E.load(s), "de", ["tr"], ["mock"], hand=done)
        except RuntimeError as e:
            done = str(e)
        return [open(os.path.join(d, l + ".md"), encoding="utf-8").read() for l in ("de", "tr")], done, asked
    finally:
        C._ask = was
        shutil.rmtree(d)


EV = []
T2 = ["Kedi oturuyor.", "O kırmızıdır."]
parts = lambda *new: {"k": "a0-0:0", "lang": "tr", "old": " ".join(T2), "new": " ".join(x[0] for x in new), "parts": edit("a0-0:0", T2, *new)}
RED = parts((T2[0], [0]), ("O kızıldır.", [1], 1))
eq(hand([RED])[:2], ([DE, TR.replace("kırmızıdır", "kızıldır")], {("tr", "a0-0:0"): {1}}), "only the changed word of the translation, bold stays")
AGAIN = TR.replace("**Kedi** oturuyor.", "[tr] Die **Katze** sitzt.").replace("kırmızıdır", "kızıldır")
eq(hand([RED], flagged="a0-0:0")[0][1], AGAIN, "the paragraph was flagged too: its other sentence is translated again, the one by hand stays (Codex 7)")
eq(hand([RED], flagged="a0-0:0,a0-0:1")[0][1], AGAIN.replace("Son.", "[tr] Ende."), "another flagged paragraph is translated")
(_, out), _, asked = hand([RED], flagged="a0-0:0", notes={"a0-0:0": "Wrong meaning"})
eq((out, json.loads(asked[0].splitlines()[-1])["fix"]), (AGAIN, [{"id": "1", "source": "Die **Katze** sitzt.", "earlier": "**Kedi** oturuyor.", "note": "Wrong meaning"}]),
   "with a note: the engine is asked for that sentence alone")
THREE = TR.replace("**Kedi** oturuyor. O kırmızıdır.", "Kedi oturuyor. O kırmızıdır. Çok.")
TH = ["Kedi oturuyor.", "O kırmızıdır.", "Çok."]
EV.clear()
eq(hand([dict(RED, old=" ".join(TH), parts=edit("a0-0:0", TH, (TH[0], [0]), ("O kızıldır.", [1], 1), (TH[2], [2])))], flagged="a0-0:0,a0-0:1", tr=THREE)[0][1],
   THREE.replace("kırmızıdır", "kızıldır").replace("Son.", "[tr] Ende."), "its sentences do not stand beside the source's: it stays as the reader wrote it")
eq([(e["code"], e["count"]) for e in EV if e.get("code")], [("flags_kept", 1)], "and that is said")
cat = ["Die Katze sitzt.", "Sie ist rot."]
eq(hand([RED], [edit("a0-0:0", cat, (cat[0], [0]), ("Sie ist rötlich.", [1], 1))])[0][1], TR.replace("kırmızıdır", "kızıldır"), "its source sentence changed too: by hand wins")
eq(hand([RED], [edit("a0-0:0", cat, ("Die Katze liegt.", [0], 1), (cat[1], [1]))])[0][1], TR.replace("**Kedi** oturuyor.", "[tr] Die **Katze** liegt.").replace("kırmızıdır", "kızıldır"),
   "the other source sentence changed: only that one is translated")
eq(hand([RED], [edit("a0-0:0", cat, (cat[0], [0]), ("Sie ist.", [1], 1), ("Ganz rot.", [1], 1))])[0][1], TR.replace("O kırmızıdır.", "[tr] Sie ist. [tr] Ganz rot."),
   "its source sentence was split: no translation by hand belongs to the parts")
whole = {"k": "a0-0:0", "lang": "tr", "old": " ".join(T2), "new": "Kedi oturuyor ve kırmızıdır."}
eq(hand([whole], [edit("a0-0:0", cat, (cat[0], [0]), ("Sie ist rötlich.", [1], 1))])[0], [DE.replace("rot", "rötlich"), TR.replace("oturuyor. O", "oturuyor ve")],
   "one sentence for two: the paragraph stays as the reader wrote it")
eq(hand([dict(RED, k="a0-0:1")])[0][1], TR.replace("kırmızıdır", "kızıldır"), "another number: where its text stands")
eq(hand([RED], tr=TR.replace("oturuyor", "yatıyor"))[0][1], TR.replace("oturuyor", "yatıyor"), "its text is not there: nothing is written")
# --- the second engine does not change what the reader wrote; what it says about it is noted (Codex 6)
def second(by, keys=None, tr=TR):
    import translation_check as C
    d = tempfile.mkdtemp(prefix="page-edits-test-")
    try:
        for l, x in (("de", DE), ("tr", tr)):
            open(os.path.join(d, l + ".md"), "w", encoding="utf-8").write(x)
        r = C.check(d, "de", ["tr"], ["mock"], "mock", keys, hand=by)
        return open(os.path.join(d, "tr.md"), encoding="utf-8").read(), r
    finally:
        shutil.rmtree(d)


W = TR.replace("oturuyor", "WRONG").replace("kırmızıdır", "WRONG")
out, r = second({("tr", "a0-0:0"): {1}}, tr=W)
eq((out, r["corrected"], r["open"]), (W.replace("**Kedi** WRONG.", "[tr] Die **Katze** sitzt."), 1, 1), "the sentence by hand stays, the one beside it is corrected")
eq([(x["k"], x["before"], x["after"], x["suggestion"]) for x in r["items"] if x.get("hand")], [("a0-0:0.1", "O WRONG.", "", "O right.")], "its suggestion is noted")
eq(second({("tr", "a0-0:0"): None}, tr=W)[0], W, "the whole paragraph by hand")
eq(second({}, [], tr=W), (W, None), "an empty list of keys: nothing is checked")
# --- a language that is none of the page's, a path, a link out of the folder: nothing is written outside (Codex 1)
def outside(lang, langs=("de", "tr"), link=False):
    top = tempfile.mkdtemp(prefix="page-edits-test-"); d = os.path.join(top, "job"); os.mkdir(d)
    try:
        for p in ("outside.md", "job/de.md"):
            open(os.path.join(top, p), "w", encoding="utf-8").write(TR)
        if link:
            os.symlink(os.path.join(top, "outside.md"), os.path.join(d, "tr.md"))
        try:
            E.by_hand(d, E.translations(json.dumps({"edits": [], "translations": [dict(RED, lang=lang.replace("TOP", top))]})), "de", list(langs)); said = "written"
        except (ValueError, RuntimeError) as e:
            said = type(e).__name__
        return said, open(os.path.join(top, "outside.md"), encoding="utf-8").read() == TR
    finally:
        shutil.rmtree(top)


eq(outside("../outside"), ("ValueError", True), "a path for a language")
eq(outside("TOP/outside"), ("ValueError", True), "an absolute path")
eq(outside("../outside", ("de", "../outside")), ("ValueError", True), "also when the page names it as its language")
eq(outside("es"), ("RuntimeError", True), "a language the page does not have")
eq(outside("tr", link=True), ("ValueError", True), "a link that leads out of the folder")
# --- a flag comes with what it was set on (Codex 5)
was = {"a0-0:1": "x", "a0-0:2": "y", "a0-0:3": "z"}
eq(E.placed(["a0-0:1", "a0-0:2"], was, {"a0-0:1": "n", "a0-0:2": "x", "a0-0:3": "y"}), ({"a0-0:1": "a0-0:2", "a0-0:2": "a0-0:3"}, []), "a paragraph was put before them: found by their stamps")
eq(E.placed(["a0-0:1", "a0-0:2"], was, {"a0-0:1": "n", "a0-0:2": "x", "a0-0:3": "x"}), ({}, ["a0-0:1", "a0-0:2"]), "twice, or not at all: not guessed")
eq(E.placed(["a0-0:1"], {}, {"a0-0:1": "n"}), ({"a0-0:1": "a0-0:1"}, []), "a page that sends no stamps")
# --- what the reader says is wrong is told the engine with the earlier translation; without an answer the paragraph is translated as the others
(_, out), _, asked = hand([], flagged="a0-0:0,a0-0:1", notes={"a0-0:0.1": "Wrong meaning. kızıl"})
eq(out, TR.replace("**Kedi** oturuyor. O kırmızıdır.", "[tr] Die **Katze** sitzt. Sie ist rot.").replace("Son.", "[tr] Ende."), "flagged with a note")
eq([json.loads(a.splitlines()[-1])["fix"] for a in asked], [[{"id": "1", "source": "Die **Katze** sitzt. Sie ist rot.", "earlier": "**Kedi** oturuyor. O kırmızıdır.", "note": "Wrong meaning. kızıl"}]], "the note")
eq(hand([], flagged="a0-0:0", notes={"a0-0:0": "x"}, ask=lambda t: "no JSON")[0][1], TR.replace("**Kedi** oturuyor. O kırmızıdır.", "[tr] Die **Katze** sitzt. [tr] Sie ist rot."), "no answer as asked")
# --- the message in the interface language
for l, t in (("de", "nicht gefunden"), ("tr", "bulunamadı")):
    os.environ["READER_UI_LANG"] = l
    eq(t in run([blue], en=HEAD + "X.\n")[1], True, "the error in " + l)
print("\n".join(["FAIL: " + x for x in failed] + ["%d of %d checks failed" % (len(failed), n)]) if failed else "%d checks" % n)
sys.exit(1 if failed else 0)
