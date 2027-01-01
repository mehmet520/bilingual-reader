"""text_layer.py - can a PDF page's own text be used? Decided page by page: good, none (a scan, a stamp) or broken (the letters are mapped wrongly).

The measure is that of PDF/Resim -> OCR (05_PDF-OCR/pdfocr.py), the only one that was measured on the archive: the text has to look like words, and a message of
Poppler about a font proves nothing (223 of 223 such files were fine, 01.10.2026)."""
import re

WORD = re.compile(r"[^\W\d_]{3,}")
MIN_CHARACTERS = 20                     # letters and digits; fewer is a page number or a stamp
MIN_WORDS = 4                           # different words; "Scanned with CamScanner" has three
MANY_CHARACTERS = 200                   # a page of numbers has few words and is text all the same
ENOUGH_WORDS = 25                       # with so many different words one of the common ones should be among them; the recognition decides (README, 5)
# The most frequent words of the languages the text recognition reads, and of two more; without accents
COMMON = frozenset("""der die das und ist nicht mit von den dem des ein eine einer zu im in auf fur sie wir ich es sich auch als an bei oder wie aus nach
bir ve bu da de ile icin olarak olan gibi daha cok ne her en ama veya ki mi sayili tarih
the and of to is for on with that this are be by at from or an not your you
el la los las un una y que por para con no se su del al es lo mas
het een van te dat niet zijn voor met op aan er om bij ook
le les des du et est pour dans qui sur pas au ce
il di che non per sono si con""".split())
PLAIN = str.maketrans("üçğışöâîûáéíóúñàèëïœ", "ucgisoaiuaeiounaeeio")


def arabic(text):
    letters = [c for c in text if c.isalpha()]
    return bool(letters) and sum(1 for c in letters if "\u0600" <= c <= "\u06ff" or "\ufb50" <= c <= "\ufeff") * 2 > len(letters)


def characters(text):
    return sum(1 for c in text if c.isalnum())


def different_words(text):
    """Different words that look like words: small, Capital or CAPITALS; a script without capitals (Arabic) as it is"""
    seen = set()
    for w in WORD.findall(text):
        if w.islower() or w.isupper() or (w[0].isupper() and w[1:].islower()) or w.lower() == w.upper():
            seen.add(w.lower())
    return len(seen)


def common_words(text):
    """How many different ones of the frequent words are in the text"""
    return len({w.lower().translate(PLAIN) for w in re.findall(r"[^\W\d_]+", text)} & COMMON)


def unprintable(text):
    """Letters that are mapped to control characters: more than one in a hundred"""
    return sum(1 for c in text if c < " " and c not in "\n\r\t\f") > characters(text) / 100


def judge(text):
    """-> "good", "none" or "broken" """
    n = characters(text)
    if n and unprintable(text):
        return "broken"
    if n < MIN_CHARACTERS or len(re.findall(r"\w{2,}", text)) < 5:
        return "none"
    words = different_words(text)
    if words < MIN_WORDS and n < MANY_CHARACTERS:
        return "none"
    if words >= ENOUGH_WORDS and not arabic(text) and not common_words(text):
        return "broken"
    return "good"


def recognised_is_better(layer_text, verdict, recognised):
    """After a page that was none or broken has been recognised: take that? none: it reads clearly more than the page's own text (a title page stays as it is);
    broken: it has frequent words and hardly a word of the page's own text. A list of names or another language was only suspected: there both have the same words.
    With control characters fewer than 0.6 are enough: some PDFs hold every line twice, once right and once with wrong letters; formulas alone leave 0.67 and more"""
    if verdict == "broken":
        own, read = ({w.lower() for w in WORD.findall(t)} for t in (layer_text, recognised))
        return common_words(recognised) >= 3 and len(own & read) < (0.6 if unprintable(layer_text) else 0.2) * len(own)
    return characters(recognised) > 1.2 * characters(layer_text)
