# data.py - the word meanings data a page embeds (README.md "Data") and its checks. Both producers (an AI engine through
# engine.py, an agent writing the JSON) go through validate(): the build stops on a violation.
#   segments: [{"key": "a0-0:1", "text": "…", "lang": "de"}]  the page's text segments (a paragraph or smaller), in document order
#   data: {"v": 2, "src", "langs", "lang", "kinds", "text_langs", "items", "more", "removed", "h", …}
import hashlib, re

from word_entry import LANG_FIELDS, VERSION, entry_problems, kinds_on, langs_of, normalize  # noqa: F401  (the entry: kelime-verisi)
from word_entry.entry import _str

from .rules import (cands_of, norm_ranges, EXAMPLE_WORDS, EXPLAIN_WORDS, KINDS, MARK, MEANING_WORDS, POSITIONS, TRIGGERS, WORD_LEVELS,
                    abbr_entry_ok, kind_of, lemma, level_of, level_ok, meaning_words, norm, stands_in)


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


def own_text(e, segment):
    """The text an entry stands in: its segment's, or its own sentence "s" when it was asked for at a place that is no segment of the
    source (a figure's caption, a text a script writes, an AI's answer). -> (text, language or None); (None, None) when it has neither"""
    text = segment["text"] if segment else None
    if isinstance(e, dict) and _str(e.get("s")) and _str(e.get("w")) and (text is None or not stands_in(e["w"], text)):
        return e["s"], e.get("sl")
    return text, None


def own_entries(groups):
    """{key: [entries with a sentence of their own]}: a rebuild keeps them, no segment of the source has them"""
    out = {k: [e for e in v if isinstance(e, dict) and _str(e.get("s"))] for k, v in (groups or {}).items() if isinstance(v, list)}
    return {k: v for k, v in out.items() if v}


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
            if not isinstance(entries, list):
                add(key, "", "the entries are a list"); continue
            s = seg.get(key)
            if s is None and not (entries and all(isinstance(e, dict) and _str(e.get("s")) for e in entries)):
                add(key, "", "no segment has this key"); continue
            for e in entries:
                text, own = own_text(e, s)
                lang = own or (s or {}).get("lang") or data.get("src") or ""
                for p in entry_problems(e, text, lang, langs, sents, expl_langs):
                    add(key, e.get("w", "") if isinstance(e, dict) else "", p)
                if isinstance(e, dict) and _str(e.get("w")) and (e.get("l") is None or isinstance(e.get("l"), str)):
                    lm = (lang, lemma(e))
                    if lm in seen and seen[lm] != (key, g, id(e)):
                        add(key, e["w"], "listed twice (also in %s)" % seen[lm][0])
                    seen.setdefault(lm, (key, g, id(e)))
    removed = {str(x).lower() for x in data.get("removed") or []}
    for (lang, lm), (key, _, _) in seen.items():
        if lm in removed:
            add(key, lm, "removed by the reader but listed")
    # the reader's requests a rebuild could not fill (Add Meaning; engine.requested_meanings): {k, w, why[, lang, s, detail]}
    rq = data.get("requested")
    if rq is not None:
        why = ("gone", "listed", "kind", "engine", "check", "lang")
        if not isinstance(rq, list):
            add("", "", '"requested" is a list of {"k", "w", "why"}')
        else:
            for r in rq:
                if not (isinstance(r, dict) and _str(r.get("k")) and _str(r.get("w"))):
                    add("", "", 'a "requested" entry needs "k" and "w"')
                elif r.get("why") is not None and r["why"] not in why:
                    add(r["k"], r["w"], '"why" is one of %s' % ", ".join(why))
    return probs


def drop_invalid(groups, segments, langs, src="", sentences=None, gone=None, expl_langs=()):
    """Entries a rule rejects are dropped (a page made under an older rule, rebuilt). -> (the groups, how many were dropped);
    gone (a set): the keys of the segments that lost an entry are added, so that a producer asks them again"""
    seg, n = {s["key"]: s for s in segments}, 0
    sents = text_sentences(segments, sentences, src)
    out = {}
    for k, v in (groups or {}).items():
        s = seg.get(k)
        keep = []
        for e in v:
            text, own = own_text(e, s)
            if text is not None and not entry_problems(e, text, own or (s or {}).get("lang") or src, langs, sents, expl_langs):
                keep.append(e)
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
