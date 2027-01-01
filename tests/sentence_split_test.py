"""sentence_split_test.py - the page and the translation cut the same sentences: the page by PageCore.sentences (run in node from the page core the page
carries), the translation by translate_doc.split_sentences (the core's page_sentences.py, on the text as the page shows it). Abbreviations and ordinals
("z. B.", "Fr. Cordes", "16. Dezember", "Prof. Dr.") are no sentence ends; bold, links and hard line breaks do not change the count; a translation keeps its
line breaks. What the rule itself does: the core's tests (tests/fixtures/sentences.json). Usage: python3 sentence_split_test.py <repo>"""
import json, os, subprocess, sys
K = sys.argv[1]
sys.path.insert(0, K)
import app_paths, translate_doc as td
from retranslate import P
sys.path.insert(0, app_paths.READER)
import reader_page as R

CASES = [  # (lang, text, expected sentences)
    ("de", "Man kann z. B. unter dem Tisch krabbeln. Oder hüpfen.", ["Man kann z. B. unter dem Tisch krabbeln.", "Oder hüpfen."]),
    ("de", "Man kann z. B. unter dem Tisch krabbeln. Oder hüpfen.", ["Man kann z. B. unter dem Tisch krabbeln.", "Oder hüpfen."]),
    ("de", "Treffen mit Fr. Cordes um 15 Uhr. Gut.", ["Treffen mit Fr. Cordes um 15 Uhr.", "Gut."]),
    ("de", "Das ist d. h. gut. Ja.", ["Das ist d. h. gut.", "Ja."]),
    ("de", "Wir haben Stifte usw. und Bälle. Ja.", ["Wir haben Stifte usw. und Bälle.", "Ja."]),
    ("de", "Das steht auf S. 12 im Buch. Danke.", ["Das steht auf S. 12 im Buch.", "Danke."]),
    ("en", "Mr. Smith came e.g. on Monday. Then he left.", ["Mr. Smith came e.g. on Monday.", "Then he left."]),
    ("tr", "Dr. Ayşe Hanım geldi. Sonra gitti.", ["Dr. Ayşe Hanım geldi.", "Sonra gitti."]),
    # a capital with an apostrophe before the dot is a word, not an initial; Â starts a sentence (Hacet PDF, 18.12.2026)
    ("tr", "Anılmaya layık yalnız O’dur. Âlemlerin Rabbi Yüce Allah’a sonsuz hamd.", ["Anılmaya layık yalnız O’dur.", "Âlemlerin Rabbi Yüce Allah’a sonsuz hamd."]),
    ("de", "Er kam. Sie ging. Wir blieben.", ["Er kam.", "Sie ging.", "Wir blieben."]),
    ("de", "Das ist so. Ja.", ["Das ist so.", "Ja."]),
    ("ar", "قال د. أحمد إن الدرس مفيد. ثم خرج.", ["قال د. أحمد إن الدرس مفيد.", "ثم خرج."]),
    ("ar", "هل فهمت الدرس؟ نعم، فهمته جيدا؛ شكرا. إلى اللقاء.", ["هل فهمت الدرس؟", "نعم، فهمته جيدا؛ شكرا.", "إلى اللقاء."]),
    ("ar", "ولد عام 1950 م. ثم سافر إلى القاهرة. انظر ص. 12 من الكتاب.", ["ولد عام 1950 م.", "ثم سافر إلى القاهرة.", "انظر ص. 12 من الكتاب."]),
    ("en", "He told us. Then he left.", ["He told us.", "Then he left."]),
    ("de", "Der Termin ist am 16. Dezember 2026. Danach ist Pause.", ["Der Termin ist am 16. Dezember 2026.", "Danach ist Pause."]),
    ("tr", "Hz. Hacer koştu. Sonra durdu.", ["Hz. Hacer koştu.", "Sonra durdu."]),
    ("tr", "Prof. Dr. Ahmet Bey 2. kattaki odada. Sayın Av. Kemal geldi. A. Demir bekliyor.", ["Prof. Dr. Ahmet Bey 2. kattaki odada.", "Sayın Av. Kemal geldi.", "A. Demir bekliyor."]),
]
# Markdown: where the marks go; the page's text has none of them, the sentences are as many
MARKS = [("de", "**Wichtig.** Dann geht es. *Gut.* [Mehr. Dazu](https://a.de/x.y?z=1.) steht dort.", ["**Wichtig.**", "Dann geht es.", "*Gut.*", "[Mehr.", "Dazu](https://a.de/x.y?z=1.) steht dort."]),
         ("tr", "① Birinci söz. ② İkinci söz.", ["① Birinci söz.", "② İkinci söz."]),
         ("de", "Erste Zeile. Noch dazu.\nZweite Zeile.", ["Erste Zeile. Noch dazu.", "Zweite Zeile."])]
core = R.PCORE.head()
core = core[core.index("<script data-page-core>") + 23:core.index("</script>", core.index("<script data-page-core>"))]
rule = core[core.index("(PageCore.DATA=PageCore.DATA||{})[\"page-sentences\"]"):]
rule = rule[:rule.index("PC.sentences = sentences;")] + "PC.sentences = sentences;\n})(globalThis.PageCore);"
js = ("globalThis.window=globalThis;globalThis.PageCore={};" + rule
      + "console.log(JSON.stringify(JSON.parse(process.argv[1]).map(([l,t])=>PageCore.sentences.cut(t,l))))")
shown = [[l, P.shown(t)] for l, t, _ in MARKS[:2]]
r = subprocess.run(["node", "-e", js, json.dumps([[l, t] for l, t, _ in CASES] + shown)], capture_output=True, text=True)
page = json.loads(r.stdout or "null")
bad = []
if page is None:
    sys.exit("the page's rule did not run: " + r.stderr[-400:])
plain = lambda s: s.strip().replace("\u00a0", " ")
for n, (l, t, want) in enumerate(CASES):
    py = td.split_sentences([t], l)[0]
    if [plain(s) for s in page[n]] != [plain(w) for w in want]: bad.append(f"page {l}: {t!r} -> {page[n]}")
    if [plain(s) for s in py] != [plain(w) for w in want]: bad.append(f"python {l}: {t!r} -> {py}")
for n, (l, t, want) in enumerate(MARKS):
    py = td.split_sentences([t], l)[0]
    if py != want: bad.append(f"marks {l}: {t!r} -> {py}")
    if n < 2 and len(page[len(CASES) + n]) != len(want): bad.append(f"marks on the page {l}: {t!r} -> {page[len(CASES) + n]}")
# hard line breaks: each line translated by itself, the breaks stay (they stood as "\\" in the middle of the translation)
md = "# Titel\n\nErste Zeile. Noch dazu.\\\nZweite Zeile.\\\nDritte.\n\nEin Absatz\nin zwei Zeilen.\n"
got = td.translate_markdown(md, "de", ["tr"], ["mock"], cache_path="off")[0]["tr"]
want = "# [tr] Titel\n\n[tr] Erste Zeile. [tr] Noch dazu.\\\n[tr] Zweite Zeile.\\\n[tr] Dritte.\n\n[tr] Ein Absatz in zwei Zeilen.\n"
if got != want: bad.append("line breaks: %r" % got)
# a long Arabic sentence: the page shows it in parts, the engine gets it whole
part = "اللهم إني أعوذ بك من علم لا ينفع ومن قلب لا يخشع ومن دعاء لا يسمع ومن نفس لا تشبع ومن الجوع فإنه بئس الضجيع ومن الخيانة فإنها بئست البطانة"
long = "، ".join([part] * 3) + "."
if len(td.split_sentences([long], "ar")[0]) != 3: bad.append("long Arabic, as on the page: %r" % td.split_sentences([long], "ar"))
if td.translate_markdown(long, "ar", ["tr"], ["mock"], cache_path="off")[0]["tr"].count("[tr]") != 1: bad.append("long Arabic goes to the engine whole")
print("ok %d" % (len(CASES) + len(MARKS) + 3) if not bad else "\n".join(bad))
sys.exit(1 if bad else 0)
