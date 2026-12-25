# data.py - the word meanings data a page embeds (README.md "Data") and its checks. Both producers (an AI engine through
# engine.py, an agent writing the JSON) go through validate(): the build stops on a violation.
#   segments: [{"key": "a0-0:1", "text": "…", "lang": "de"}]  the page's text segments (a paragraph or smaller), in document order
#   data: {"v": 2, "src", "langs", "lang", "kinds", "text_langs", "items", "more", "removed", "h", …}
import hashlib, re

from .rules import (EXAMPLE_WORDS, EXPLAIN_WORDS, KINDS, MARK, POSITIONS, TRIGGERS, abbr_entry_ok, kind_of, lemma, norm,
                    stands_in)

VERSION = 2
# the fields of an entry that are in an explanation language, per kind; further explanation languages repeat them in "o"
LANG_FIELDS = {"word": ("m", "xt"), "term": ("t", "xt"), "abbr": ("t",)}


def langs_of(data):
    """The explanation languages: "langs", else the one "lang" of a page made before the list"""
    d = data or {}
    v = d.get("langs") or ([d["lang"]] if d.get("lang") else [])
    return [x for x in v if isinstance(x, str) and x]


def kinds_on(data):
    """The kinds switched on: "kinds", else every kind (abbreviations only when "abbr" is not false, as pages made before)"""
    d = data or {}
    if isinstance(d.get("kinds"), list):
        return [k for k in KINDS if k in d["kinds"]]
    return [k for k in KINDS if k != "abbr" or d.get("abbr") is not False]


def normalize(data):
    """The data in the current form (a page made before: "lang" becomes "langs"); the same dict, changed in place"""
    if not data:
        return data
    langs = langs_of(data)
    if langs:
        data["langs"], data["lang"] = langs, langs[0]
    data["v"] = VERSION
    return data


def hashes(blocks):
    """{key: a short hash of the segment's text}: the page records them, a rebuild sees which segments changed"""
    return {k: hashlib.sha1(t.encode("utf-8")).hexdigest()[:10] for k, t in blocks}


def still_valid(blocks, words, old_hashes=None):
    """A rebuilt page's lists: the entries of the unchanged segments, and the keys of the changed and new segments (to be
    asked). With the page's hashes a segment is unchanged when its text is the same; a page made before them: when its words
    still all stand in it as whole words (then every segment without entries counts as new, once)"""
    have = dict(blocks)
    if old_hashes:
        now = hashes(blocks)
        same = {k for k in have if old_hashes.get(k) == now[k]}
    else:
        same = {k for k, v in (words or {}).items() if k in have and v and all(stands_in(w["w"], have[k]) for w in v)}
    keep = {k: v for k, v in (words or {}).items() if k in same}
    return keep, [k for k in have if k not in same]


def _str(v):
    return isinstance(v, str) and v.strip() != ""


def entry_problems(e, text, text_lang, langs, sentences=()):
    """What is wrong with one entry of a segment ([] when nothing): text is the segment's text, text_lang its language,
    langs the explanation languages, sentences the text's sentences (normalised: an example must be none of them)"""
    if not isinstance(e, dict):
        return ["not an object"]
    out = []
    if not (_str(e.get("w")) and _str(e.get("m"))):
        return ['"w" and "m" are required']
    k = e.get("k")
    if k not in (None, "word", "term", "abbr"):
        out.append('"k" is "word", "term" or "abbr"')
    kind = kind_of(e)
    for f in ("l", "t", "x", "xt", "e", "al"):
        if e.get(f) is not None and not isinstance(e[f], str):
            out.append('"%s" is a string' % f)
    if out:
        return out
    if any(MARK.search(e.get(f) or "") for f in ("w", "l", "m", "t", "x", "xt", "e")):
        out.append("an engine tag ([tr], [tr:B1]) in a field")
    if not stands_in(e["w"], text):
        out.append('"%s" does not stand in its segment as a whole word' % e["w"])
    tgt = langs[0] if langs else ""
    if kind == "term":
        if tgt and tgt != text_lang and not _str(e.get("t")):
            out.append('a term needs "t", its equivalent in %s' % tgt)
        if len(e["m"].split()) > EXPLAIN_WORDS + 2:
            out.append("a term's explanation has more than %d words" % (EXPLAIN_WORDS + 2))
    if kind == "abbr":
        if not abbr_entry_ok(e, text_lang):
            out.append('the full form does not give the abbreviation "%s" (%s)' % (e["w"], e.get("e") or e["m"]))
        if any(e.get(f) for f in ("x", "xt", "r")):
            out.append('an abbreviation has no "r", "x" or "xt"')
    else:
        r = e.get("r")
        # 1–10 from the producer; 100 and more: the reader's own order (a rebuild after All Words / All Terms was edited)
        if r is not None and not (isinstance(r, int) and not isinstance(r, bool) and (1 <= r <= 10 or r >= 100)):
            out.append('"r" is a whole number 1–10')
    if e.get("x"):
        if len(e["x"].split()) > EXAMPLE_WORDS:
            out.append("the example has more than %d words" % EXAMPLE_WORDS)
        if norm(e["x"]) in sentences:
            out.append("the example is a sentence of the text")
    if e.get("xt") and not e.get("x"):
        out.append('"xt" without "x"')
    o = e.get("o")
    if o is not None:
        if not isinstance(o, dict):
            out.append('"o" is an object {language: fields}')
        else:
            for l, v in o.items():
                if l not in langs[1:]:
                    out.append('"o" has %s, not one of the further explanation languages %s' % (l, langs[1:]))
                elif not isinstance(v, dict) or not all(isinstance(v.get(f), str) for f in v):
                    out.append('"o"."%s" is an object of strings' % l)
                elif kind == "word" and not _str(v.get("m")):
                    out.append('"o"."%s" needs "m"' % l)
    return out


def validate(data, segments, sentences=None):
    """Every rule a page's word meanings must keep. -> [problem dict {"key", "w", "problem"}]; [] when the data is right.
    segments: [{"key", "text", "lang"}]; sentences(texts, lang) -> [[sentence]] per text (optional: checks that no example is a sentence
    of the text)"""
    probs = []
    add = lambda key, w, p: probs.append({"key": key, "w": w, "problem": p})
    if not isinstance(data, dict):
        return [{"key": "", "w": "", "problem": "the data is not an object"}]
    langs = langs_of(data)
    if not langs:
        add("", "", '"langs" (the explanation languages) is missing')
    for f, ok in (("show", TRIGGERS), ("pos", POSITIONS)):
        if data.get(f) is not None and data[f] not in ok:
            add("", "", '"%s" is one of %s' % (f, ", ".join(ok)))
    if data.get("kinds") is not None and not (isinstance(data["kinds"], list) and set(data["kinds"]) <= set(KINDS)):
        add("", "", '"kinds" is a list of %s' % ", ".join(KINDS))
    seg = {s["key"]: s for s in segments}
    sents = set()
    if sentences:
        for s in segments:
            sents |= {norm(x) for x in sentences([s["text"]], s.get("lang") or data.get("src") or "")[0]}
    seen = {}
    for g in ("items", "more"):
        v = data.get(g) or {}
        if not isinstance(v, dict):
            add("", "", '"%s" is an object {segment key: [entry]}' % g); continue
        for key, entries in v.items():
            if key not in seg:
                add(key, "", "no segment has this key"); continue
            if not isinstance(entries, list):
                add(key, "", "the entries are a list"); continue
            s = seg[key]
            lang = s.get("lang") or data.get("src") or ""
            for e in entries:
                for p in entry_problems(e, s["text"], lang, langs, sents):
                    add(key, e.get("w", "") if isinstance(e, dict) else "", p)
                if isinstance(e, dict) and _str(e.get("w")):
                    lm = (lang, lemma(e))
                    if lm in seen and seen[lm] != (key, g, id(e)):
                        add(key, e["w"], "listed twice (also in %s)" % seen[lm][0])
                    seen.setdefault(lm, (key, g, id(e)))
    removed = {str(x).lower() for x in data.get("removed") or []}
    for (lang, lm), (key, _, _) in seen.items():
        if lm in removed:
            add(key, lm, "removed by the reader but listed")
    return probs


def drop_invalid(groups, segments, langs, src=""):
    """Entries a rule rejects are dropped (a page made under an older rule, rebuilt). -> (the groups, how many were dropped)"""
    seg, n = {s["key"]: s for s in segments}, 0
    out = {}
    for k, v in (groups or {}).items():
        s = seg.get(k)
        keep = [e for e in v if s and not entry_problems(e, s["text"], s.get("lang") or src, langs)]
        n += len(v) - len(keep)
        if keep:
            out[k] = keep
    return out, n


def format_problems(probs, limit=40):
    lines = ["%s%s: %s" % (p["key"] or "(data)", (" “%s”" % p["w"]) if p["w"] else "", p["problem"]) for p in probs[:limit]]
    if len(probs) > limit:
        lines.append("… and %d more" % (len(probs) - limit))
    return "\n".join(lines)
