# levels.py - level lists (the words a learner at a CEFR level already knows) and the filter that leaves them out of a page's
# words after the producer: a word whose dictionary form a list puts below the word level of its text language is dropped and
# the next candidate takes its place (no engine is asked again). Terms and abbreviations are never filtered.
#   filter_levels(data, level=None, segments=None) -> (data, report)      the data changed in place
#   status() / download(ids, emit) / add_files(paths, emit) / remove(ids)  the lists a user fetches (Bilingual Reader > Components)
# The lists: assets/levels/sources.json (source, levels, address, licence). A list that may be passed on ships with the module
# (assets/levels/<lang>/<id>.tsv); the others are fetched from their publisher for the user's own use and kept in USER_DIR, which
# is read first. README.md "Level lists".
import datetime, hashlib, html, json, os, pathlib, re, shutil, subprocess, sys, tempfile, urllib.request, zipfile

from .rules import kind_of, level_of

LEVELS = ("A1", "A2", "B1", "B2", "C1", "C2")
ASSETS = pathlib.Path(__file__).resolve().parents[2] / "assets" / "levels"
# One place per Mac for the lists a user fetched (every tool that uses the module reads it): WORD_LEVELS_DIR overrides it (tests)
USER_DIR = pathlib.Path(os.environ.get("WORD_LEVELS_DIR") or
                        os.path.join(os.path.expanduser("~"), "Library", "Application Support", "word-meanings", "levels"))
UA = {"User-Agent": "word-meanings-levels"}
TOOL_DIRS = ("/opt/homebrew/bin", "/usr/local/bin")


def sources():
    """{id: source} from assets/levels/sources.json, in its order"""
    with open(ASSETS / "sources.json", encoding="utf-8") as f:
        return json.load(f)


def _rank(level):
    return LEVELS.index(level) if level in LEVELS else None


# ---------------------------------------------------------------- reading the lists

def _read_tsv(path):
    """{form: level} and the header of one list file (form <tab> level <tab> pos; '#' lines: the header as JSON)"""
    out, head = {}, {}
    with open(path, encoding="utf-8") as f:
        for line in f:
            if line.startswith("#"):
                try:
                    head = json.loads(line[1:])
                except ValueError:
                    pass
                continue
            p = line.rstrip("\n").split("\t")
            if len(p) >= 2 and p[0] and p[1] in LEVELS:
                if p[0] not in out or _rank(p[1]) < _rank(out[p[0]]):
                    out[p[0]] = p[1]
    return out, head


def list_files(lang):
    """[(source id, path)] of a language: the user's folder first, then the module's own; one file per source"""
    seen, out = set(), []
    for base in (USER_DIR, ASSETS):
        d = base / lang
        for p in sorted(d.glob("*.tsv")) if d.is_dir() else []:
            if p.stem not in seen:
                seen.add(p.stem); out.append((p.stem, p))
    return out


_CACHE = {}


def table(lang):
    """{form: (level, source id)} of every list of a language, the lowest level when several lists have a form; cached by the
    files' times"""
    files = list_files(lang)
    key = tuple((s, str(p), p.stat().st_mtime_ns) for s, p in files)
    if _CACHE.get(lang, (None,))[0] != key:
        t = {}
        for sid, p in files:
            for form, lv in _read_tsv(p)[0].items():
                if form not in t or _rank(lv) < _rank(t[form][0]):
                    t[form] = (lv, sid)
        _CACHE[lang] = (key, t)
    return _CACHE[lang][1]


# ---------------------------------------------------------------- the dictionary forms of an entry

_LEMMA = None
ARTICLES = {"de": ("der ", "die ", "das ", "sich "), "en": ("to ",), "nl": ("de ", "het ", "zich "), "es": ("el ", "la ", "los ", "las ")}


def lemmatize(word, lang):
    """simplemma's dictionary form (vendored, offline), or the word when the language has no data"""
    global _LEMMA
    if _LEMMA is None:
        here = os.path.join(os.path.dirname(os.path.abspath(__file__)), "_vendor")
        if here not in sys.path:
            sys.path.insert(0, here)
        import simplemma
        _LEMMA = simplemma
    try:
        return _LEMMA.lemmatize(word, lang=lang)
    except (ValueError, KeyError):
        return word


def forms(e, lang):
    """The forms looked up for a word entry: its dictionary form ("l", without the article), the form in the text ("w") and
    simplemma's dictionary form of both (führenden → führend → führen, decays → decay); a phrase only as a whole"""
    out = []
    for t in (e.get("l"), e.get("w")):
        t = (t or "").strip()
        for a in ARTICLES.get(lang, ()):
            if t.lower().startswith(a) and len(t) > len(a):
                t = t[len(a):]
        if not t:
            continue
        out.append(t.lower())
        if " " not in t:
            out.append(lemmatize(t, lang).lower())
    return list(dict.fromkeys(out))


def lookup(e, lang):
    """(level, source id, form) of the lowest level any list gives a form of the entry, or None"""
    t, best = table(lang), None
    for f in forms(e, lang):
        hit = t.get(f)
        if hit and (best is None or _rank(hit[0]) < _rank(best[0])):
            best = (hit[0], hit[1], f)
    return best


# ---------------------------------------------------------------- the filter

def filter_levels(data, level=None, segments=None):
    """Drops the words (never terms or abbreviations) whose dictionary form a level list puts below the word level of their
    text language, from the marked entries ("items") and the candidates ("more"); each dropped marked word is replaced by the
    next candidate of its text language (r, then document order), so the number shown stays unless the candidates run out.
    level: one level, {lang: level} ("*" for the rest), or None: the data's own "level". segments: [{"key", "lang"}] give each
    segment's language; without them a key's "@xx" suffix, else the data's only text language, else "src".
    -> (data changed in place, report {"level", "langs": {lang: {"lists", "marked", "dropped": [...], "added": [...], "shown"}},
    "no_list": [langs with a level but no list]})"""
    level = level if level is not None else data.get("level")
    seg_lang = {s["key"]: s.get("lang") for s in segments or [] if isinstance(s, dict) and s.get("key")}
    tls = data.get("text_langs") or []
    default = tls[0] if len(tls) == 1 else (data.get("src") or "")

    def lang_of(k):
        return seg_lang.get(k) or (k.rsplit("@", 1)[1] if "@" in k else default)

    order = {k: i for i, k in enumerate(list(seg_lang) or list(data.get("h") or {}) or
                                        list(dict.fromkeys(list(data.get("items") or {}) + list(data.get("more") or {}))))}
    report = {"level": level, "langs": {}, "no_list": []}
    items, more = data.get("items") or {}, data.get("more") or {}
    langs = list(dict.fromkeys(lang_of(k) for g in (items, more) for k, v in g.items() if any(kind_of(e) == "word" for e in v)))
    for lang in langs:
        lv = level_of(level, lang)
        if not lv:
            continue
        lists = [s for s, _ in list_files(lang)]
        if not lists:
            report["no_list"].append(lang)
            continue
        rep = report["langs"][lang] = {"level": lv, "lists": lists, "marked": 0, "dropped": [], "added": [], "shown": 0}
        below = _rank(lv)
        for g, name in ((items, "items"), (more, "more")):
            for k in list(g):
                if lang_of(k) != lang:
                    continue
                keep = []
                for e in g[k]:
                    hit = lookup(e, lang) if kind_of(e) == "word" else None
                    if name == "items" and kind_of(e) == "word":
                        rep["marked"] += 1
                    if hit and _rank(hit[0]) < below:
                        rep["dropped"].append({"w": e["w"], "form": hit[2], "level": hit[0], "list": hit[1], "from": name, "key": k})
                    else:
                        keep.append(e)
                g[k] = keep
        need = sum(1 for d in rep["dropped"] if d["from"] == "items")
        cands = sorted(((k, j, e) for k, v in more.items() if lang_of(k) == lang for j, e in enumerate(v) if kind_of(e) == "word"),
                       key=lambda x: (-(x[2].get("r") or 0), order.get(x[0], 1e9), x[1]))[:need]
        for k, _, e in cands:
            more[k] = [x for x in more[k] if x is not e]
            items.setdefault(k, []).append(e)
            rep["added"].append({"w": e["w"], "key": k, "r": e.get("r")})
        rep["shown"] = rep["marked"] - need + len(cands)
    srt = lambda g: {k: g[k] for k in sorted(g, key=lambda k: order.get(k, 1e9)) if g[k]}
    if "items" in data or items:
        data["items"] = srt(items)
    if "more" in data or more:
        data["more"] = srt(more)
    return data, report


def format_report(report):
    """One line per text language and per dropped or added word, for a log or the command line"""
    out = []
    for lang, r in report["langs"].items():
        out.append("%s (%s, lists %s): %d marked words, %d dropped, %d added from the candidates, %d shown" % (
            lang, r["level"], ", ".join(r["lists"]), r["marked"], len(r["dropped"]), len(r["added"]), r["shown"]))
        out += ["  dropped %s (%s %s in %s%s)" % (d["w"], d["form"], d["level"], d["list"], ", a candidate" if d["from"] == "more" else "")
                for d in r["dropped"]]
        out += ["  added %s" % a["w"] for a in r["added"]]
    out += ["%s: no level list, nothing dropped" % l for l in report["no_list"]]
    return "\n".join(out)


# ---------------------------------------------------------------- making a list file from the publisher's file

def tool(name, tools=None):
    """pdftotext, pdftohtml (Poppler): the host's path, else Homebrew, else the PATH"""
    if tools and tools.get(name):
        return tools[name]
    for d in TOOL_DIRS:
        p = os.path.join(d, name)
        if os.access(p, os.X_OK):
            return p
    return shutil.which(name)


def _run(args):
    r = subprocess.run(args, capture_output=True, text=True, timeout=120)
    if r.returncode:
        raise RuntimeError("%s: %s" % (os.path.basename(args[0]), (r.stderr.strip().splitlines() or ["failed"])[-1]))
    return r.stdout


def _first_text(path, tools):
    if str(path).lower().endswith(".pdf"):
        return _run([tool("pdftotext", tools) or "pdftotext", "-l", "1", str(path), "-"])
    return ""


def identify(path, tools=None):
    """(source id, part) of a publisher's file by its content: ("cefrj", "all"), ("oxford", "3000"|"5000"), ("goethe", "A1"|"A2"|"B1"); None"""
    p = str(path)
    if p.lower().endswith((".xlsx", ".zip")):
        try:
            names = zipfile.ZipFile(p).namelist()
        except zipfile.BadZipFile:
            return None
        if any(n.startswith("CEFR-J") for n in names) or ("xl/workbook.xml" in names and "CEFR-J" in os.path.basename(p)):
            return ("cefrj", "all")
        return None
    t = " ".join(_first_text(p, tools).split()).upper()
    if "THE OXFORD 5000" in t and "BY CEFR LEVEL" in t:          # its first page names the 3000 too
        return ("oxford", "5000")
    if "THE OXFORD 3000" in t and "BY CEFR LEVEL" in t:
        return ("oxford", "3000")
    if "WORTLISTE" in t:
        for part, marks in (("A1", ("START DEUTSCH 1", "ZERTIFIKAT A1")), ("A2", ("ZERTIFIKAT A2",)), ("B1", ("ZERTIFIKAT B1",))):
            if any(m in t for m in marks):
                return ("goethe", part)
    return None


def _xlsx_rows(path, sheet):
    """Rows of one sheet of an .xlsx (or the .xlsx inside a .zip) as lists of strings; standard library only"""
    z = zipfile.ZipFile(path)
    inner = next((n for n in z.namelist() if n.lower().endswith(".xlsx")), None)
    if inner:
        import io
        z = zipfile.ZipFile(io.BytesIO(z.read(inner)))
    wb = z.read("xl/workbook.xml").decode()
    rels = z.read("xl/_rels/workbook.xml.rels").decode()
    rid = re.search(r'<sheet [^>]*name="%s"[^>]*r:id="([^"]+)"' % re.escape(sheet), wb).group(1)
    target = re.search(r'<Relationship [^>]*Id="%s"[^>]*Target="([^"]+)"' % rid, rels) or \
        re.search(r'<Relationship [^>]*Target="([^"]+)"[^>]*Id="%s"' % rid, rels)
    strs = [html.unescape(re.sub(r"<[^>]+>", "", m)) for m in re.findall(r"<si>(.*?)</si>", z.read("xl/sharedStrings.xml").decode(), re.S)]
    rows = []
    for r in re.findall(r"<row [^>]*>(.*?)</row>", z.read("xl/" + target.group(1).lstrip("/").replace("xl/", "")).decode(), re.S):
        cells = {}
        for col, attrs, v in re.findall(r'<c r="([A-Z]+)\d+"([^>]*)>(?:<f>.*?</f>)?<v>(.*?)</v>', r):
            cells[col] = strs[int(v)] if 't="s"' in attrs else html.unescape(v)
        rows.append([cells.get(c, "") for c in "ABC"])
    return rows


def convert_cefrj(path):
    """CEFR-J Wordlist (the .xlsx or its .zip): sheet ALL_sep, headword / pos / CEFR"""
    rows = []
    for w, pos, lv in _xlsx_rows(path, "ALL_sep")[1:]:
        w = w.strip()
        if w and lv in LEVELS:
            rows.append((w.lower(), lv, pos))
    return rows


OX_POS = r"(?:n|v|adj|adv|prep|conj|det|pron|exclam|number|modal v|auxiliary v|linking v|indefinite article|definite article|infinitive marker|ordinal number)\.?"
OX_ENTRY = re.compile(r"^(?P<w>.+?)\s+(?P<p>" + OX_POS + r"(?:\s*[,/]\s*" + OX_POS + r")*)\s*$")


def convert_oxford(path, tools=None):
    """The Oxford 3000 / 5000 by CEFR level (PDF): a level heading (A1 … C1) on its own line, then "headword pos., pos." lines;
    a headword may carry a homograph number and a gloss in parentheses (second1 (next after the first)); a line ending in "," or
    "/" goes on in the next line"""
    text = _run([tool("pdftotext", tools) or "pdftotext", str(path), "-"])
    rows, lv, carry = [], None, ""
    for line in text.replace("\f", "\n").splitlines():
        s = (carry + " " + line.strip()).strip() if carry else line.strip()
        carry = ""
        if not s:
            continue
        if re.fullmatch(r"[ABC][12]", s):
            lv = s
            continue
        if s.endswith((",", "/")):
            carry = s
            continue
        m = OX_ENTRY.match(s)
        if not (m and lv):
            continue
        head = re.sub(r"\([^)]*\)", " ", m.group("w"))
        for w in head.split(","):
            w = re.sub(r"(?<=[a-z])\d+\b", "", w).strip()
            if w and not re.search(r"\d", w):
                rows.append((" ".join(w.lower().split()), lv, m.group("p")))
    return rows


def _pdf_lines(path, tools):
    """[(page width, page height, [(y, [(x, run text)])])] of a PDF: its text lines split into runs (words with less than 6 pt
    between them) with each run's left edge, from pdftotext -bbox-layout (Poppler). A line may run from the headword column into
    the example column; the gap between the columns ends the run"""
    x = _run([tool("pdftotext", tools) or "pdftotext", "-bbox-layout", str(path), "-"])
    pages = []
    for m in re.finditer(r'<page width="([\d.]+)" height="([\d.]+)">(.*?)</page>', x, re.S):
        lines = []
        for ln in re.finditer(r'<line xMin="[\d.]+" yMin="([\d.]+)"[^>]*>(.*?)</line>', m.group(3), re.S):
            runs, end = [], None
            for x0, x1, t in re.findall(r'<word xMin="([\d.]+)" yMin="[\d.]+" xMax="([\d.]+)"[^>]*>(.*?)</word>', ln.group(2), re.S):
                x0, x1, t = float(x0), float(x1), html.unescape(t)
                if end is not None and x0 - end < 6:
                    runs[-1] = (runs[-1][0], runs[-1][1] + " " + t)
                else:
                    runs.append((x0, t))
                end = x1
            if runs:
                lines.append((float(ln.group(1)), runs))
        pages.append((float(m.group(1)), float(m.group(2)), lines))
    return pages


def _columns(pages):
    """The word list's columns: [(headword left, example left)] per half of the page, from where its runs start (the headword
    column is the leftmost frequent start of a half, the example column the next frequent start right of it)"""
    if not pages:
        return []
    w = pages[0][0]
    cols = []
    for lo, hi in ((0, w / 2), (w / 2, w)):
        hist = {}
        for _, _, lines in pages:
            for _, runs in lines:
                for x0, _ in runs:
                    if lo <= x0 < hi:
                        hist[int(x0) // 8 * 8] = hist.get(int(x0) // 8 * 8, 0) + 1
        if sum(hist.values()) < 200:
            continue
        top = max(hist.values()) * 0.15
        big = sorted(b for b, n in hist.items() if n >= top)
        ex = next((b for b in big if b >= big[0] + w * 0.045), None)
        if ex is not None:
            cols.append((big[0], ex))
    return cols


GOETHE_SKIP = {"der", "die", "das", "sich", "hat", "ist", "hat/ist", "jemand", "jemandem", "jemanden", "etwas", "pl.", "sg."}


def _goethe_forms(text):
    """The words of a headword chunk: "besorgen, besorgt, besorgte, hat besorgt" → besorgen, besorgt, besorgte; "die Bitte, -n"
    → bitte; "wie viel(e)" → wie viel, viel, wie viele, viele; cross-references (→ …), region marks ((D), (A, CH)) and pieces of
    more than three words (an example sentence beside a short headword) left out"""
    text = text.split("→")[0]
    if len(text.split()) >= 3 and re.search(r"[.?!]\s*$", text):  # an example sentence that starts in the headword column
        return []
    text = re.sub(r"\((?:[A-Z]{1,2}(?:\s*,\s*[A-Z]{1,2})*|Pl\.|Sg\.|sich|[a-z]{3,}[^)]*)\)", " ", text)   # (D), (A, CH), (Pl.), (sich)
    variants = [text]
    if re.search(r"\w\((\w+)\)", text):                    # viel(e): with and without the letters in parentheses
        variants = [re.sub(r"(\w)\((\w+)\)", r"\1", text), re.sub(r"(\w)\((\w+)\)", r"\1\2", text)]
    out = []
    for v in variants:
        for piece in re.split(r"[,/;=…]|\s-\s", v):
            words = [x for x in piece.split() if not re.match(r"^[-–¨“\"'(]", x)]
            words = [x.strip(".:()'\"") for x in words]
            while words and words[0].lower() in GOETHE_SKIP:
                words = words[1:]
            words = [x for x in words if x]
            if not words or len(words) > 3:                    # a headword has at most three words (sich etwas gefallen lassen)
                continue
            if all(re.fullmatch(r"[^\W\d_][\w\-]*", x) for x in words):
                if len(words) > 1:
                    out.append(" ".join(words).lower())
                out += [x.lower().rstrip("-") for x in words if len(x.rstrip("-")) >= 2 and x.lower() not in GOETHE_SKIP]
    return out


def convert_goethe(path, level, tools=None):
    """A Goethe-Zertifikat Wortliste (A1, A2, B1; PDF): the alphabetical list's pages have one or two columns, each a headword
    column and an example column; every word of the headword column is taken (the dictionary form and the forms given with it)"""
    pages = _pdf_lines(path, tools)
    cols = _columns(pages)
    rows = []
    for w, h, lines in pages:
        for head, ex in cols:
            heads, n_ex = [], 0
            for y, runs in lines:
                if not 40 < y < h - 50:                            # running head and foot
                    continue
                hw = [t for x, t in runs if head - 4 <= x < ex - 2]
                n_ex += any(ex - 2 <= x < ex + 30 for x, _ in runs)
                if hw:
                    heads.append((y, " ".join(hw)))
            if len(heads) < 15 or n_ex < 15:                   # not a page of the alphabetical list (contents, word groups, notes)
                continue
            heads.sort()
            gaps = sorted(b[0] - a[0] for a, b in zip(heads, heads[1:]) if b[0] - a[0] > 1)
            line = gaps[len(gaps) // 4] if gaps else 0             # the line spacing inside an entry
            for i, (y, s) in enumerate(heads):
                forms_ = _goethe_forms(s)
                nxt = heads[i + 1] if i + 1 < len(heads) else None
                if s.endswith("-") and nxt and nxt[0] - y <= line * 1.2 and nxt[1][:1].islower():
                    stem = re.findall(r"[^\W\d_]+-$", s)
                    if stem:                                       # a word broken at the line's end (verwen- det)
                        forms_.append((stem[-1][:-1] + nxt[1].split()[0]).lower().strip(",."))
                rows += [(f, level, "") for f in forms_]
    return rows


def write_list(sid, rows, inputs, dest=None):
    """Writes <dest>/<lang>/<sid>.tsv (lowest level per form) with its header; checks it first (check_list). -> path"""
    src = sources()[sid]
    best = {}
    for f, lv, pos in rows:
        if f not in best or _rank(lv) < _rank(best[f][0]):
            best[f] = (lv, pos)
    problems = check_list(sid, {f: v[0] for f, v in best.items()})
    if problems:
        raise ValueError("the %s file looks different from the expected one (%s); its layout may have changed" % (src["name"], "; ".join(problems)))
    d = pathlib.Path(dest or USER_DIR) / src["lang"]
    d.mkdir(parents=True, exist_ok=True)
    head = {"id": sid, "name": src["name"], "version": src.get("version", ""), "lang": src["lang"], "forms": len(best),
            "levels": {lv: sum(1 for v in best.values() if v[0] == lv) for lv in LEVELS if any(v[0] == lv for v in best.values())},
            "made": datetime.date.today().isoformat(), "from": inputs, "licence": src.get("licence", "")}
    tmp = d / (sid + ".tsv.part")
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("# " + json.dumps(head, ensure_ascii=False) + "\n")
        for form in sorted(best):
            f.write("%s\t%s\t%s\n" % (form, best[form][0], best[form][1]))
    os.replace(tmp, d / (sid + ".tsv"))
    _CACHE.pop(src["lang"], None)
    return d / (sid + ".tsv")


def check_list(sid, table_):
    """Sanity checks of a converted list (sources.json "check"): the number of forms and words at most at a known level"""
    c = sources()[sid].get("check") or {}
    out = []
    lo, hi = c.get("forms", [1, 10 ** 7])
    if not lo <= len(table_) <= hi:
        out.append("%d forms, expected %d–%d" % (len(table_), lo, hi))
    for w, lv in (c.get("words") or {}).items():
        got = table_.get(w)
        if got is None or _rank(got) > _rank(lv):
            out.append("%s: %s, expected %s or lower" % (w, got or "missing", lv))
    return out


def convert(sid, files, tools=None, dest=None):
    """Makes a source's list file from its publisher's files ({part: path}); -> path of the list file"""
    src = sources()[sid]
    need = [p["part"] for p in src["files"]]
    missing = [p for p in need if p not in files]
    if missing:
        raise ValueError("%s: the file for %s is missing" % (src["name"], ", ".join(missing)))
    rows = []
    for part in need:
        path = files[part]
        if sid == "cefrj":
            rows += convert_cefrj(path)
        elif sid == "oxford":
            rows += convert_oxford(path, tools)
        elif sid == "goethe":
            rows += convert_goethe(path, part, tools)
    inputs = [{"part": part, "file": os.path.basename(files[part]), "sha256": hashlib.sha256(open(files[part], "rb").read()).hexdigest()}
              for part in need]
    return write_list(sid, rows, inputs, dest)


# ---------------------------------------------------------------- the lists a user fetches (Components)

def status(tools=None):
    """{"dir", "poppler": bool, "sources": [{id, lang, name, levels, ships, page, licence, installed, path, size, forms}]}"""
    out = {"dir": str(USER_DIR), "poppler": bool(tool("pdftotext", tools) and tool("pdftohtml", tools)), "sources": []}
    for sid, s in sources().items():
        p = (ASSETS if s.get("ships") else USER_DIR) / s["lang"] / (sid + ".tsv")
        row = {k: s.get(k) for k in ("lang", "name", "version", "levels", "ships", "page", "licence")} | {"id": sid, "installed": p.exists()}
        if p.exists():
            row |= {"path": str(p), "size": p.stat().st_size, "forms": _read_tsv(p)[1].get("forms")}
        out["sources"].append(row)
    return out


def fetched():
    """The ids of the sources a user fetches (not shipped with the module)"""
    return [sid for sid, s in sources().items() if not s.get("ships")]


def _get(url, dest, emit):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r, open(dest, "wb") as f:
        total, done = int(r.headers.get("Content-Length") or 0), 0
        while chunk := r.read(1 << 16):
            f.write(chunk); done += len(chunk)
        if total and done != total:
            raise RuntimeError("the download of %s stopped early" % os.path.basename(url))


def download(ids=None, emit=lambda e: None, tools=None, dest=None):
    """Fetches the lists from their publishers' addresses (sources.json), converts them and keeps them in USER_DIR. emit gets
    {"event": "progress", "detail"}, then per source {"event": "done", "id", "path"} or {"event": "error", "id", "detail", "page"}.
    -> the number of sources that failed"""
    failed = 0
    for sid in ids or fetched():
        src = sources()[sid]
        try:
            with tempfile.TemporaryDirectory(prefix="word-levels-") as tmp:
                files = {}
                for p in src["files"]:
                    name = p["url"].rsplit("/", 1)[-1]
                    emit({"event": "progress", "detail": name})
                    path = os.path.join(tmp, name)
                    _get(p["url"], path, emit)
                    if open(path, "rb").read(5) != b"%PDF-" and name.lower().endswith(".pdf"):
                        raise RuntimeError("%s is not a PDF (the address may have changed)" % name)
                    files[p["part"]] = path
                emit({"event": "progress", "detail": "%s: converting" % src["name"]})
                out = convert(sid, files, tools, dest)
            emit({"event": "done", "id": sid, "path": str(out)})
        except Exception as e:                                  # offline, a moved address, another layout: said, nothing written
            failed += 1
            emit({"event": "error", "id": sid, "detail": str(e)[:300], "page": src.get("page", "")})
    return failed


def add_files(paths, emit=lambda e: None, tools=None, dest=None):
    """The publisher's files the user downloaded himself (Choose File…): each is recognized by its content; every source whose
    files are all there is converted. -> the number of problems"""
    found, bad = {}, 0
    for p in paths:
        hit = identify(p, tools)
        if not hit:
            bad += 1
            emit({"event": "error", "detail": "%s is none of the level lists" % os.path.basename(p)})
            continue
        found.setdefault(hit[0], {})[hit[1]] = p
    for sid, files in found.items():
        try:
            out = convert(sid, files, tools, dest)
            emit({"event": "done", "id": sid, "path": str(out)})
        except Exception as e:
            bad += 1
            emit({"event": "error", "id": sid, "detail": str(e)[:300], "page": sources()[sid].get("page", "")})
    return bad


def remove(ids=None, dest=None, trash=True):
    """Moves the fetched list files to the Trash (macOS; trash=False or no Trash: deletes them); -> the paths removed"""
    out = []
    for sid in ids or fetched():
        src = sources()[sid]
        p = pathlib.Path(dest or USER_DIR) / src["lang"] / (sid + ".tsv")
        if p.exists():
            if trash and os.access("/usr/bin/trash", os.X_OK):
                subprocess.run(["/usr/bin/trash", str(p)], capture_output=True)
            if p.exists():
                p.unlink()
            out.append(str(p))
            _CACHE.pop(src["lang"], None)
    return out
