# word_cards.py - words picked on a reading page (Look Up Words > Add to Word Cards) become entries of the user's word list,
# the list the Kelime Kartı tool reads (~/Agent-Works/26_Kelime-Karti; format: dil-koclugu skill,
# references/kelime-listesi-bicimi.md). An AI engine writes each entry (meaning, the sentence from the page with its
# translation, short note, synonyms, distractors, 2–5 tests); the entries are checked (every field, at least two tests of two
# kinds, one with choices) and, when the Kelime Kartı reader is on this Mac, read back with it; then they are appended to the
# list under "## <date> — <page title>". A word already in the list is skipped. A malformed answer changes nothing.
#   python3 word_cards.py <request.json>  -> JSON {"added": [...], "skipped": [...], "file": path, "problems": [...]}
#   request: {"file": list.md, "lang": "de", "native": "tr", "title": page title, "engines": [...], "words": [{"w", "s", "t"}]}
import datetime, json, os, re, subprocess, sys, tempfile

import translate_engines as E
from translation_check import _ask

FIELDS = ["Anlam", "Cümle içinde kullanımı", "Çeldirici Anlam", "Çeldirici Kelime"]
FORMAT = os.path.expanduser("~/.agent-skills/dil-koclugu/references/kelime-listesi-bicimi.md")
READER = os.path.expanduser("~/Agent-Works/26_Kelime-Karti/web/parse.js")
RULES = """Each entry, exactly in this Markdown form (labels in Turkish, as written here):
### <the word in its dictionary form; nouns with their article, e.g. "der Termin">
- **Anlam:** <meaning in {native}>
- **Cümle içinde kullanımı:** *<the sentence from the page>*
  *<that sentence in {native}>*
- **Kısa açıklama:** <one short note: register, plural, typical use>
- **Eş anlamlı:** <synonyms; separated by ;> (leave the line out if none)
- **Zıt anlamlı:** <antonyms; separated by ;> (leave the line out if none)
- **Çeldirici Anlam:** <three wrong but confusable meanings in {native}; separated by ;>
- **Çeldirici Kelime:** <three confusable words in {lang}; separated by ;>
- **Test:** <kind> | <question> | <right answer(s); separated by ;> | <wrong answers; separated by ; — empty for a written answer> | <explanation of the right and the wrong answers>
2 to 5 Test lines per word, of at least two different kinds, at least one with wrong answers (choices), at most one "Boşluk".
Kinds (write them exactly): Eş anlamlı, Zıt anlamlı, Cümlede yerine, Cümlede kullanılamaz, Boşluk, Karışan kelimeler,
Edat / kalıp, Artikel, Çoğul, Çekim, Hata bul, Üslup. A gap question is a full sentence that does not show the word.
Distractors are of the same word class and really confusable, never also correct."""


def prompt(req, words):
    native, lang = E.LANG_NAME.get(req.get("native", "tr"), "Turkish"), E.LANG_NAME.get(req["lang"], req["lang"])
    fmt = ""
    if os.path.isfile(FORMAT):                    # the full format, when the skill is on this Mac
        fmt = "\nThe full format description:\n" + open(FORMAT, encoding="utf-8").read()[:12000]
    return ("This is a vocabulary task. Do not run commands or read files.\n"
            f"Write one word-card entry for each {lang} word below, for a learner whose language is {native}. "
            "\"s\" is the sentence of the reading page the word was picked from, \"t\" its translation; use them for the "
            "meaning in this context and as the example sentence.\n" + RULES.format(native=native, lang=lang) + fmt +
            "\nReply only with the entries, one after another, nothing else.\n"
            + json.dumps({"words": words}, ensure_ascii=False))


def mock(req, words):
    """Test engine: a complete entry per word (OKUMA_MOCK_CARDS=badjson: prose only)"""
    if os.environ.get("OKUMA_MOCK_CARDS") == "badjson":
        return "Sorry, I can't."
    out = []
    for w in words:
        out.append("### %s\n- **Anlam:** anlam (%s)\n- **Cümle içinde kullanımı:** *%s*\n  *%s*\n- **Kısa açıklama:** kısa not\n"
                   "- **Çeldirici Anlam:** yanlış bir; yanlış iki; yanlış üç\n- **Çeldirici Kelime:** Wort1; Wort2; Wort3\n"
                   "- **Test:** Eş anlamlı | „%s“ kelimesine en yakın olan hangisi? | gleich | anders; fremd; neu | gleich aynı anlamdadır\n"
                   "- **Test:** Boşluk | *Ich sehe heute einen ___ im Park.* | %s | | Cümlede bu kelime gerekir\n"
                   % (w["w"], w["w"], w.get("s") or w["w"], w.get("t") or "", w["w"], w["w"]))
    return "\n".join(out)


def entries(text):
    """'### word' blocks of an answer -> [(word, block)]"""
    text = re.sub(r"^```\w*\s*|\s*```$", "", (text or "").strip())
    parts = re.split(r"(?m)^### ", text)
    return [(p.split("\n", 1)[0].strip(), ("### " + p).rstrip()) for p in parts[1:] if p.strip()]


def problems(block):
    """What an entry lacks (the Kelime Kartı reader's own checks, in short)"""
    out = [f for f in FIELDS if not re.search(r"(?m)^- \*\*%s:\*\*\s*\S" % re.escape(f), block)]
    tests = re.findall(r"(?m)^- \*\*Test:\*\*\s*(.+)$", block)
    cols = [t.split("|") for t in tests]
    if len(tests) < 2:
        out.append("fewer than 2 tests")
    elif len({c[0].strip() for c in cols}) < 2:
        out.append("one kind of test only")
    if tests and not any(len(c) >= 4 and c[3].strip() for c in cols):
        out.append("no test with choices")
    if any(len(c) != 5 for c in cols):
        out.append("a test line without 5 parts")
    return out


def known(path):
    if not os.path.isfile(path):
        return set()
    return {m.strip().lower() for m in re.findall(r"(?m)^### (.+)$", open(path, encoding="utf-8").read())}


def reader_check(text):
    """The Kelime Kartı reader on the new section (when it is on this Mac): its problem lines, [] when it reads cleanly"""
    node = next((p for p in ("/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node") if os.path.exists(p)), None)
    if not node or not os.path.isfile(READER):
        return None
    d = tempfile.mkdtemp(prefix="cards-")
    f = os.path.join(d, "check.md")
    try:
        open(f, "w", encoding="utf-8").write(text)
        r = subprocess.run([node, READER, f], capture_output=True, text=True, timeout=60)
        return [l.strip() for l in r.stdout.splitlines()[1:] if l.strip()] if r.returncode else []
    finally:
        subprocess.run(["/bin/rm", "-r", d])


def add(req, emit=lambda e: None):
    path = os.path.expanduser(req["file"])
    have = known(path)
    words, skipped = [], []
    for w in req.get("words", []):
        k = (w.get("w") or "").strip()
        if not k:
            continue
        if k.lower() in have or any(h.split()[-1] == k.lower() for h in have if h):
            skipped.append(k)
        elif k.lower() not in {x["w"].lower() for x in words}:
            words.append({"w": k, "s": w.get("s", ""), "t": w.get("t", "")})
    res = {"added": [], "skipped": skipped, "file": path, "problems": [], "engine": None}
    if not words:
        return res
    last = []
    for name in [e for e in req.get("engines", []) if e != "apple"]:
        try:
            text = mock(req, words) if name == "mock" else _ask(name, prompt(req, words), req.get("claude_host"))
        except (E.EngineError, OSError) as e:
            res["problems"].append(("%s: %s" % (name, e))[:200]); continue
        got = entries(text) or []
        bad = {w: problems(b) for w, b in got if problems(b)}
        if not got or bad:
            last = ["%s: %s" % (w, ", ".join(p)) for w, p in bad.items()] or ["%s: no entries" % name]
            res["problems"] += last; continue
        section = "\n\n## %s — %s\n\n%s\n" % (datetime.date.today().isoformat(), req.get("title") or "Bilingual Reader",
                                             "\n\n".join(b for _, b in got))
        rc = reader_check(section.strip() + "\n")
        if rc:
            res["problems"] += ["reader: " + x for x in rc[:10]]; continue
        os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        with open(path, "a", encoding="utf-8") as f:
            f.write(section)
        res.update(added=[w for w, _ in got], engine=name, problems=[])
        return res
    return res


if __name__ == "__main__":
    print(json.dumps(add(json.load(open(sys.argv[1], encoding="utf-8"))), ensure_ascii=False))
