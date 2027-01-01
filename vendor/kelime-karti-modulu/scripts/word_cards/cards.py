# cards.py - writing word cards: the request to an AI engine (prompt), the test engine (mock), reading the answer (entries), the
# field checks (problems), the read-back with the Kelime Kartı reader (reader_check), the card file of a page (file_name) and
# appending a dated section without the cards already in the file (append). Two producers, the same checks: an engine through
# write(), an agent through add_blocks() (python3 -m word_cards add).
import contextlib, datetime, json, os, re, shutil, subprocess, tempfile, unicodedata
try:
    import fcntl
except ImportError:                                    # not on Windows: there two runs are not kept apart
    fcntl = None

from whole_file import whole                           # the page core's (its folder is put on the path by this package)
from word_entry import HEAD_PREFIXES, HEAD_WORDS, LANG_NAME, kind_of

FIELDS = ["Anlam", "Cümle içinde kullanımı", "Çeldirici Anlam", "Çeldirici Kelime"]
# the test kinds of the list format (dil-koclugu references/kelime-listesi-bicimi.md, "Türler"); the last three are for terms
TEST_KINDS = ["Eş anlamlı", "Zıt anlamlı", "Cümlede yerine", "Cümlede kullanılamaz", "Boşluk", "Karışan kelimeler", "Edat / kalıp",
              "Artikel", "Çoğul", "Çekim", "Hata bul", "Üslup", "Tanım", "Karşılık", "Kavram"]
TERM_KINDS = ["Tanım", "Karşılık", "Kavram"]
SKILLS = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".."))
FORMAT = os.path.join(SKILLS, "dil-koclugu", "references", "kelime-listesi-bicimi.md")
READER = os.environ.get("WORD_CARDS_READER") or os.path.expanduser("~/Agent-Works/26_Kelime-Karti/web/parse.js")
RULES = """Each card, exactly in this Markdown form (labels in Turkish, as written here):
### <the word or term in its dictionary form; nouns with their article, e.g. "der Termin">
- **Anlam:** <meaning in {native}; for a term its short explanation in {native}>
- **Cümle içinde kullanımı:** *<the sentence from the page>*
  *<that sentence in {native}>*
- **Kısa açıklama:** <one short note: register, plural, typical use; for a term what it is in its field>
- **Eş anlamlı:** <synonyms; separated by ;> (write the line when a synonym helps the learner, else leave it out)
- **Zıt anlamlı:** <antonyms; separated by ;> (the same)
- **Çeldirici Anlam:** <three wrong but confusable meanings in {native}; separated by ;>
- **Çeldirici Kelime:** <three confusable words in {lang}; separated by ;>
- **Test:** <kind> | <question> | <right answer(s); separated by ;> | <wrong answers; separated by ; — empty for a written answer> | <explanation of the right and the wrong answers>
2 to 5 Test lines per card, of at least two different kinds, at least one with wrong answers (choices), at most one "Boşluk".
Kinds (write them exactly): {kinds}. Choose the kinds that fit the item; for a technical term "Tanım" (which explanation fits
the term), "Karşılık" (its equivalent in another language, e.g. German ↔ English) and "Kavram" (the concept used rightly in a
sentence of its field) fit well. A gap question is a full sentence that does not show the word.
Distractors are of the same word class and really confusable, never also correct."""


def prompt(lang, native, items):
    """The request for one text language: items [{"w", "k"?, "l"?, "s", "t", "m"?}] ("s" the page's sentence, "t" its translation,
    "m" a meaning the page already has)"""
    nn, ln = LANG_NAME.get(native, native), LANG_NAME.get(lang, lang)
    fmt = ""
    if os.path.isfile(FORMAT):                    # the full format, when the dil-koclugu skill is beside this one
        fmt = "\nThe full format description:\n" + open(FORMAT, encoding="utf-8").read()[:12000]
    return ("This is a vocabulary task. Do not run commands or read files.\n"
            f"Write one word card for each {ln} item below (a word, or a technical term when \"k\" is \"term\"), for a learner whose "
            f"language is {nn}. \"s\" is the sentence of the page the item was picked from, \"t\" its translation, \"m\" the meaning the "
            "page gives when it has one; use them for the meaning in this context and as the example sentence.\n"
            + RULES.format(native=nn, lang=ln, kinds=", ".join(TEST_KINDS)) + fmt +
            "\nReply only with the cards, one after another, nothing else.\n" + json.dumps({"items": items}, ensure_ascii=False))


def mock(items, bad=False):
    """Test engine: a complete card per item (bad=True or WORD_CARDS_MOCK=badjson: prose only); a term gets a "Tanım" test"""
    if bad or os.environ.get("WORD_CARDS_MOCK") == "badjson":
        return "Sorry, I can't."
    out = []
    for w in items:
        first = ("- **Test:** Tanım | „%s“ neyi anlatır? | doğru açıklama | yanlış bir; yanlış iki | Terim alanında bunu anlatır\n" % w["w"]
                 if kind_of(w) == "term" else
                 "- **Test:** Eş anlamlı | „%s“ kelimesine en yakın olan hangisi? | gleich | anders; fremd; neu | gleich aynı anlamdadır\n" % w["w"])
        out.append("### %s\n- **Anlam:** anlam (%s)\n- **Cümle içinde kullanımı:** *%s*\n  *%s*\n- **Kısa açıklama:** kısa not\n"
                   "- **Çeldirici Anlam:** yanlış bir; yanlış iki; yanlış üç\n- **Çeldirici Kelime:** Wort1; Wort2; Wort3\n%s"
                   "- **Test:** Boşluk | *Ich sehe heute einen ___ im Park.* | %s | | Cümlede bu kelime gerekir\n"
                   % (w.get("l") or w["w"], w["w"], w.get("s") or w["w"], w.get("t") or "çeviri", first, w["w"]))
    return "\n".join(out)


def entries(text):
    """'### word' blocks of an answer or a file -> [(word, block)]"""
    text = re.sub(r"^```\w*\s*|\s*```$", "", (text or "").strip())
    parts = re.split(r"(?m)^### ", text)
    return [(p.split("\n", 1)[0].strip(), ("### " + p).rstrip()) for p in parts[1:] if p.strip()]


def _value(block, field):
    """What stands behind a field's label: on the label's own line and on the indented lines under it -> [line] without the empty ones and the marks of Markdown"""
    m = re.search(r"(?m)^- \*\*%s:\*\*([^\n]*(?:\n[ \t]+[^\n]*)*)" % re.escape(field), block)
    return [x for x in (line.strip(" \t\r*_") for line in (m.group(1) if m else "").split("\n")) if x]


def problems(block):
    """What a card lacks (the format's rules, in short): the four required fields, the sentence with its translation, 2–5 tests of at least two kinds of the format, one
    with choices, five parts per test line, none of them empty but the wrong answers"""
    got = {f: _value(block, f) for f in FIELDS}
    out = [f for f in FIELDS if not got[f]]
    if len(got[FIELDS[1]]) == 1:
        out.append("no translation under the sentence")
    tests = re.findall(r"(?m)^- \*\*Test:\*\*[ \t]*([^\r\n]*)", block)
    cols = [[c.strip() for c in t.split("|")] for t in tests]
    if len(tests) < 2:
        out.append("fewer than 2 tests")
    elif len(tests) > 5:
        out.append("more than 5 tests")
    elif len({c[0] for c in cols}) < 2:
        out.append("one kind of test only")
    if tests and not any(len(c) >= 4 and c[3] for c in cols):
        out.append("no test with choices")
    if any(len(c) != 5 for c in cols):
        out.append("a test line without 5 parts")
    out += ["an unknown kind of test: %s" % (c[0] or "none") for c in cols if c[0] not in TEST_KINDS]
    out += ["a test line without its %s" % name for c in cols if len(c) == 5 for name, v in (("question", c[1]), ("right answer", c[2]), ("explanation", c[4])) if not v]
    return out


def _key(h):
    return unicodedata.normalize("NFC", h).strip().lower()


def known(path):
    """The headings (cards) already in a card file"""
    return _headings(_bytes(path))


def _headings(data):
    """The headings in a card file's bytes, as written (their capitals tell a German noun after an article, _base)"""
    return {unicodedata.normalize("NFC", m).strip() for m in re.findall(r"(?m)^### (.+)$", data.decode("utf-8", "replace"))}


# a card's identity: its heading without a leading article ("die Spannung" = "Spannung"; "die elektrische Spannung" stays its own).
# The language's own words (kelime-verisi HEAD_WORDS; Gemini 32): an English "die down" keeps its "die". Without the language, every
# language's words, but the German ones only before a capital (a German noun): "die Spannung", not "die down"
_DE = set(HEAD_WORDS["de"])
_ANY = {w for ws in HEAD_WORDS.values() for w in ws}
_PREF = tuple(p for ps in HEAD_PREFIXES.values() for p in ps)


def _base(h, lang=None):
    raw = unicodedata.normalize("NFC", h or "").strip().split()
    w = _key(h).split()
    words = set(HEAD_WORDS.get(lang, ())) if lang else _ANY
    pref = HEAD_PREFIXES.get(lang, ()) if lang else _PREF
    while len(w) > 1 and w[0] in words and (lang or w[0] not in _DE or w[0] in _ANY - _DE or (len(raw) > 1 and raw[1][:1].isupper())):
        w, raw = w[1:], raw[1:]
    if w and pref:
        for p in pref:
            if w[0].startswith(p) and len(w[0]) > len(p):
                w[0] = w[0][len(p):]
                break
    return " ".join(w)


def _have(have, word, lang=None):
    b = _base(word, lang)
    return bool(b) and b in {_base(h, lang) for h in have}


def file_name(title):
    """The card file of a page: "<the page's title, readably shortened>_kelime-kartlari.md" (at most 60 letters, cut at a word;
    letters a file name can't hold removed)"""
    t = unicodedata.normalize("NFC", title or "").strip()
    t = re.sub(r"[/\\:*?\"<>|\x00-\x1f]+", " ", t)
    t = re.sub(r"\s+", " ", t).strip(" .-_")
    if len(t) > 60:
        t = t[:61].rsplit(" ", 1)[0] if " " in t[:61] else t[:60]
        t = t.rstrip(" .,;:-_–—")
    return (t or "Word cards") + "_kelime-kartlari.md"


def section(title, blocks, day=None):
    """A dated section: "## <date> — <page title>" and the cards"""
    return "\n\n## %s — %s\n\n%s\n" % (day or datetime.date.today().isoformat(), title or "Word cards", "\n\n".join(blocks))


def reader_check(text):
    """The Kelime Kartı reader on a text (when it and Node.js are on this Mac): its problem lines, [] when it reads cleanly,
    None when it can't be run"""
    node = next((p for p in ("/opt/homebrew/bin/node", "/usr/local/bin/node", shutil.which("node") or "") if p and os.path.exists(p)), None)
    if not node or not os.path.isfile(READER):
        return None
    d = tempfile.mkdtemp(prefix="word-cards-")
    try:
        f = os.path.join(d, "check.md")
        open(f, "w", encoding="utf-8").write(text)
        r = subprocess.run([node, READER, f], capture_output=True, text=True, timeout=60)
        if not r.returncode:
            return []
        # a reader that fails says why: its problem lines, else its error output; an exit without either is still a failure
        lines = [l.strip() for l in r.stdout.splitlines()[1:] if l.strip()]
        return lines or [l.strip() for l in r.stderr.splitlines() if l.strip()][:5] or ["the reader exited with %d" % r.returncode]
    finally:
        shutil.rmtree(d, ignore_errors=True)


def _bytes(path):
    """The file as it is (b"" when there is none)"""
    try:
        with open(path, "rb") as f:
            return f.read()
    except FileNotFoundError:
        return b""


@contextlib.contextmanager
def _alone(folder):
    """One run of this module at a time adds cards in the folder (a lock on the folder itself: no file is left; a disk without locks has none)"""
    fd = os.open(folder, os.O_RDONLY) if fcntl else None
    try:
        if fcntl:
            with contextlib.suppress(OSError):
                fcntl.flock(fd, fcntl.LOCK_EX)
        yield
    finally:
        if fcntl:
            os.close(fd)


class _Changed(Exception):
    pass


def append(path, title, blocks):
    """Appends the cards as one dated section, without a look at the cards already there (_add) -> path"""
    _add(path, title, [((), None, b) for b in blocks])
    return path


def _add(path, title, cards):
    """Appends the cards [(the card's names, its language or None, its block)] as one dated section (the folder is made when missing) -> [True when added, else the card
    is in the file already]. Whether it is there is asked of the file as it stands at the moment of writing: another run may have added it while this one waited for its
    engine. The section is added whole or not at all, and what stands in the file stays byte for byte; the section takes the file's line ends. A file another program
    changes meanwhile is read again, never written over"""
    folder = os.path.dirname(os.path.realpath(path))
    os.makedirs(folder, exist_ok=True)
    with _alone(folder):
        for _ in range(5):
            old = _bytes(path)
            have = _headings(old)
            new_ones = [not any(_have(have, n, lang) for n in names if n) for names, lang, _ in cards]
            if not any(new_ones):
                return new_ones
            new = ("" if old else "# %s" % (title or "Word cards")) + section(title, [c[2] for c, yes in zip(cards, new_ones) if yes])
            if b"\r\n" in old and old.count(b"\n") == old.count(b"\r\n"):
                new = new.replace("\n", "\r\n")
            try:
                with whole(path) as tmp:
                    with open(tmp, "wb") as f:
                        f.write(old + new.encode("utf-8"))
                        f.flush()
                        os.fsync(f.fileno())           # the slow part comes before the last look at the file
                    if _bytes(path) != old:
                        raise _Changed
                return new_ones
            except _Changed:
                continue
    raise OSError("%s is being changed by another program; no cards were added" % path)


def add_blocks(text, path, title):
    """Cards written by an agent (the producer): each is checked; the cards already in the file are skipped; the section is read
    back with the Kelime Kartı reader; nothing is written when a card fails.
    -> {"added", "skipped", "file", "problems"}"""
    have, got = known(path), entries(text)
    res = {"added": [], "skipped": [], "file": path, "problems": []}
    if not got:
        res["problems"].append("no cards (### headings) in the text")
        return res
    keep = []
    for w, b in got:
        if _have(have, w) or _base(w) in {_base(x) for x, _ in keep}:   # the same card twice in one batch too (Gemini 32)
            res["skipped"].append(w)
        else:
            keep.append((w, b))
    res["problems"] = ["%s: %s" % (w, ", ".join(p)) for w, b in keep for p in [problems(b)] if p]
    if res["problems"] or not keep:
        return res
    rc = reader_check(section(title, [b for _, b in keep]).strip() + "\n")
    if rc:
        res["problems"] = ["reader: " + x for x in rc[:10]]
        return res
    for (w, _), new in zip(keep, _add(path, title, [((w,), None, b) for w, b in keep])):
        res["added" if new else "skipped"].append(w)
    return res


def write(req, ask=None, emit=lambda e: None):
    """Cards written by an AI engine. req: {"file": card file, "title", "native", "engines": [names], "items": [{"w", "lang", "k"?,
    "l"?, "s", "t", "m"?}]}; ask(name, prompt) -> reply ("mock": the test engine). One request per text language, the next engine
    when an answer misses a card or breaks a rule; every card of the run in one dated section.
    -> {"added", "skipped", "file", "problems", "engine"}"""
    path = os.path.expanduser(req["file"])
    have = known(path)
    res = {"added": [], "skipped": [], "file": path, "problems": [], "engine": None}
    by = {}
    for w in req.get("items") or req.get("words") or []:
        k = (w.get("w") or "").strip()
        if not k:
            continue
        lang = (w.get("lang") or req.get("lang") or "").lower()[:2]
        if _have(have, k, lang) or (w.get("l") and _have(have, w["l"], lang)):
            res["skipped"].append(k)
        elif k.lower() not in {x["w"].lower() for x in by.get(lang, [])}:
            by.setdefault(lang, []).append({x: w[x] for x in ("w", "k", "l", "s", "t", "m") if w.get(x)})
    blocks, failed = [], []
    for lang, items in by.items():
        native = req.get("native") or "tr"
        native = native.get(lang, "tr") if isinstance(native, dict) else native
        tried = []                                     # this language's problems: kept only when a card stays unwritten
        pending = list(items)                          # the cards no engine has written yet: the next engine is asked for these
        for name in [e for e in req.get("engines") or [] if e != "apple"]:
            if not pending:
                break
            try:
                text = mock(pending) if name == "mock" else ask(name, prompt(lang, native, pending))
            except Exception as e:                     # an engine that fails: the next one
                tried.append(("%s: %s" % (name, e))[:200]); continue
            got = entries(text)
            bad = ["%s: %s" % (w, ", ".join(p)) for w, b in got for p in [problems(b)] if p]
            if not got or bad:
                tried += bad or ["%s: no cards" % name]; continue
            # each card answers one asked item (its heading = the item's word or dictionary form); extra and repeated ones are left out
            want = {}
            for it in pending:
                for f in (it.get("l"), it["w"]):
                    if f:
                        want.setdefault(_base(f), it)
            mine, done = [], set()
            for w, b in got:
                it = want.get(_base(w))
                if it is None or id(it) in done:
                    tried.append("%s: %s was not asked for or came twice" % (name, w)); continue
                done.add(id(it)); mine.append((w, b, (w, it["w"], it.get("l")), lang))
            if not mine:
                continue
            rc = reader_check(section(req.get("title"), [m[1] for m in mine]).strip() + "\n")
            if rc:
                tried += ["reader: " + x for x in rc[:10]]; continue
            blocks += mine; res["engine"] = res["engine"] or name
            pending = [it for it in pending if id(it) not in done]
            emit({"event": "cards", "lang": lang, "engine": name, "n": len(mine)})
        if pending:
            failed += tried + ["%s: no card for %s" % (lang, ", ".join(it["w"] for it in pending))]
            emit({"event": "warning", "code": "cards_failed", "lang": lang})
    if blocks:
        for (w, *_), new in zip(blocks, _add(path, req.get("title"), [(names, lang, b) for _, b, names, lang in blocks])):
            res["added" if new else "skipped"].append(w)
    res["problems"] = failed
    return res
