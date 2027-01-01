"""breaks_test.py - paragraphs of a PDF from its layout and the optional paragraph break check. A narrow 30 pt PDF (typst)
whose sentences wrap at short lines keeps every sentence whole (paragraph gaps from -bbox-layout, a short line ends a
paragraph only after a sentence end); boundaries.py with the mock engine joins only the suspicious breaks, never changes the
text, and a broken reply changes nothing; the glossary does not search "!" forms; buildinfo says terms only when the
glossary was applied. Usage: python3 breaks_test.py <repo>  -> "N checks" or the first failure (exit 1)"""
import json, os, re, shutil, subprocess, sys, tempfile
K = sys.argv[1]
sys.path.insert(0, K)
import app_paths, boundaries
from document_source import pdf_md
from worker_base import OPTIONS
sys.path.insert(0, app_paths.READER)
from glossary import Glossary

n = 0


def ok(cond, what):
    global n
    if not cond:
        print("FAIL: " + what); sys.exit(1)
    n += 1


# 1. PDF layout: paragraphs from the gaps, sentences whole
typst = shutil.which("typst") or "/opt/homebrew/bin/typst"
T = tempfile.mkdtemp(prefix="breaks-test-")
try:
    if os.access(typst, os.X_OK):
        src = ('#set page(width: 14cm, height: auto, margin: 1cm)\n#set text(size: 30pt, lang: "tr")\n#set par(spacing: 1.2em)\n'
               "Büyük Allah’tır; her türlü hamd ü sena O Yüceler Yücesi’nin hakkıdır.\n\n"
               "Âlemlerin Rabbi Yüce Allah’a sonsuz hamd; Kâinatın Medar-ı Fahri Efendimiz (aleyhisselam)’a selam olsun.\n\n"
               "Hüzünümü ve kederimi başkasına değil, yalnızca Sana şikâyet ediyorum, Rabbim!\n")
        open(os.path.join(T, "p.typ"), "w").write(src)
        subprocess.run([typst, "compile", os.path.join(T, "p.typ"), os.path.join(T, "p.pdf")], check=True, capture_output=True)
        OPTIONS["picture_text"] = False
        md = pdf_md(os.path.join(T, "p.pdf"))[0]
        paras = [p for p in md.split("\n\n") if p.strip() and not p.startswith("#")]
        ok(len(paras) == 3, "3 paragraphs from the layout, got %d: %r" % (len(paras), paras))
        ok(all(re.search(r"[.!]$", p) for p in paras), "every paragraph ends a sentence: %r" % paras)
finally:
    shutil.rmtree(T, ignore_errors=True)

# 2. boundaries: candidates, mock decisions, unchanged text, bad reply
md = ("# Title\n\nHüzünümü ve kederimi\n\nbaşkasına değil, Rabbim!\n\nLiebe Eltern,\n\nLiebe Schüler\n\n"
      "- a list item\n\nnext text (aleyhisselam)’a.\n\nSehr geehrte Damen und Herren\n\nwir schreiben Ihnen.")
c = boundaries.candidates(md)
ok([i for i, _, _ in c] == [1, 3, 7], "candidates: %r" % [i for i, _, _ in c])
new, idx, rep = boundaries.check(md, "tr", ["apple", "mock"])
ok(idx == [1, 7] and rep["engine"] == "mock", "mock joins the lower-case breaks after Apple is skipped: %r %r" % (idx, rep))
ok("Hüzünümü ve kederimi başkasına değil" in new and "Sehr geehrte Damen und Herren wir schreiben" in new, "joined: %r" % new)
ok("Liebe Eltern,\n\nLiebe Schüler" in new, "a salutation stays its own paragraph")
ok(re.sub(r"\s+", "", new) == re.sub(r"\s+", "", md), "the text is unchanged apart from whitespace")
os.environ["OKUMA_MOCK_FAULT"] = "badjson"
warn = []
new2, idx2, rep2 = boundaries.check(md, "tr", ["mock"], warn.append)
os.environ.pop("OKUMA_MOCK_FAULT")
ok(new2 == md and idx2 == [] and any(w.get("code") == "breaks_check_failed" for w in warn), "a broken reply changes nothing and warns")
ok(boundaries.join("a\n\nb\n\nc", [0]) == "a b\n\nc", "join of the same blocks in a kept translation")

# 3. make_reader with --check-breaks (mock): the source's broken paragraph is joined before the page is built
T = tempfile.mkdtemp(prefix="breaks-test-")
try:
    open(os.path.join(T, "dua.txt"), "w").write("Hüzünümü ve kederimi\n\nbaşkasına değil, yalnızca Sana şikâyet ediyorum, Rabbim!\n\nYegâne ilah Sensin.\n")
    env = dict(os.environ, OKUMA_CACHE="off", OKUMA_SESSIZ="1")
    for flag, want in (([], 3), (["--check-breaks"], 2)):
        out = os.path.join(T, "o%d" % len(flag))
        subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), os.path.join(T, "dua.txt"), "--hedef", out, "--langs", "de",
                        "--engine", "mock", "--fallback", "none", "--source-lang", "tr"] + flag, env=env, capture_output=True, timeout=300)
        page = next((os.path.join(r, f) for r, _, fs in os.walk(out) for f in fs if f.endswith(".html")), None)
        ok(page is not None, "page made %r" % flag)
        s = open(page, encoding="utf-8").read()
        tr = re.search(r'<div class="v" data-v="tr"[^>]*>(.*?)</div>', s, re.S).group(1)
        ok(len(re.findall(r"<p data-p=", tr)) == want, "%r: %d paragraphs expected" % (flag, want))
finally:
    shutil.rmtree(T, ignore_errors=True)

# 4. glossary: "!" forms are shown, not searched; buildinfo terms = glossary applied
g = Glossary(os.path.join(app_paths.READER, "glossary.tsv"))
ok("{{" not in g.gloss(["Die Karte liegt im Rahmen. Ein Strich unter der Klasse. Die Schleife."], "de")[0], "no German everyday words glossed")
ok("de:Karte" in g.gloss(["The card is here."], "en")[0], "card still shows Karte")
T = tempfile.mkdtemp(prefix="breaks-test-")
try:
    open(os.path.join(T, "meta.json"), "w").write(json.dumps({"title": "t", "source_lang": "de", "settings": {"terms": True}}))
    open(os.path.join(T, "de.md"), "w").write("# t\n\n## t\n\nDer Zustand ist verständlich.\n")
    for flag, want in (([], True), (["--no-glossary"], False)):
        od = os.path.join(T, "o%d" % len(flag))
        subprocess.run([sys.executable, os.path.join(app_paths.READER, "build_reader.py"), T, "--out-dir", od, "--name", "t"] + flag,
                       capture_output=True, timeout=120)
        s = open(os.path.join(od, "t.html"), encoding="utf-8").read()
        info = json.loads(re.search(r'id="buildinfo">(.*?)</script>', s, re.S).group(1))
        ok(info.get("terms") is want, "buildinfo terms %r for %r: %r" % (want, flag, info.get("terms")))
finally:
    shutil.rmtree(T, ignore_errors=True)
print("%d checks" % n)
