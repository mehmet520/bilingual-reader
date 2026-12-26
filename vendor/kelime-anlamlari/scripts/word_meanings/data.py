# data.py - the word meanings data a page embeds (README.md "Data") and its checks. Both producers (an AI engine through
# engine.py, an agent writing the JSON) go through validate(): the build stops on a violation.
#   segments: [{"key": "a0-0:1", "text": "…", "lang": "de"}]  the page's text segments (a paragraph or smaller), in document order
#   data: {"v": 2, "src", "langs", "lang", "kinds", "text_langs", "items", "more", "removed", "h", …}
import hashlib, re

from .rules import (cands_of, norm_ranges, EXAMPLE_WORDS, EXPLAIN_WORDS, KINDS, MARK, MEANING_WORDS, POSITIONS, TRIGGERS, WORD_LEVELS,
                    abbr_entry_ok, kind_of, lemma, level_of, level_ok, meaning_words, norm, stands_in)

VERSION = 2
# the fields of an entry that are in an explanation language, per kind; further explanation languages repeat them in "o"
LANG_FIELDS = {"word": ("m", "xt"), "term": ("t", "xt", "d"), "abbr": ("t",)}   # d: a term's explanation in that language


def langs_of(data):
    """The explanation languages: "langs", else the one "lang" of a page made before the list"""
    d = data if isinstance(data, dict) else {}
    v = d.get("langs") if isinstance(d.get("langs"), list) else ([d["lang"]] if isinstance(d.get("lang"), str) and d.get("lang") else [])
    return [x for x in v if isinstance(x, str) and x]


def kinds_on(data):
    """The kinds switched on: "kinds", else words and terms, and abbreviations when "abbr" is true (pages made before the list)"""
    d = data or {}
    if isinstance(d.get("kinds"), list):
        return [k for k in KINDS if k in d["kinds"]]
    return [k for k in KINDS if k != "abbr" or d.get("abbr") is True]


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


def entry_problems(e, text, text_lang, langs, sentences=(), expl_langs=()):
    """What is wrong with one entry of a segment ([] when nothing): text is the segment's text, text_lang its language,
    langs the explanation languages, sentences the text's sentences (normalised: an example must be none of them).
    A word is complete: "r", an example "x" and, in every explanation language other than the text's, the example's translation
    "xt" and its meaning "m" (1–4 words). A term: "r" and, in every explanation language other than the text's, its equivalent
    "t"; an example is optional (with one, its translations too); expl_langs (the data's "term_expl_langs", the host asks): its
    explanation "d" in these explanation languages too. The first explanation language's fields flat in the entry, the others'
    in "o", which is required for them"""
    if not isinstance(e, dict):
        return ["not an object"]
    out = []
    if not (_str(e.get("w")) and _str(e.get("m"))):
        return ['"w" and "m" are required']
    k = e.get("k")
    if k not in (None, "word", "term", "abbr"):
        out.append('"k" is "word", "term" or "abbr"')
    kind = kind_of(e)
    for f in ("l", "t", "x", "xt", "e", "al", "d"):
        if e.get(f) is not None and not isinstance(e[f], str):
            out.append('"%s" is a string' % f)
    if out:
        return out
    if any(MARK.search(e.get(f) or "") for f in ("w", "l", "m", "t", "x", "xt", "e", "d")):
        out.append("an engine tag ([tr], [tr:B1]) in a field")
    if not stands_in(e["w"], text):
        out.append('"%s" does not stand in its segment as a whole word' % e["w"])
    tgt = langs[0] if langs else ""
    if kind == "term":
        if tgt and tgt != text_lang and not _str(e.get("t")):
            out.append('a term needs "t", its equivalent in %s' % tgt)
        if len(e["m"].split()) > EXPLAIN_WORDS:
            out.append("a term's explanation has more than %d words" % EXPLAIN_WORDS)
        if tgt in expl_langs and tgt != text_lang and not _str(e.get("d")):
            out.append('a term needs "d", its explanation in %s (the page asks for it: "term_expl_langs")' % tgt)
        if _str(e.get("d")) and len(e["d"].split()) > EXPLAIN_WORDS:
            out.append("a term's explanation has more than %d words" % EXPLAIN_WORDS)
    if kind == "abbr":
        if not abbr_entry_ok(e, text_lang):
            out.append('the full form does not give the abbreviation "%s" (%s)' % (e["w"], e.get("e") or e["m"]))
        if any(e.get(f) for f in ("x", "xt", "r")):
            out.append('an abbreviation has no "r", "x" or "xt"')
    else:
        r = e.get("r")
        # 1–10 from the producer; 100 and more: the reader's own order (a rebuild after All Words / All Terms was edited)
        if not (isinstance(r, int) and not isinstance(r, bool) and (1 <= r <= 10 or r >= 100)):
            out.append('"r" is a whole number 1–10' + ("" if r is not None else ' (missing)'))
        if not _str(e.get("x")):
            if kind == "word":                 # a term is explained, not taught: its example is optional
                out.append('a word needs "x", an example sentence of its own in the text\'s language')
        elif tgt and tgt != text_lang and not _str(e.get("xt")):
            out.append('a %s needs "xt", the example\'s translation in %s' % (kind, tgt))
        if kind == "word" and meaning_words(e["m"]) > MEANING_WORDS:
            out.append("a word's meaning has more than %d words" % MEANING_WORDS)
        o_ = e.get("o") if isinstance(e.get("o"), dict) else {}
        for l in langs[1:]:                    # every further explanation language, also when "o" is missing; the entry's own
            if l == text_lang:                 # text language needs none (the word, its explanation and example are in it)
                continue
            v = o_.get(l) if isinstance(o_.get(l), dict) else None
            if v is None:
                out.append('"o"."%s" is missing: the %s fields in %s' % (l, "word's" if kind == "word" else "term's", l))
                continue
            if e.get("x") and not _str(v.get("xt")):
                out.append('"o"."%s" needs "xt", the example\'s translation in %s' % (l, l))
            if kind == "word" and _str(v.get("m")) and meaning_words(v["m"]) > MEANING_WORDS:
                out.append("\"o\".\"%s\": a word's meaning has more than %d words" % (l, MEANING_WORDS))
            if kind == "term" and l in expl_langs and not _str(v.get("d")):
                out.append('a term needs "o"."%s"."d", its explanation in %s (the page asks for it: "term_expl_langs")' % (l, l))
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
                else:                              # the same rules as the first explanation language
                    if any(MARK.search(v.get(f) or "") for f in v):
                        out.append('an engine tag ([tr], [tr:B1]) in "o"."%s"' % l)
                    if any(f in v and not _str(v[f]) for f in v):
                        out.append('an empty field in "o"."%s"' % l)
                    if kind == "word" and l != text_lang and not _str(v.get("m")):
                        out.append('"o"."%s" needs "m"' % l)
                    if kind == "term" and l != text_lang and not _str(v.get("t")):
                        out.append('a term needs "o"."%s"."t", its equivalent in %s' % (l, l))
                    if v.get("xt") and not e.get("x"):
                        out.append('"o"."%s"."xt" without "x"' % l)
    return out


def text_sentences(segments, sentences, src=""):
    """The normalised sentences of all segments (one call of the splitter per language) -> set"""
    out = set()
    if sentences:
        by = {}
        for s in segments:
            by.setdefault(s.get("lang") or src, []).append(s["text"])
        for lang, texts in by.items():
            out |= {norm(x) for ss in sentences(texts, lang) for x in ss}
    return out


def validate(data, segments, sentences=None):
    """Every rule a page's word meanings must keep. -> [problem dict {"key", "w", "problem"}]; [] when the data is right.
    segments: [{"key", "text", "lang"}]; sentences(texts, lang) -> [[sentence]] per text (optional: checks that no example is a sentence
    of the text)"""
    probs = []
    add = lambda key, w, p: probs.append({"key": key, "w": w, "problem": p})
    if not isinstance(data, dict):
        return [{"key": "", "w": "", "problem": "the data is not an object"}]
    if data.get("langs") is not None and not (isinstance(data["langs"], list) and all(isinstance(x, str) and x for x in data["langs"])):
        add("", "", '"langs" is a list of language codes')
    langs = langs_of(data)
    if not langs:
        add("", "", '"langs" (the explanation languages) is missing')
    for f, ok in (("show", TRIGGERS), ("pos", POSITIONS)):
        if data.get(f) is not None and data[f] not in ok:
            add("", "", '"%s" is one of %s' % (f, ", ".join(ok)))
    tel = data.get("term_expl_langs")
    if tel is not None and not (isinstance(tel, list) and all(isinstance(x, str) and x in langs_of(data) for x in tel)):
        add("", "", '"term_expl_langs" is a list of explanation languages (a term\'s explanation "d" is asked in them)')
    expl_langs = tel if isinstance(tel, list) else ()
    if data.get("level") is not None and not level_ok(data["level"]):
        add("", "", '"level" is one of %s, or one per text language {"de": "C1", "en": "C2"}' % ", ".join(WORD_LEVELS))
    if data.get("kinds") is not None and not (isinstance(data["kinds"], list) and all(isinstance(k, str) for k in data["kinds"])
                                               and set(data["kinds"]) <= set(KINDS)):
        add("", "", '"kinds" is a list of %s' % ", ".join(KINDS))
    seg = {s["key"]: s for s in segments}
    sents = text_sentences(segments, sentences, data.get("src") or "")
    seen = {}
    for g in ("items", "more"):
        v = data.get(g)
        v = {} if v is None else v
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
                for p in entry_problems(e, s["text"], lang, langs, sents, expl_langs):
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


def drop_invalid(groups, segments, langs, src="", sentences=None, gone=None, expl_langs=()):
    """Entries a rule rejects are dropped (a page made under an older rule, rebuilt). -> (the groups, how many were dropped);
    gone (a set): the keys of the segments that lost an entry are added, so that a producer asks them again"""
    seg, n = {s["key"]: s for s in segments}, 0
    sents = text_sentences(segments, sentences, src)
    out = {}
    for k, v in (groups or {}).items():
        s = seg.get(k)
        keep = [e for e in v if s and not entry_problems(e, s["text"], s.get("lang") or src, langs, sents, expl_langs)]
        n += len(v) - len(keep)
        if gone is not None and len(keep) < len(v):
            gone.add(k)
        if keep:
            out[k] = keep
    return out, n


def rebuild_plan(prev, langs=None, level=None, text_type="auto", kinds=None, cands=None):
    """What a rebuild keeps of a page's data (prev) with the new settings; the same decision for every producer (Bilingual Reader,
    fill). -> {"renew": drop every kept entry, "full": ask every segment again, "technical": the earlier decision to keep (None: the
    engine decides again), "renew_langs": the text languages whose word level changed, "renew_other": the level changed for the
    languages neither level names}. Other explanation languages or another word level: renew (a level per text language, {"de":
    "C1", "en": "C2"}: only the languages whose level changed, renews(plan, lang)); another text type (except general, which only
    drops the terms), a kind switched on or more candidates per 1000 words than the page asked for: full."""
    prev = prev if isinstance(prev, dict) else {}
    out = {"renew": False, "full": False, "technical": None, "renew_langs": [], "renew_other": False}
    if not prev:
        return out
    if langs and langs_of(prev) and list(langs) != langs_of(prev):
        out.update(renew=True, full=True)
    old = prev.get("level")
    if level and old and level != old:
        named = set().union(*[{k.lower() for k in x if k != "*"} for x in (old, level) if isinstance(x, dict)])
        if not named:
            out.update(renew=True, full=True)
        else:
            out["renew_langs"] = sorted(l for l in named if level_of(old, l) != level_of(level, l))
            out["renew_other"] = level_of(old, "*") != level_of(level, "*")
            out["named"] = sorted(named)
    tt = text_type or "auto"
    if tt != prev.get("type", "auto") and tt != "general":
        out["full"] = True
    if kinds is not None and set(kinds) - set(kinds_on(prev)):
        out["full"] = True
    old_c = prev.get("cands") or cands_of(norm_ranges(prev.get("range")), None)
    if cands and any(cands[k] > old_c.get(k, cands[k]) for k in cands):
        out["full"] = True
    if tt == "auto" and prev.get("type", "auto") == "auto" and "term" in kinds_on(prev):
        out["technical"] = prev.get("technical", False)
    return out


def renews(plan, lang):
    """Whether a rebuild drops the kept entries of a text language and asks its segments again (rebuild_plan)"""
    l = (lang or "").lower()
    named = plan.get("named") or []
    return bool(plan.get("renew") or l in plan.get("renew_langs", []) or l[:2] in plan.get("renew_langs", [])
                or (plan.get("renew_other") and l not in named and l[:2] not in named))


def format_problems(probs, limit=40):
    lines = ["%s%s: %s" % (p["key"] or "(data)", (" “%s”" % p["w"]) if p["w"] else "", p["problem"]) for p in probs[:limit]]
    if len(probs) > limit:
        lines.append("… and %d more" % (len(probs) - limit))
    return "\n".join(lines)
