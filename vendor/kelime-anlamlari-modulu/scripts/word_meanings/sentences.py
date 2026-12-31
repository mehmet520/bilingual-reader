# sentences.py - the sentences a listed word stands in, and their translations ("sents" in the data; README.md section 2): the word box shows
# them under the word's meaning and a word card takes them. Only the sentences with a listed word are translated, never the whole page.
#   split_sentences(texts, lang) -> [[sentence]]            the page part cuts by the same rule (word-meanings.js cutText); tests/fixtures/sentences.json
#                                                            holds both to one result
#   read_texts(html, skip) -> {key: text}                   what the reader reads in every element with data-wm-key, a formula as $TeX$
#   needed(data, segments) -> [{"k", "s", "lang", "to"}]    the sentences wanted, in the segments' order
#   translate(data, segments, ask, names) -> report         the missing ones asked; kept: those whose sentence is the same
import json, re, unicodedata
from html.parser import HTMLParser

from word_entry import langs_of
from word_entry.entry import _str
from word_entry.lang import LANG_NAME
from word_entry.text import stands_in

FORMULA = re.compile(r"\$\$(?:\\.|[^$\\])+\$\$|\$(?:\\.|[^$\\])+\$", re.S)
TOK = "\ue100"
ENDS, OPEN = ".!?…؟。！？", "\"„“«‚‘'([¿¡" + TOK
_L = r"[^\W\d_]"
ABBR = re.compile(r"(?:^|[\s(])(?:%s\.\s?%s\.|(?:Dr|Prof|Hr|Fr|Mr|Mrs|St|vgl|bzw)\.)$" % (_L, _L))
ABBR_NO = re.compile(r"(?:^|[\s(])(?:Abb|Fig|Nr|No|Gl|Eq|Kap|Tab|Bd|Art|Aufg|S|pp?|ca)\.$")
SENT_MARK = "Translate each sentence below"
BATCH = 30


def _opens(c):
    return c in OPEN or c in "0123456789" or unicodedata.category(c) in ("Lu", "Lt", "Lo")


def _split(t):
    parts, a = [], 0
    for m in re.finditer(r"\s+", t):
        i, j = m.span()
        if i == a or j >= len(t) or t[i - 1] not in ENDS or not _opens(t[j]) or (t[i - 1] == "…" and (i < 2 or t[i - 2].isspace())):
            continue                                       # " … " is an omission inside a sentence, "word…" may end one
        parts.append(t[a:i]); a = j
    parts.append(t[a:])
    out = []
    for s in parts:
        p = out[-1] if out else ""
        if p and (ABBR.search(p) or (s[:1] in "0123456789" and ABBR_NO.search(p))
                  or (re.search(r"(?:^|[\s(])%s\.$" % _L, p) and p[-2].islower() and re.match(_L + r"\.(?:\s|$)", s))):
            out[-1] = p + " " + s
        else:
            out.append(s)
    return out


def split_sentences(texts, lang=""):
    """The sentences of each text, for any script: a sentence ends at . ! ? … ؟ 。 ！ ？ followed by a space and a capital, a letter of a script without
    capitals, a digit, an opening quote or bracket or a formula ($…$, never cut inside); not inside or after an abbreviation (z. B., d. h., e.g., Dr.,
    Abb. 1). A single letter does end one ("a charge moving with v. The …"). -> [[sentence]] per text, white space as one space"""
    out = []
    for t in texts:
        f = []
        t = FORMULA.sub(lambda m: (f.append(m.group(0)), TOK)[1], (t or "").strip())
        it = iter(f)
        out.append([re.sub(r"\s+", " ", x).strip() for x in (re.sub(TOK, lambda m: next(it), s) for s in _split(t)) if x.strip()])
    return out


def formulas(t):
    """The formulas of a text, their TeX without white space"""
    return sorted(re.sub(r"[\s$]+", "", x) for x in FORMULA.findall(t or ""))


def bare(t):
    """A text's letters and digits, its formulas left out: what two sentences are compared by"""
    return re.sub(r"[\W_]+", "", FORMULA.sub(" ", t or "")).lower()


class _Read(HTMLParser):
    VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
    OFF = {"script", "style", "noscript", "template", "svg", "canvas", "button", "select", "textarea", "output"}
    INLINE = {"a", "abbr", "b", "bdi", "cite", "code", "data", "dfn", "em", "i", "kbd", "label", "mark", "q", "s", "samp", "small", "span", "strong", "sub", "sup", "time", "u", "var"}

    def __init__(self, skip):
        super().__init__(convert_charrefs=True)
        self.skip, self.st, self.out = set(skip), [], {}

    def put(self, t):
        for e in reversed(self.st):
            if e["key"] is not None:
                self.out.setdefault(e["key"], []).append(t)
            if e["off"]:
                break

    def edge(self, tag):
        self.put("\0" if tag in self.INLINE else "\n")

    def handle_starttag(self, tag, attrs):
        a = dict(attrs); cls = set((a.get("class") or "").split())
        if tag == "br":
            self.put("\n")
        if tag in self.VOID:
            return
        inner = self.st[-1]["in"] if self.st else None    # inside a formula: its drawn letters and its MathML are not read again
        math = inner is None and ("katex" in cls or tag == "math")
        if inner is None:
            self.edge(tag)
        if math and a.get("data-tex") is not None:
            self.put("$%s$" % a["data-tex"].strip())
        part = ("html" if "katex-html" in cls else None if tag == "annotation" else "math" if tag == "math" else self.st[-1]["part"]) if inner is not None else "math" if tag == "math" else None
        self.st.append({"tag": tag, "key": a.get("data-wm-key"), "off": tag in self.OFF or bool(cls & self.skip), "in": inner if inner is not None else {"html": "", "math": ""} if math else None, "part": part})

    def handle_endtag(self, tag):
        for i in range(len(self.st) - 1, -1, -1):
            if self.st[i]["tag"] == tag:
                inner = self.st[i]["in"]
                outer = self.st[i - 1]["in"] if i else None
                del self.st[i:]
                if inner is None:
                    self.edge(tag)
                elif outer is None:
                    self.put(self.behind(inner)); self.edge(tag)
                break

    def handle_data(self, d):
        e = self.st[-1] if self.st else None
        if e and e["in"] is None:
            self.put(d)
        elif e and e["part"]:
            e["in"][e["part"]] += d

    @staticmethod
    def behind(f):
        """The punctuation the page set right behind the formula into its drawn part (page-core.js formulaText, the same count)"""
        dr = f["html"].replace("\u200b", ""); run = (re.search(r"[.,;:!?…)\]“”\"»]+$", dr) or [""])[0]; more = ""
        while run and more.count(run[-1]) < dr.count(run[-1]) - f["math"].count(run[-1]):
            more = run[-1] + more; run = run[:-1]
        return more


def read_texts(html, skip=()):
    """What the reader reads in every element with data-wm-key of a page (its built HTML), the text the word box cuts its sentence from: with the formulas (KaTeX
    with data-tex) as $TeX$ and the parts in another language, without scripts, drawings, buttons, fields and the classes in skip (what the
    page leaves out with PageCore.textRules). -> {key: text}; a page builder gives it to its segments as "read" """
    p = _Read(skip); p.feed(html); p.close()
    def text(x):
        t = re.sub(r"(?<=[^\W_])\0+(?=[^\W_])|(?<=[%s])\0+(?=[^\W_])" % re.escape(ENDS), " ", "".join(x)).replace("\0", "")
        return re.sub(r"\s+", " ", t).strip()
    return {k: text(v) for k, v in p.out.items()}


def _index(data, segments):
    return {s["key"]: (s.get("read") or s["text"], s.get("lang") or data.get("src") or "") for s in segments}


def needed(data, segments):
    """The sentences a listed word stands in (marked or a candidate), at every place of it on the page: the word as it stands or another form of it (forms.py), a
    whole word of its language, wherever the entry is recorded. Each sentence once, under the first segment that has it (the page finds it from there for
    the others too), with the explanation languages it is wanted in: every one but its own. Not a sentence that is only the word"""
    from .forms import add_forms                                # (forms.py takes the sentences from here)
    seg, langs = _index(data, segments), langs_of(data)
    d = {"src": data.get("src"), **{g: {k: [dict(e) for e in v if isinstance(e, dict) and _str(e.get("w"))] for k, v in (data.get(g) or {}).items()} for g in ("items", "more")}}
    add_forms(d, segments)
    by = {}                                                     # language -> the spellings of its entries
    for g in ("items", "more"):
        for k, v in d[g].items():
            for e in v:
                lang = e.get("sl") or (seg[k][1] if k in seg else k.rsplit("@", 1)[1] if "@" in k else data.get("src") or "")
                by.setdefault(lang[:2], set()).update([e["w"]] + (e.get("f") or []))
    rx = {l: re.compile(r"(?<!\w)(?<!\w[-‑])(?:%s)(?!\w|[-‑][^\W\d_])" % "|".join(re.escape(w).replace("\\ ", r"\s+") for w in sorted(ws, key=len, reverse=True))) for l, ws in by.items()}
    out, seen = [], set()
    for k, (text, lang) in seg.items():
        to = [l for l in langs if l[:2] != lang[:2]]
        if not to or lang[:2] not in rx:
            continue
        for s in split_sentences([text], lang)[0]:
            if (lang, s) not in seen and any(bare(s) != bare(m.group(0)) for m in rx[lang[:2]].finditer(FORMULA.sub(" ", s))):
                seen.add((lang, s)); out.append({"k": k, "s": s, "lang": lang, "to": to})
    return out


def problems(x, sents):
    """What is wrong with one entry of "sents" ({"s", "t": {lang: translation}}); sents: the segment's sentences"""
    if not (isinstance(x, dict) and _str(x.get("s")) and isinstance(x.get("t"), dict) and x["t"]):
        return ['an entry of "sents" is {"s": the sentence, "t": {language: its translation}}']
    out = [] if re.sub(r"\s+", " ", x["s"]).strip() in sents else ["the sentence is not in the segment"]
    for l, t in x["t"].items():
        if not _str(t):
            out.append("the translation (%s) is empty" % l)
        elif bare(t) == bare(x["s"]) and bare(t):
            out.append("the translation (%s) is the sentence itself" % l)
        elif formulas(t) != formulas(x["s"]):
            out.append("the translation (%s) has not the formulas of the sentence, each once" % l)
    return out


def check(data, segments, whole=False):
    """-> [(key, sentence, problem)] of the data's "sents". whole: segments are all of the page (the command check), so that a key that is not among them is a problem;
    a page builder may give only the segments with entries (filter_levels, with all of them, has dropped what belongs to none)"""
    v = data.get("sents")
    if v is None:
        return []
    if not isinstance(v, dict):
        return [("", "", '"sents" is an object {segment key: [{"s", "t"}]}')]
    seg, langs, out = _index(data, segments), langs_of(data), []
    for k, L in v.items():
        if not isinstance(L, list):
            out.append((k, "", 'the entries of "sents" are a list')); continue
        if k not in seg:
            if whole:
                out.append((k, "", "no segment has this key"))
            continue
        have = split_sentences([seg[k][0]], seg[k][1])[0]
        for x in L:
            s = x.get("s", "") if isinstance(x, dict) else ""
            out += [(k, str(s)[:60], p) for p in problems(x, have)]
            if isinstance(x, dict) and isinstance(x.get("t"), dict):
                out += [(k, str(s)[:60], '"%s" is not an explanation language' % l) for l in x["t"] if l not in langs]
    return out


def kept(data, segments):
    """The translations that still belong to a wanted sentence and pass the check, as "sents"; and what is missing: needed() with the languages not there yet.
    A translation belongs to its sentence, not to the entry's place: it is found in its segment, else wherever the data has the same sentence (the keys move
    when a paragraph is put in)"""
    old, out, missing, by = data.get("sents") if isinstance(data.get("sents"), dict) else {}, {}, [], {}
    for k, v in old.items():
        for x in v if isinstance(v, list) else ():
            if isinstance(x, dict) and _str(x.get("s")):
                by.setdefault(re.sub(r"\s+", " ", x["s"]).strip(), []).append((k, x))
    for n in needed(data, segments):
        same = sorted(by.get(n["s"], []), key=lambda p: p[0] != n["k"])
        t = {l: v for _, x in reversed(same) for l, v in (x["t"] if isinstance(x.get("t"), dict) else {}).items() if l in n["to"] and not problems({"s": n["s"], "t": {l: v}}, [n["s"]])}
        if t:
            out.setdefault(n["k"], []).append({"s": n["s"], "t": t})
        if [l for l in n["to"] if l not in t]:
            missing.append(dict(n, to=[l for l in n["to"] if l not in t]))
    return out, missing


def sentence_prompt(src, to, items, lang_name=None):
    ln = lang_name or LANG_NAME
    names = ", ".join("%s (%s)" % (l, ln.get(l, l)) for l in to)
    return ("Do not run commands or read files.\n" + SENT_MARK + f" from {ln.get(src, src)} into: {names}. The translation helps a learner to understand "
            "the sentence: natural and complete, close to the wording of the original, with the usual technical terms. A formula stands between $ signs: copy every "
            "formula exactly as it is, each one once, at its place in the translated sentence; add none. Add no explanation. Reply only with JSON "
            "{\"s\":[{\"id\":\"...\",\"t\":{" + ",".join('"%s":"..."' % l for l in to) + "}}]} with every id exactly once.\n"
            + json.dumps({"to": to, "items": items}, ensure_ascii=False))


def mock(p):
    """The test engine: "[<language>] <the sentence>" """
    d = json.loads(p.rstrip().splitlines()[-1])
    return json.dumps({"s": [{"id": x["id"], "t": {l: "[%s] %s" % (l, x["t"]) for l in d["to"]}} for x in d["items"]]}, ensure_ascii=False)


def translate(data, segments, ask=None, names=("mock",), *, lang_name=None, errors=(ValueError, OSError, KeyError, TypeError, AttributeError)):
    """data["sents"] made complete: kept where the sentence is the same, the missing ones asked from the engines in turn, each answer checked (problems).
    -> {"sentences", "kept", "asked", "missing": [needed() still without a translation], "failed": [engine: why], "chars_in", "chars_out"}"""
    out, todo = kept(data, segments)
    rep = {"sentences": len(needed(data, segments)), "kept": sum(len(v) for v in out.values()), "asked": len(todo), "missing": [], "failed": [], "chars_in": 0, "chars_out": 0}
    groups = {}
    for n in todo:
        groups.setdefault((n["lang"], tuple(n["to"])), []).append(n)
    for (lang, to), L in groups.items():
        for b in range(0, len(L), BATCH):
            left = dict(enumerate(L[b:b + BATCH]))
            for name in names:
                if not left:
                    break
                p = sentence_prompt(lang, list(to), [{"id": str(i), "t": n["s"]} for i, n in left.items()], lang_name)
                try:
                    r = mock(p) if name == "mock" else ask(name, p)
                    got = json.loads(r[r.index("{"):r.rindex("}") + 1])["s"]
                    rep["chars_in"] += len(p); rep["chars_out"] += len(r)
                    for x in got:
                        n = left.get(int(x["id"]))
                        t = {l: re.sub(r"\s+", " ", v).strip() for l, v in x["t"].items() if l in to and _str(v)}
                        bad = problems({"s": n["s"], "t": t}, [n["s"]]) if n and set(t) == set(to) else ["incomplete"]
                        if n and not bad:
                            e = next((e for e in out.get(n["k"], []) if e["s"] == n["s"]), None)
                            if e: e["t"].update(t)
                            else: out.setdefault(n["k"], []).append({"s": n["s"], "t": t})
                            del left[int(x["id"])]
                        elif n:
                            rep["failed"].append("%s: %s: %s" % (name, n["k"], "; ".join(bad))[:200])
                except errors as e:
                    rep["failed"].append(("%s: %s" % (name, e))[:200])
            rep["missing"] += left.values()
    order = {s["key"]: i for i, s in enumerate(segments)}
    data["sents"] = {k: out[k] for k in sorted(out, key=lambda k: order.get(k, 1e9))}
    if not data["sents"]:
        del data["sents"]
    return rep
