#!/usr/bin/env python3
"""more_documents_test.py - a book (EPUB), a presentation (PowerPoint), an OpenDocument and an RTF text become a reading file, from the file to the page, translated by the
mock engine; what can't be read or is left out is said. The documents are made by make_documents.py (icerik-cikarma skill). Usage: more_documents_test.py <repo>
-> "N checks"; FAIL lines and exit 1 else"""
import json, os, re, subprocess, sys, tempfile

K = os.path.abspath(sys.argv[1])
sys.path.insert(0, os.path.join(K, "vendor", "icerik-cikarma"))
import make_documents

T = tempfile.mkdtemp(prefix="more-documents-")
make_documents.make(T)
failed, n = [], 0
ENV = dict(os.environ, OKUMA_LAYOUT="folder", OKUMA_SESSIZ="1", OKUMA_NO_LOG="1", OKUMA_CACHE="off")


def check(name, ok, seen=""):
    global n
    n += 1
    if not ok:
        failed.append("FAIL %s: %s" % (name, str(seen)[:700]))


def make(name, ui="en"):
    """-> (events by name, {language: Markdown}, the page, meta.json)"""
    out = tempfile.mkdtemp(dir=T)
    r = subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), os.path.join(T, name), "--hedef", out, "--langs", "tr" if not name.startswith("text.rtf") else "de",
                        "--engine", "mock", "--fallback", "none", "--events", "--ui-lang", ui], capture_output=True, text=True, timeout=300, env=ENV)
    events = [json.loads(x) for x in r.stdout.splitlines() if x.startswith("{")]
    texts, page, meta = {}, "", {}
    for d, _, fs in os.walk(out):
        for f in fs:
            with open(os.path.join(d, f), encoding="utf-8") as h:
                if f.endswith(".md"):
                    texts[f[:-3]] = h.read()
                elif f.endswith(".html"):
                    page = h.read()
                elif f == "meta.json":
                    meta = json.load(h)
    return {e["event"]: [x for x in events if x["event"] == e["event"]] for e in events}, texts, page, meta


def error(events):
    return (events.get("file_error") or [{}])[0].get("detail", "")


def contents(page):
    """the titles in the page's contents"""
    return re.findall(r'<li><a href="#a\d+-\d+">([^<]*)</a>', page)


ev, t, page, meta = make("book.epub")
md = t.get("de", "")
check("book: a page with both languages", "file_done" in ev and set(t) == {"de", "tr"} and meta.get("title") == "Der kleine Garten", (error(ev), list(t), meta.get("title")))
check("book: its chapters are the texts of the page, a part's name stands before its first chapter", contents(page) == ["Erster Teil: 1 Der Morgen", "2 Der Regen", "Zweiter Teil: 3 Der Abend"], contents(page))
check("book: notes at the end of their chapter", re.search(r"darauf\.¹ .*¹ Die Bank stammt.*## 2 Der Regen.*Wege\.².*² Gemessen", md, re.S), md)
check("book: bold, link, list, table, line breaks", all(x in md for x in ("**noch nass**", "[ein Bild der Bank](https://example.org/bank)", "- ein Apfelbaum", "- Montag · 12 mm", "singt:\\\nRegen")), md)
check("book: cover, contents, imprint, literature and index are not in the text, and the page says so", "Rechte" not in md and "Muster" not in md and "Apfelbaum 7" not in md
      and meta.get("footer") == "Source file: book.epub; left out: cover, copyright page, contents, index, bibliography", meta.get("footer"))
check("book: the page can say it in its reader's language", "; <span>left out:</span> <span>cover</span>, <span>copyright page</span>, <span>contents</span>" in page, page[-3000:])

ev, t, page, meta = make("slides.pptx")
md = t.get("en", "")
check("slides: titles are the contents", contents(page) == ["A small garden", "What grows here", "How to water", "The year"] and meta.get("title") == "A small garden", (error(ev), contents(page)))
check("slides: lists, numbers, table, SmartArt", all(x in md for x in ("- Three apple trees", "- Roses with **red** flowers", "1. Fill the can", "- Rose · 2 l", "- Summer: water")) and "never shown" not in md, md)
check("slides: speaker notes after their slide, named once", md.count("**Notes:**") == 2 and "**Notes:** Welcome everybody." in md and "\nIt takes ten minutes." in md, md)
w = [x for x in ev.get("warning", []) if x["code"] == "missing_slides"]
check("slides: the one with only a picture is told", len(w) == 1 and w[0]["pages"] == [4], ev.get("warning"))

ev, t, page, meta = make("text.odt")
md = t.get("es", "")
check("odt: title, headings, lists, note", meta.get("title") == "El jardín pequeño" and contents(page)[-2:] == ["Las plantas", "El riego"] and all(
    x in md for x in ("**muy tranquilo**.¹", "[una lista de plantas](https://example.org/plantas)", "- un manzano", "1. Llenar la regadera", "- Rosal · 2 litros", "¹ Escrito solo")), (error(ev), contents(page), md))
ev, t, page, meta = make("text.rtf")
md = t.get("tr", "")
check("rtf: Turkish letters, headings, lists, note", meta.get("title") == "Küçük bahçe" and contents(page)[-2:] == ["Ağaçlar", "Sulama"] and all(
    x in md for x in ("**çok sessizdir**.¹ Şoför", "[Bitkilerin listesi](https://example.org/bitki)", "- iki gül fidanı", "2. Yavaşça sulayın", "- Gül · 2 litre", "¹ Yalnız bir deneme")), (error(ev), contents(page), md))

for name, said in (("book-drm.epub", "copy-protected (DRM)"), ("book-pictures.epub", "only pictures and no text"), ("slides-pictures.pptx", "only pictures and no text"),
                   ("slides-empty.pptx", "no text to read"), ("text-locked.odt", "needs a password")):
    ev, t, page, meta = make(name)
    check("%s is an error that says why" % name, said in error(ev) and not page, error(ev))
ev, t, page, meta = make("book-part-missing.epub")
check("a book without one of its files: the page is made and the gap told", page and [x["pages"] for x in ev.get("warning", []) if x["code"] == "missing_parts"] == [[6]], ev.get("warning"))


def preview(name, ui="en"):
    return json.loads(subprocess.run([sys.executable, os.path.join(K, "document_source.py"), "--ui-lang", ui, "--preview", os.path.join(T, name)], capture_output=True, text=True, env=ENV).stdout or "{}")


p = preview("book.epub")
check("the window's preview: the text from its first chapter on and the words of the whole", p.get("text", "").startswith("Erster Teil") and 100 < p.get("words", 0) < 200, p)
check("the window's preview says why a file can't be read", "kopya korumalı" in preview("book-drm.epub", "tr").get("error", ""), preview("book-drm.epub", "tr"))

subprocess.run(["/bin/rm", "-r", T])
print("\n".join(failed + ["%d checks" % n]))
sys.exit(1 if failed else 0)
