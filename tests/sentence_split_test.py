"""sentence_split_test.py - the page's sentence splitter (bilingual-reader assets/page/sentences.js segCuts, run in node: the same ICU sentence rules as
Chrome) and the translation's (translate_doc.split_sentences + repair) split abbreviations alike: "z. B.", "Fr. Cordes" are
not sentence ends, a sentence after "usw." or "d. h." in the middle stays one sentence. Usage: python3 sentence_split_test.py <repo>"""
import json, os, re, subprocess, sys
K = sys.argv[1]
sys.path.insert(0, K)
import app_paths, translate_doc as td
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
]
j = R.JS.index("function ayWhole")
js = ("const window=globalThis;const RTL=new Set();" + R.JS[R.JS.index("const SEG={}"):R.JS.index("function segCuts")]
      + R.JS[R.JS.index("function segCuts"):j]
      + "const C=JSON.parse(process.argv[1]);console.log(JSON.stringify(C.map(([l,t])=>{const c=[0,...segCuts(t,l),t.length];"
        "return c.slice(1).map((e,k)=>t.slice(c[k],e).trim()).filter(Boolean)})))")
page = json.loads(subprocess.run(["node", "-e", js, json.dumps([[l, t] for l, t, _ in CASES])], capture_output=True, text=True).stdout or "null")
bad = []
for n, (l, t, want) in enumerate(CASES):
    py = td.split_sentences([t], l)[0]
    if page is None or page[n] != want: bad.append(f"page {l}: {t!r} -> {page and page[n]}")
    # the native splitter returns a no-break space after a cut as a plain space: the pieces go to the engine, the page keeps its text
    if [s.strip().replace("\u00a0", " ") for s in py] != [w.replace("\u00a0", " ") for w in want]: bad.append(f"python {l}: {t!r} -> {py}")
print("ok %d" % len(CASES) if not bad else "\n".join(bad))
sys.exit(1 if bad else 0)
