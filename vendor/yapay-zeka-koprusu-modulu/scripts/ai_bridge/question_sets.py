"""question_sets.py - the question sets of the AI bridge (assets/question-sets/<name>.json): which sets there are, a set checked, the sets one page
needs. The format and how to add a set: README.md, "How to add a question set"."""
import json
import pathlib
import re

DIR = pathlib.Path(__file__).resolve().parents[2] / "assets" / "question-sets"
LANGS = ("en", "tr", "de")
KINDS = ("word", "phrase", "sentence", "paragraph")   # what is marked (x.kind)
PLACES = ("word", "sentence", "paragraph")           # a text by place needs each of them (a phrase takes the word's)
SUITS = KINDS + ("formula", "answer")
NAME_MAX, TEXT_MAX, NOTE_MAX = 40, 1000, 300   # characters; a question is cut at 2,000 in a chat message: half of it is left for the reader's own words
HOLE = re.compile(r"\{([a-z][a-z0-9_]*)\}")
BRACKET = re.compile(r" \(\{[a-z][a-z0-9_]*\}\)")   # " ({level})": left out without a value
ID = re.compile(r"[a-z][a-z0-9-]*")


def names():
    """The sets a page can ask for, the general one first"""
    return ["general"] + sorted(f.stem for f in DIR.glob("*.json") if f.stem not in ("general", "shared"))


def _read(name):
    return json.loads((DIR / (name + ".json")).read_text(encoding="utf-8"))


def _by_id(name, kind):
    return {o["id"]: o for o in _read(name).get(kind, [])}


def _text_problems(what, v, values, longest, kinds=False):
    """What is wrong with one text {en, tr, de}, or {word: {...}, ..., any: {...}} when kinds is true; the placeholders it uses go into `values`"""
    if kinds and isinstance(v, dict) and set(v) & set(KINDS + ("any",)):
        p = ["%s: unknown kind of place %s (known: %s, any)" % (what, k, ", ".join(KINDS)) for k in v if k not in KINDS + ("any",)]
        if "any" not in v:
            p.append("%s: a text for each kind of place needs the wording \"any\" too (Settings, a value that is not known)" % what)
        p += ["%s: no wording for %s: every question is offered at every place" % (what, k) for k in PLACES if k not in v]
        for k in v:
            used = {}
            p += _text_problems("%s, %s" % (what, k), v[k], used, longest)
            values.update(used)
            if k == "any" and used:
                p.append("%s, any: it must stand without a placeholder (%s)" % (what, ", ".join(sorted(used))))
        return p
    if not isinstance(v, dict) or set(v) != set(LANGS):
        return ["%s: needs exactly en, tr and de" % what]
    p, holes = [], {}
    for l in LANGS:
        t = v[l]
        if not isinstance(t, str) or not t.strip():
            p.append("%s, %s: empty" % (what, l)); continue
        if t != t.strip() or "\n" in t:
            p.append("%s, %s: one line without spaces at its ends" % (what, l))
        if len(t) > longest:
            p.append("%s, %s: %d characters, at most %d" % (what, l, len(t), longest))
        if re.search(r"[{}]", HOLE.sub("", t)):
            p.append("%s, %s: a brace that is no placeholder ({exam}: lower case letters)" % (what, l))
        holes[l] = sorted(set(HOLE.findall(t)))   # one language may say it twice
    if len({tuple(h) for h in holes.values()}) > 1:
        p.append("%s: not the same placeholders in the three languages: %s" % (what, holes))
    for h in holes.values():
        values.update(dict.fromkeys(h))
    return p


def _note_problems(what, note, used):
    """What is wrong with lines for the AI: [{en, tr, de} or {text: {...}, else: {...}}]"""
    p = []
    if not isinstance(note, list):
        return [what + ": a list of lines"]
    for n, t in enumerate(note, 1):
        w, two = "%s, line %d" % (what, n), isinstance(t, dict) and "text" in t
        if two and set(t) - {"text", "else"}:
            p.append(w + ": only text and else")
        p += _text_problems(w, t["text"] if two else t, used, NOTE_MAX)
        if two and "else" in t:
            alone = {}
            p += _text_problems(w + ", else", t["else"], alone, NOTE_MAX)
            if alone:
                p.append(w + ", else: it must stand without a placeholder")
    return p


def problems(s, name=None):
    """What is wrong with a set (empty: nothing). s: its content; name: the file's name without .json. The shared questions are checked with name "shared\""""
    p, used, shared = [], {}, name == "shared"
    if not isinstance(s, dict):
        return ["not an object"]
    known = {"questions", "styles"} if shared else {"id", "name", "values", "questions", "styles", "note", "default"}
    p += ["unknown field %s (known: %s)" % (k, ", ".join(sorted(known))) for k in s if k not in known]
    if not shared:
        if not ID.fullmatch(str(s.get("id", ""))) or (name and s.get("id") != name):
            p.append("id %r: lower case letters, digits and -, the same as the file's name" % s.get("id"))
        p += _text_problems("name", s.get("name"), used, NAME_MAX)
    if not s.get("questions"):
        p.append("questions: none")
    for kind in ("questions", "styles"):
        if not isinstance(s.get(kind, []), list):
            p.append(kind + ": not a list"); continue
        own = name in ("general", "shared")
        common = {} if own else dict(_by_id("shared", kind), **_by_id("general", kind))
        same, seen = {} if own else _by_id("shared", kind), set()
        for o in s.get(kind, []):
            i = o if isinstance(o, str) else o.get("id") if isinstance(o, dict) else None
            w = "%s, %s" % (kind, i)
            if not isinstance(i, str) or not ID.fullmatch(i) or i.startswith("own-"):
                p.append("%s: %r is no id (lower case letters, digits and -; own-… is the reader's)" % (kind, i)); continue
            if i in seen:
                p.append(w + ": twice")
            seen.add(i)
            if isinstance(o, str):
                if i not in common:
                    p.append(w + ": no such item in general.json or shared.json; a new one needs a name and a text")
                continue
            fields = {"id", "name", "text", "add", "chatOnly", "retired"} | ({"suits", "note"} if kind == "questions" else {"was"})
            p += ["%s: unknown field %s (known: %s)" % (w, k, ", ".join(sorted(fields))) for k in o if k not in fields]
            if i not in common and not ("name" in o and "text" in o):
                p.append(w + ": a new item needs a name and a text")
            if i in same and "text" in o:
                p.append(w + ": has one text in every set; change it in shared.json, or use another id")
            if "add" in o and ("text" in o or i not in common):
                p.append(w + ": add goes with an item of general.json or shared.json, not with a text of its own")
            if "suits" in o:
                su = o["suits"] if isinstance(o["suits"], list) else [o["suits"]]
                p += ["%s: suits %r (known: %s, or a list of them)" % (w, x, ", ".join(SUITS)) for x in su if x not in SUITS] + ([] if su else [w + ": suits: an empty list"])
            p += ["%s: %s is true or left out" % (w, k) for k in ("chatOnly", "retired") if k in o and o[k] is not True]
            if "name" in o:
                holes = {}
                p += _text_problems(w + ", name", o["name"], holes, NAME_MAX) + (["%s, name: no placeholder in a name" % w] if holes else [])
            if "text" in o:
                p += _text_problems(w + ", text", o["text"], used, TEXT_MAX, kinds=kind == "questions")
                if isinstance(o["text"], dict) and "any" not in o["text"] and any(HOLE.search(BRACKET.sub("", t)) for t in o["text"].values() if isinstance(t, str)):
                    p.append(w + ", text: with a placeholder outside brackets it needs the wording \"any\" (word, sentence, paragraph, any): without a value it could not be asked")
            if "add" in o:
                p += _text_problems(w + ", add", o["add"], used, TEXT_MAX)
                base = common.get(i, {}).get("text", {})
                p += ["%s, %s: %d characters with its addition, at most %d" % (w, l, len(base[l]) + 1 + len(o["add"][l]), TEXT_MAX) for l in LANGS
                      if isinstance(base.get(l), str) and isinstance(o["add"], dict) and isinstance(o["add"].get(l), str) and len(base[l]) + 1 + len(o["add"][l]) > TEXT_MAX]
            if "note" in o:
                p += _note_problems(w + ", note", o["note"], used)
            for t in o.get("was", []):
                p += _text_problems(w + ", was", t, {}, TEXT_MAX)
    if "default" in s:
        p += _text_problems("default", s["default"], used, TEXT_MAX, kinds=True)
    p += _note_problems("note", s.get("note", []), used)
    if not shared:
        given = s.get("values", {})
        if not isinstance(given, dict) or not all(isinstance(v, str) and v.strip() for v in given.values()):
            p.append("values: {placeholder: what the tool gives for it, in English}")
            given = {}
        p += ["placeholder {%s} is not described in values" % h for h in sorted(set(used) - set(given))]
        p += ["values: {%s} is in no text" % h for h in sorted(set(given) - set(used))]
    return p


def load(name):
    """One set, checked. ValueError: no such set (with the names there are), or what is wrong with it"""
    if name not in names():
        raise ValueError("no question set %r; there are: %s" % (name, ", ".join(names())))
    s = _read(name)
    p = problems(s, name)
    if p:
        raise ValueError("question set %s: %s" % (name, "; ".join(p)))
    return s


def for_page(wanted=()):
    """What a page carries: the general set, the wanted ones, and of the shared questions those these sets name"""
    out = {n: load(n) for n in dict.fromkeys(["general"] + list(wanted))}
    p = problems(_read("shared"), "shared")
    if p:
        raise ValueError("shared.json: " + "; ".join(p))
    ids = {o if isinstance(o, str) else o["id"] for s in out.values() for k in ("questions", "styles") for o in s.get(k, [])}
    out["shared"] = {k: [o for o in _read("shared").get(k, []) if o["id"] in ids] for k in ("questions", "styles")}
    for s in out.values():
        s.pop("values", None)   # for the agent that connects a tool
    return out


def check(target=None):
    """[(name, problems)] of every set and of shared.json; target: one name, or the path of a set that is not in the module yet"""
    if target and target.endswith(".json"):
        f = pathlib.Path(target)
        s = json.loads(f.read_text(encoding="utf-8"))
        return [(target, problems(s, s.get("id") if isinstance(s, dict) else None))]
    if target and target not in names() + ["shared"]:
        raise ValueError("no question set %r; there are: %s" % (target, ", ".join(names())))
    return [(n, problems(_read(n), n)) for n in ([target] if target else names() + ["shared"])]
