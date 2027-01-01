"""The command: python3 scripts/document_text <file> [--pages 1-3] [--markdown | --json] [--ocr auto|never|always] [--pictures] [--wait seconds]
The text goes to stdout. Exit code: 0 all was read, 1 the file could not be read (why: stderr), 3 something is missing (a mark in the text, the reason on stderr).
--describe <characters>: the text as describe.sh prints it (the marks it has always had), exit code 0."""
import argparse
import json
import os
import re
import sys

sys.path[0] = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))       # the package's folder itself would hide modules of the standard library
import document_text as dt                                                      # noqa: E402
from document_text import pdf_text                                              # noqa: E402

TURKISH = {"ocr_no_answer": "macOS metin tanimasi yanit vermedi, birkac dakika sonra yeniden deneyin", "ocr_incomplete": "satir okunamamis olabilir",
           "ocr_missing": "okuma programi (ocr) yok", "page_failed": "sayfa cizilemedi", "ocr_off": "metin tanima kapali", "picture_unread": "resimdeki yazi okunamadi",
           "only_pictures": "yalniz resim var, metin yok", "part_missing": "dosyada bu bolum yok"}
WHY = {"needs_password": "parolali dosya", "empty_file": "bos dosya (0 bayt)", "missing_tool": "gereken program yok", "damaged": "dosya bozuk ya da yarim", "protected": "kopya korumali (DRM) kitap",
       "unsupported": "bu tur okunmuyor"}


def ranges(numbers):
    """[1, 2, 3, 7] -> "1-3,7" """
    out = []
    for n in numbers:
        if out and out[-1][1] == n - 1:
            out[-1][1] = n
        else:
            out.append([n, n])
    return ",".join(str(a) if a == b else "%d-%d" % (a, b) for a, b in out)


def describe(path, limit, pages):
    """describe.sh: at most `limit` characters. A scan is recognised only as far as that needs: three pages, and more while the text is shorter (a page
    counts as 250 characters at least)"""
    kind, head, rest = dt.kind_of(path), "", ""
    if kind == "pdf":
        seen = dt.inspect(path, pages)
        count, layers, total = seen["pages"], seen["layers"], 0
        head = "[pages=%d]\n" % count
        scanned = [n for n in layers if layers[n] != "good"]
        if len(scanned) > 3 and pages is None:
            lengths = {p.number: len(p.text) for p in dt.read(path, ocr="never").pages}
            enough = next((n for n in sorted(layers) if (total := total + max(lengths.get(n, 0), 250 if n in scanned else 0)) >= limit), count)
            later = [n for n in scanned[3:] if n > enough]
            if later:
                pages = [n for n in layers if n not in later]
                rest = "[OKUNMADI: sayfa %s; okumak icin: describe.sh <dosya> [maxkarakter] --pages %s]" % ((ranges(later),) * 2)
                scanned = [n for n in scanned if n not in later]
        doc = dt.read(path, pages=pages)
        asked = [p for p in doc.pages if p.status != "skipped"]
        if scanned:
            some = "" if len(scanned) == len(asked) else "sayfa %s: " % ranges(scanned)
            head += "[OCR-YEDEK: %smetin katmani yok, Vision ile okundu]\n" % some
        # a page with text as PDFKit gives it, as this command always has: sources of calisma-sayfasi (quellen.py) are cut by patterns on these lines
        own = {}
        if len(scanned) < len(asked):
            try:
                own = pdf_text.pdfkit(path)[1]
            except dt.DocumentError:
                pass
        text = "\n".join(("--- sayfa %d ---\n" % p.number if len(scanned) == len(asked) > 0 else "")
                         + ("\n".join(own[p.number]) if p.number in own and p.source == "text_layer" else p.text) for p in asked)
        text = re.sub(r"\n+", "\n", re.sub(" +", " ", text))
    elif kind == "image":
        doc = dt.read(path, pages=pages)
        head = "[OCR-YEDEK: gorseldeki metin]\n"
        text = "\n".join(("--- sayfa %d ---\n" % p.number if len(doc.pages) > 1 else "") + p.text for p in doc.pages)
    else:
        doc = dt.read(path, pages=pages)
        text = doc.text()
        if kind not in ("text", "markdown"):
            if doc.page_count:
                text = "\n".join("--- %s ---\n%s" % (p.name or p.number, p.text) for p in doc.pages if p.text)
            text = re.sub(r"\n+", "\n", re.sub(" +", " ", text))
    print(head + text[:limit])
    if rest and len(text) < limit:
        print(rest)
    for n, reason in doc.missing():
        print("[OCR EKSIK: %s%s]" % ("sayfa %d: " % n if doc.page_count > 1 else "", TURKISH[reason]))


def main():
    a = argparse.ArgumentParser(prog="document_text", description="The text of a document; the document is not changed")
    a.add_argument("file")
    a.add_argument("--pages", help="2,5-7 (default: all)")
    a.add_argument("--markdown", action="store_true", help="headings, paragraphs, lists and tables")
    a.add_argument("--json", action="store_true", help="every page with its source, confidence and what is missing")
    a.add_argument("--ocr", choices=["auto", "never", "always"], default="auto")
    a.add_argument("--pictures", action="store_true", help="also the text in pictures on pages that have text")
    a.add_argument("--wait", type=int, default=dt.WAIT, help="seconds the text recognition is tried for a page (default %(default)s)")
    a.add_argument("--describe", type=int, metavar="CHARACTERS", help=argparse.SUPPRESS)
    o = a.parse_args()
    try:
        if o.describe is not None:
            describe(o.file, o.describe, o.pages)
            return 0
        doc = dt.read(o.file, pages=o.pages, ocr=o.ocr, pictures=o.pictures, wait=o.wait, boxes="lines" if o.json and o.ocr == "always" else None)
        if o.json:
            print(json.dumps({"kind": doc.kind, "title": doc.title, "page_count": doc.page_count, "status": doc.status, "blocks": doc.blocks,
                              "pages": [{k: v for k, v in vars(p).items() if k != "laid" and v is not None} for p in doc.pages]}, ensure_ascii=False))
        else:
            print(doc.markdown() if o.markdown else doc.text())
    except (dt.DocumentError, OSError, ValueError) as e:
        if o.describe is not None:
            print("[OKUNAMADI: %s: %s]" % (WHY.get(getattr(e, "code", ""), "hata"), e))
            return 0
        print("document_text: %s" % e, file=sys.stderr)
        return 1
    for n, reason in doc.missing():
        print("page %d: %s" % (n, dt.REASONS[reason]), file=sys.stderr)
    return 0 if doc.status in ("complete", "empty") else 3


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main())
