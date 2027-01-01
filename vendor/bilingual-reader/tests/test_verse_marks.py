"""test_verse_marks.py - a page built from Markdown and read back (from_html.py) has each verse mark ([13:28]) in its own paragraph: not in an
earlier one that begins alike, in every text of the page and in every language, beside bold text. The mark is hidden on the page and decides
which recording is played. Needs pandoc. Usage: python3 test_verse_marks.py"""
import json, os, pathlib, shutil, subprocess, sys, tempfile

S = pathlib.Path(__file__).resolve().parents[1] / "scripts"
sys.path.insert(0, str(S))
import from_html  # noqa: E402

if not from_html.pandoc():
    print("skipped: no pandoc"); sys.exit(77)
TR = """# S

## Bir

Kalpler ancak Allah'ı anmakla huzur bulur derler ve devam ederler.

[13:28] Kalpler ancak Allah'ı anmakla **huzur** bulur.

[2:255,256] (Allah) ki O'ndan başka ilah yoktur.

## İki

Bir giriş paragrafı.

[13:28] Kalpler ancak Allah'ı anmakla **huzur** bulur.

Son söz [burada](https://x.org).
"""
AR = """# S

## Bir

أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ قالوا.

[13:28] أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ

[2:255,256] اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ

## İki

مقدمة قصيرة.

[13:28] أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ

الخاتمة [هنا](https://x.org).
"""
T = pathlib.Path(tempfile.mkdtemp(prefix="verse-marks-"))
failed = []
try:
    src = T / "src"; src.mkdir()
    (src / "tr.md").write_text(TR, encoding="utf-8"); (src / "ar.md").write_text(AR, encoding="utf-8")
    (src / "meta.json").write_text(json.dumps({"title": "x", "source_lang": "tr", "name": "x"}), encoding="utf-8")
    r = subprocess.run([sys.executable, "-B", str(S / "build_reader.py"), str(src), "--no-glossary", "--out-dir", str(T / "o")], capture_output=True, text=True,
                       env=dict(os.environ, READER_PANDOC=from_html.pandoc()))
    page = next((T / "o").rglob("*.html"), None)
    if not page:
        print("FAIL: no page: " + (r.stderr or r.stdout)[-400:]); sys.exit(1)
    from_html.extract(page, T / "back")
    for l, want in (("tr", TR), ("ar", AR)):
        got = (T / "back" / (l + ".md")).read_text(encoding="utf-8")
        rows = [x for x in zip([p for p in got.split("\n") if p.strip()], [p for p in want.split("\n") if p.strip()]) if x[0] != x[1]]
        if rows or got.count("\n\n") != want.count("\n\n"):
            failed.append("%s: %s" % (l, "; ".join("%r, wanted %r" % x for x in rows[:3]) or "other paragraphs"))
finally:
    shutil.rmtree(T)
print("\n".join("FAIL: " + x for x in failed) or "2 checks")
sys.exit(1 if failed else 0)
