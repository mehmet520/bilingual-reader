"""record.py - the AI bridge's record format in Python: build a record (the twin of buildRecord in assets/ai-bridge.js; the tests
compare them), read records and question lists back, check them, the preamble, a new answer file, add an AI's answer to it, and find
the newest ai-question.md on this Mac (the "read my question" procedure of the skill's SKILL.md)."""
import datetime as _dt
import html
import json
import os
import tempfile
try:
    import fcntl
except ImportError:          # not on Windows: the writes are not locked there
    fcntl = None
import pathlib
import re

SKILL = pathlib.Path(__file__).resolve().parents[2]
ASSETS = SKILL / "assets"
TEMPLATE = SKILL / "templates" / "ai-answers.html"
SEP = "\n\n<!-- next entry -->\n\n"
NEXT = re.compile(r"\n\n<!-- next entry -->\n\n(?=---\ntype: )")   # where a list is split: the line between two records, not one a question quotes
END = "<!-- ai-answers:end -->"
FENCE = re.compile(r"\n(`{3,})text\n([\s\S]*?)\n\1(?=\n|$)")
HEAD_KEYS = ["type", "id", "kind", "asked", "tool", "page", "page_file", "place", "anchor", "link", "ui_language", "answer_language",
             "question_source", "question_id", "question_name", "answer_mode", "answer_file"]
READY_KEYS = {"question_id", "question_name"}   # only with question_source ready
QUOTED = {"tool", "page", "page_file", "place", "anchor", "link", "answer_file"} | READY_KEYS


def prompts(lang="en"):
    """The preamble and labels of one display language (en, tr, de; else en) and the general set's ready questions and answer styles in it (those still offered); def: the default question,
    which is the ready question "explain\""""
    p = json.loads((ASSETS / "ai-bridge-prompts.json").read_text(encoding="utf-8"))
    lang = lang if lang in p else "en"
    g = json.loads((ASSETS / "question-sets" / "general.json").read_text(encoding="utf-8"))
    one = lambda k: [{"id": o["id"], "name": o["name"][lang], "text": o["text"][lang]} for o in g[k] if not o.get("retired")]
    q = one("questions")
    return dict(p[lang], questions=q, styles=one("styles"), **{"def": next(o["text"] for o in q if o["id"] == "explain")})


def text_rows():
    """The interface strings [[en, tr, de]]"""
    return json.loads((ASSETS / "ai-bridge-text.json").read_text(encoding="utf-8"))


def services():
    """The built-in AI services: id, name, url ({q} = where the question goes), fills (input | sends | unknown | copy), max, checked"""
    return json.loads((ASSETS / "ai-services.json").read_text(encoding="utf-8"))


def _t(s, lang, **v):
    i = {"tr": 1, "de": 2}.get(lang, 0)
    row = next((r for r in text_rows() if r[0] == s), None)
    x = row[i] if row and row[i] else s
    return re.sub(r"\{(\w+)\}", lambda m: str(v[m.group(1)]) if m.group(1) in v else m.group(0), x)


def _y(v):
    return json.dumps("" if v is None else str(v), ensure_ascii=False)


def _yv(v):
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, int):
        return str(v)
    if isinstance(v, float) and v == v and v not in (float("inf"), float("-inf")):
        return str(int(v)) if v.is_integer() else repr(v)
    return _y(v)


def fence(t):
    f = "```"
    while f in t:
        f += "`"
    return f + "text\n" + t + "\n" + f


def preamble(lang="en", extra=None):
    """The preamble that starts ai-question.md, ai-questions.md and the clipboard text; extra: the host's lines (preambleExtra)"""
    p = prompts(lang)
    out = "\n".join(p["preamble"]).replace("{def}", p["def"]) + "\n"
    if extra:
        out += "\n" + p["tool"] + "\n" + "\n".join(extra) + "\n"
    return out


def new_id(now=None):
    """Time and a random part: 261227-103455-k3q8"""
    import random
    import string
    now = now or _dt.datetime.now()
    return now.strftime("%y%m%d-%H%M%S-") + "".join(random.choice(string.ascii_lowercase + string.digits) for _ in range(4))


def stamp(now=None):
    """ISO 8601 with the local offset, seconds: 2026-12-27T10:34:55+01:00"""
    return (now or _dt.datetime.now().astimezone()).isoformat(timespec="seconds")


def build_record(r):
    """One record (no preamble). r: the fields of HEAD_KEYS (question_id and question_name only for a ready question), extra {k: v}, question, style, quote, context, context_label,
    sections [{label, text, fence}], labels {q, style, ctx, chatq} (default: the labels of ui_language)"""
    L = r.get("labels") or {k: prompts(r.get("ui_language", "en"))[k] for k in ("q", "style", "ctx", "chatq")}
    head = ["---", "type: " + (r.get("type") or "ai-question"), "id: " + r["id"], "kind: " + (r.get("kind") or "question"), "asked: " + r["asked"],
            "tool: " + _y(r.get("tool")), "page: " + _y(r.get("page")), "page_file: " + _y(r.get("page_file")), "place: " + _y(r.get("place")),
            "anchor: " + _y(r.get("anchor")), "link: " + _y(r.get("link")), "ui_language: " + r["ui_language"],
            "answer_language: " + r["answer_language"], "question_source: " + r["question_source"]]
    if r.get("question_id"):
        head += ["question_id: " + _y(r["question_id"]), "question_name: " + _y(r.get("question_name"))]
    head += ["answer_mode: " + r["answer_mode"], "answer_file: " + _y(r.get("answer_file"))]
    ex = r.get("extra") or {}
    keys = [k for k in ex if re.fullmatch(r"[a-z][a-z0-9_]*", k) and ex[k] is not None]
    if keys:
        head.append("extra:")
        head += ["  " + k + ": " + _yv(ex[k]) for k in keys]
    head.append("---")
    q, style, body = r.get("question") or "", r.get("style") or "", [""]
    body.append("**" + L["q"] + ":** " + (q or ("" if style else L["chatq"])).strip())
    if style:
        body.append("**" + L["style"] + ":** " + style)
    qt = r.get("quote") or ""
    if len(re.sub(r"^[^:]{0,40}:\s*\Z", "", qt).strip()) >= 3:
        body += ["", "> " + qt.replace("\n", "\n> ")]
    if r.get("context"):
        body += ["", "**" + L["ctx"] + "**" + (" (" + r["context_label"] + ")" if r.get("context_label") else "") + ":", fence(r["context"])]
    for s in r.get("sections") or []:
        if not s or not s.get("label") or not str(s.get("text") or "").strip():
            continue
        if s.get("fence"):
            body += ["", "**" + s["label"] + ":**", fence(str(s["text"]))]
        else:
            body += ["", "**" + s["label"] + ":** " + re.sub(r"\s*\n\s*", " ", str(s["text"]))]
    return "\n".join(head) + "\n" + re.sub(r"\*\*[^*\n]+:\*\* \n", "", "\n".join(body)).replace("<!-- next entry -->", "&lt;!-- next entry -->") + "\n"


def _value(v):
    v = v.strip()
    if v.startswith('"'):
        try:
            return json.loads(v)
        except ValueError:
            return v
    if re.fullmatch(r"-?\d+", v):
        return int(v)
    if re.fullmatch(r"-?\d+\.\d+", v):
        return float(v)
    return {"true": True, "false": False}.get(v, v)


def entries(text):
    """The records of a file: ai-questions.md (split at the entry separator) or ai-question.md (one record after the preamble)"""
    parts = NEXT.split(text)
    if len(parts) > 1:
        parts = parts[1:]
    else:
        i = text.find("---\ntype: ")
        parts = [text[i:]] if i >= 0 else []
    return [p for p in parts if re.search(r"(^|\n)id: ", p)]


def parse_record(text):
    """One record -> {header fields, 'extra': {}, 'question', 'style', 'quote', 'context', 'context_label', 'sections': [{label, text,
    fence}], 'raw_head': [lines]}; the labels are read whatever their language"""
    m = re.search(r"(?:^|\n)---\n([\s\S]*?)\n---\n", text)
    if not m:
        raise ValueError("no header between --- lines")
    out, extra, raw = {"extra": {}}, None, m.group(1).split("\n")
    for line in raw:
        if line == "extra:":
            extra = out["extra"]
            continue
        km = re.match(r"^(\s*)([a-z_][a-z0-9_]*): ?(.*)$", line)
        if not km:
            continue
        (extra if km.group(1) and extra is not None else out)[km.group(2)] = _value(km.group(3))
    out["raw_head"] = raw
    body = text[m.end():].split("\n")
    bold, i = [], 0
    while i < len(body) and not body[i].strip():
        i += 1
    while i < len(body):
        bm = re.match(r"^\*\*([^*\n]+):\*\* ?(.*)$", body[i])
        if bm:
            bold.append(bm.group(2))
        elif bold and body[i].strip() and not re.match(r"^(> |`{3}|\*\*|= #)", body[i]):
            bold[-1] += "\n" + body[i]   # a question of several lines
        else:
            break
        i += 1
    src = out.get("question_source", "")
    out["question"] = bold[0] if src in ("typed", "ready") and bold else ""
    out["style"] = (bold[0] if src == "preset" else bold[1] if len(bold) > 1 else "") if bold else ""
    rest = "\n".join(body[i:])
    qm = re.search(r"(?:^|\n)((?:> .*(?:\n|$))+)", re.split(r"\n\*\*", "\n" + rest)[0])
    out["quote"] = re.sub(r"^> ", "", qm.group(1).rstrip("\n"), flags=re.M) if qm else ""
    out["context"], out["context_label"], out["sections"] = "", "", []
    blocks = re.finditer(r"\n\*\*([^*\n]+)\*\*(?: \(([^\n]*)\))?:\n(`{3,})text\n([\s\S]*?)\n\3(?=\n|$)|\n\*\*([^*\n]+):\*\*(?: (.*))?(?:\n(`{3,})text\n([\s\S]*?)\n\7(?=\n|$))?|\n= #(\S+)", "\n" + rest)
    for b in blocks:
        if b.group(1) and not out["context"]:
            out["context"], out["context_label"] = b.group(4), b.group(2) or ""
        elif b.group(9):
            out["context"] = "= #" + b.group(9)
        elif b.group(5):
            out["sections"].append({"label": b.group(5), "text": b.group(8) if b.group(8) is not None else (b.group(6) or ""), "fence": b.group(8) is not None})
    return out


def record_problems(text):
    """What is wrong with one record (empty list: fine)"""
    try:
        r = parse_record(text)
    except ValueError as e:
        return [str(e)]
    p, keys = [], [ln.split(":", 1)[0] for ln in r["raw_head"] if ln and not ln.startswith(" ") and ln != "extra:"]
    missing = [k for k in HEAD_KEYS if k not in keys and (k not in READY_KEYS or r.get("question_source") == "ready")]
    if missing:
        p.append("missing in the header: " + ", ".join(missing))
    if [k for k in keys if k in HEAD_KEYS] != [k for k in HEAD_KEYS if k in keys]:
        p.append("header keys out of order: " + ", ".join(keys))
    for ln in r["raw_head"]:
        k = ln.split(":", 1)[0].strip()
        if k in QUOTED or (ln.startswith("  ") and ln.split(": ", 1)[-1].startswith('"')):
            v = ln.split(": ", 1)[1] if ": " in ln else ""
            try:
                json.loads(v)
            except ValueError:
                p.append("not a quoted string: " + ln)
    if not re.fullmatch(r"\d{6}-\d{6}-[a-z0-9]{4}", str(r.get("id", ""))):
        p.append("id is not <yymmdd>-<hhmmss>-<4 letters>: %r" % r.get("id"))
    if r.get("kind") not in ("question", "mark"):
        p.append("kind is not question or mark: %r" % r.get("kind"))
    if not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d", str(r.get("asked", ""))):
        p.append("asked is not ISO 8601 with offset: %r" % r.get("asked"))
    for k in ("ui_language", "answer_language"):
        if not re.fullmatch(r"[a-z]{2,3}", str(r.get(k, ""))):
            p.append("%s is not a language code: %r" % (k, r.get(k)))
    if r.get("question_source") not in ("typed", "ready", "preset", "chat"):
        p.append("question_source is not typed, ready, preset or chat: %r" % r.get("question_source"))
    if r.get("answer_mode") not in ("chat", "html", "md"):
        p.append("answer_mode is not chat, html or md: %r" % r.get("answer_mode"))
    elif (r.get("answer_mode") == "chat") != (r.get("answer_file") in ("", None)):
        p.append("answer_file must be empty exactly when answer_mode is chat: %r" % r.get("answer_file"))
    for k in r["extra"]:
        if not re.fullmatch(r"[a-z][a-z0-9_]*", k):
            p.append("extra key is not snake_case: %r" % k)
    if r.get("question_source") in ("typed", "ready") and not r["question"]:
        p.append("question_source %s but no question line" % r["question_source"])
    if r.get("question_id") and r.get("question_source") != "ready":
        p.append("question_id only with question_source ready")
    if r.get("question_source") == "preset" and not r["style"]:
        p.append("question_source preset but no answer style line")
    return p


def answer_file_new(title, lang="en", mode="html", page_file=""):
    """A new answer file (the page's first question starts it; the twin of newAnswerFile in ai-bridge.js). page_file: the page it belongs to,
    written into its head: another page with the same title then takes a file of its own"""
    h = _t("AI answers", lang)
    lead = _t("Answers of an AI to questions asked on the page “{t}”. The newest is at the end.", lang, t=title)
    if mode == "md":
        mark = "<!-- ai-answers-page " + json.dumps(page_file, ensure_ascii=False).replace("--", "-\\u002d") + " -->\n" if page_file else ""
        return "# " + title + " – " + h + "\n" + mark + "\n" + lead + "\n\n_" + _t("For the AI: append each answer at the end: first a line <!-- ai-answer id=\"ID\" anchor=\"ANCHOR\" asked=\"ASKED\" --> with the values id, anchor and asked of the question record, then a heading ## with the place, the question as a quote (>), then the answer; formulas $…$; never change earlier answers.", lang) + "_\n"
    esc = lambda s: html.escape(s, quote=True).replace("&#x27;", "'")
    from .katex import fill   # the formulas show without a network: KaTeX inlined into the new file (Codex 50)
    mark = '<meta name="ai-answers-page" content="%s">\n' % esc(page_file) if page_file else ""
    return (fill(TEMPLATE.read_text(encoding="utf-8")).replace("<title>", mark + "<title>", 1).replace("{{LANG}}", lang, 1).replace("{{TITLE}}", esc(title + " – " + h), 1)
            .replace("{{HEADING}}", esc(title + " – " + h), 1).replace("{{LEAD}}", esc(lead), 1))


def _style_name(p):
    i = p.find(":")
    return (p[:i] if 0 < i <= 30 else " ".join(p.split()[:3])).strip()


def add_answer(record_file, body, entry_id=None, again=False):
    """Adds an AI's answer for a record to its answer file (made from the template when missing): HTML one <article> right before
    END, Markdown a comment line, heading, quote and the answer at the end. Earlier answers stay byte for byte. record_file: the
    ai-question.md (or ai-questions.md with entry_id). Returns the answer file's path. Raises ValueError when it cannot."""
    record_file = pathlib.Path(record_file)
    es = entries(record_file.read_text(encoding="utf-8"))
    if entry_id:
        es = [e for e in es if re.search(r"(^|\n)id: " + re.escape(entry_id) + r"\n", e)]
    if not es:
        raise ValueError("no record%s in %s" % (" " + entry_id if entry_id else "", record_file))
    r = parse_record(es[-1])
    mode, rel = r.get("answer_mode"), r.get("answer_file")
    if mode == "chat" or not rel:
        raise ValueError("answer_mode is chat: answer in the chat")
    # the answer file stays inside the study folder (the folder above ai/): a record never writes elsewhere (Gemini 10, CWE-22)
    root = record_file.parent.parent.resolve()
    target = (record_file.parent / rel).resolve()
    try:
        target.relative_to(root)
    except ValueError:
        raise ValueError("answer_file %r points outside the folder %s" % (rel, root))
    target.parent.mkdir(parents=True, exist_ok=True)
    # one writer at a time (a lock file beside it): two answers added at once both stay (Gemini 10)
    with open(str(target.parent / ("." + target.name + ".lock")), "a") as lock:   # a hidden file beside it
        if fcntl:
            fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            return _add_answer_locked(target, r, mode, body, again)
        finally:
            if fcntl:
                fcntl.flock(lock, fcntl.LOCK_UN)


def _add_answer_locked(target, r, mode, body, again):
    if not target.exists():
        _replace(target, answer_file_new(r.get("page", ""), r.get("ui_language", "en"), mode, r.get("page_file") or ""))
    text = target.read_text(encoding="utf-8")
    rid, anchor, asked, place = str(r["id"]), str(r.get("anchor", "")), str(r.get("asked", "")), str(r.get("place", ""))
    q = " · ".join(x for x in (r.get("question_name") or r["question"], _style_name(r["style"]) if r["style"] else "") if x)
    step = place.split(" › ")[-1] if place else r.get("page", "")
    if mode == "html":
        if text.count(END) != 1:
            raise ValueError("the answer file has %d lines %s (needs exactly one)" % (text.count(END), END))
        if not again and re.search(r'<article\b[^>]*\bdata-id="%s"' % re.escape(rid), text):
            raise ValueError("record %s is answered already (use again=True for a further answer)" % rid)
        e = lambda s: html.escape(str(s), quote=True)
        art = ('<article class="ai-answer" data-id="%s" data-anchor="%s" data-asked="%s">\n<h2>%s</h2>\n' % (e(rid), e(anchor), e(asked), e(step)) +
               ('<p class="q">%s</p>\n' % e(q) if q else "") +
               '<p class="where"><a href="%s">%s</a></p>\n%s\n</article>\n' % (e(r.get("link", "")), e(place or r.get("page", "")), body.strip()))
        i = text.index(END)
        text = text[:i] + art + text[i:]
    else:
        if not again and re.search(r'<!-- ai-answer\b[^>]*\bid="%s"' % re.escape(rid), text):
            raise ValueError("record %s is answered already (use again=True for a further answer)" % rid)
        text = text.rstrip("\n") + '\n\n<!-- ai-answer id="%s" anchor="%s" asked="%s" -->\n## %s\n' % (rid, anchor, asked, step) + \
            ("> " + q.replace("\n", "\n> ") + "\n" if q else "") + "\n" + body.strip() + "\n"
    _replace(target, text)
    return str(target)


def _replace(target, text):
    """A temporary file of its own in the same folder, then an atomic replace (two writers never share one ".tmp", Codex 17); a write
    that fails leaves no temporary file behind"""
    fd, tmp = tempfile.mkstemp(prefix="." + target.name + ".", suffix=".tmp", dir=str(target.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(text)
        os.replace(tmp, target)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def latest(roots=None, minutes=720):
    """The newest ai-question.md written in the last `minutes` (a folder's ai/ai-question.md, or ai-question*.md in Downloads);
    None when there is none"""
    home = pathlib.Path.home()
    roots = [pathlib.Path(r).expanduser() for r in roots] if roots else [home / "Documents", home / "Desktop", home / "Downloads", home / "Library" / "Mobile Documents"]
    since, best = _dt.datetime.now().timestamp() - minutes * 60, None
    skip = {"node_modules", ".git", "Library", ".Trash", "__pycache__"}
    for root in roots:
        if not root.is_dir():
            continue
        for d, dirs, files in os.walk(root):
            dirs[:] = [x for x in dirs if not x.startswith(".") and x not in skip]
            for f in files:
                if not (f == "ai-question.md" and os.path.basename(d) == "ai") and not (re.fullmatch(r"ai-question( ?\(\d+\)|-\d+)?\.md", f) and pathlib.Path(d) == home / "Downloads"):
                    continue
                p = os.path.join(d, f)
                try:
                    t = os.path.getmtime(p)
                except OSError:
                    continue
                if t >= since and (best is None or t > best[0]):
                    best = (t, p)
    return best[1] if best else None
