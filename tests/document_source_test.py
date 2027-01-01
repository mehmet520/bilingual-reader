"""document_source_test.py - documents that used to become a wrong reading file without a word: a scan of two columns with an Arabic line (the columns were mixed
line by line), a PDF whose letters are mapped wrongly (the wrong letters were translated), a Turkish text file from Windows ("Þoför"), a scanned page between pages
with text; and a PDF with a password, which is now called so. The documents are drawn here (typst, Poppler, img2pdf, qpdf). Usage: document_source_test.py <repo>
-> "N checks"; FAIL lines and exit 1 else; 77: a program is missing"""
import os, re, shutil, subprocess, sys, tempfile

sys.path.insert(0, sys.argv[1])
TOOLS = {n: next((p for p in ("/opt/homebrew/bin/" + n, shutil.which(n) or "") if p and os.access(p, os.X_OK)), None) for n in ("typst", "pdftoppm", "img2pdf", "qpdf")}
if None in TOOLS.values():
    print("skipped: not here: " + ", ".join(n for n, p in TOOLS.items() if not p)); sys.exit(77)
from document_source import OCR_GAPS, pdf_md
from text_source import read_text

T = tempfile.mkdtemp(prefix="document-source-")
failed, n = [], 0


def check(name, ok, seen):
    global n
    n += 1
    if not ok:
        failed.append("FAIL %s: %s" % (name, str(seen)[:500]))


def do(name, *args):
    subprocess.run([TOOLS[name], *args], check=True, capture_output=True, cwd=T)


def typst(name, body, size="10pt", fonts='"Helvetica Neue", "Geeza Pro"', extra=""):
    with open(os.path.join(T, name + ".typ"), "w", encoding="utf-8") as f:
        f.write("#set page(width: 148mm, height: 210mm, margin: 15mm%s)\n#set text(size: %s, font: (%s))\n%s" % (extra, size, fonts, body))
    do("typst", "compile", name + ".typ", name + ".pdf")


def scan(name):
    """<name>.pdf -> <name>-scan.pdf, its first page as a picture"""
    do("pdftoppm", "-r", "200", "-jpeg", "-singlefile", name + ".pdf", name)
    do("img2pdf", name + ".jpg", "-o", name + "-scan.pdf")


try:
    typst("page", "Dieser Absatz beschreibt einen kleinen Garten. Im Garten stehen drei Bäume und eine alte Bank aus Holz.")
    scan("page")
    typst("columns", "LINKS eins beginnt hier mit einem ruhigen Satz über das Wetter am Morgen. LINKS zwei geht weiter und erzählt vom Regen in der Stadt. LINKS drei "
          "endet.\n#text(size: 16pt, dir: rtl)[السلام عليكم ورحمة الله]\n#colbreak()\nRECHTS eins beginnt in der anderen Spalte mit einem Satz über Bücher. RECHTS zwei spricht "
          "über eine Bibliothek am Fluss. RECHTS drei endet.", size="11pt", extra=", columns: 2")
    scan("columns")
    md = pdf_md(os.path.join(T, "columns-scan.pdf"))[0]
    check("an Arabic line does not mix the two columns of a scan", re.search(r"LINKS eins.*LINKS zwei.*LINKS drei.*RECHTS eins.*RECHTS zwei.*RECHTS drei", md.replace("\n", " "))
          and "السلام" in md, md)

    typst("letters", "Reamp geraekle Bunedente vliru schteb nopral ginde wurstel tribu lomke Srepal vontu kredim olpe mastu Zerplo kinde vrasto lempi dorta quelb nistro "
          "Vrimpa deluk onter stalbi Mertol grupsa fentil brosk walumi trosk peldri hontas grelm vistuk", extra=")\n#set text(fill: rgb(0, 0, 0, 0)")
    do("qpdf", "page-scan.pdf", "--overlay", "letters.pdf", "--", "broken.pdf")
    md, _, pages = pdf_md(os.path.join(T, "broken.pdf"))
    check("a PDF with wrong letters is read from its picture", "kleinen Garten" in md and "Reamp" not in md and pages == 1, md)

    do("qpdf", "--empty", "--pages", "columns.pdf", "1", "page-scan.pdf", "1", "columns.pdf", "1", "--", "mixed.pdf")
    md, _, pages = pdf_md(os.path.join(T, "mixed.pdf"))
    check("a scanned page between pages with text is read", re.search("LINKS eins.*RECHTS drei.*kleinen Garten.*LINKS eins", md, re.S) and pages == 1 and not any(OCR_GAPS.values()), (pages, md))

    turkish = "Şoför bugün yoğun bir yolda. Güneş çıktı ve öğle oldu. Grün und süß."
    with open(os.path.join(T, "tr.txt"), "wb") as f:
        f.write(turkish.encode("cp1254"))
    check("a Turkish text file from Windows", read_text(os.path.join(T, "tr.txt")) == turkish, read_text(os.path.join(T, "tr.txt")))

    do("qpdf", "--encrypt", "secret", "secret", "256", "--", "page.pdf", "locked.pdf")
    try:
        said = pdf_md(os.path.join(T, "locked.pdf"))
    except RuntimeError as e:
        said = str(e)
    check("a PDF with a password is called so", "password" in said or "parola" in said or "Passwort" in said, said)
finally:
    shutil.rmtree(T)
print("\n".join(failed + ["%d checks" % n]))
sys.exit(1 if failed else 0)
