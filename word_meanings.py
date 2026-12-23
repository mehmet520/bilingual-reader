# word_meanings.py - the meaning of the words worth teaching in a text, written by an AI engine while the reading file is made
# (Settings > Words, --word-meanings): for every source paragraph a list of {w: the word as it stands in the sentence, l: its
# dictionary form, m: its meaning in that sentence, r: how much it is worth teaching (5 most … 1 least)}. The page embeds the lists
# (buildinfo "words"), its word window and the "Words and Terms" section at the end of each text show them without the app and
# without a network (the phone too). Only words that really occur in their sentence are kept; a malformed answer leaves that part
# without meanings (a warning event).
# How many: a range per file, separately for words and terms (--word-range 10-15, --term-range 0-5; the
# user's choice, 22.12.2026). The engine gives candidates ranked by r; the most worth teaching are kept up to the maximum; below the
# minimum it is asked once more. A safety limit of 30 per 1000 words never goes below the minimum. A rebuilt page keeps its lists:
# a larger range only adds (the lemmas it has are not asked again), a smaller one removes the least worth teaching.
# A technical text gets its specialised terms explained in its own language (at most 10 words) with a short equivalent in the
# meanings' language ("k": "term", "t"); an answer whose terms lack the equivalent goes to the next engine. Word level
# (--word-level; default B1): words at that CEFR level or above, independent of the translation's level. Text type (--text-type):
# auto (the engine decides), technical or general (the user decides; for one reader an IT article is general). The meanings are
# written in tgt: Meanings In, or the first translation language.
#   meanings(folder, src, tgt, engines, keys=None, emit, claude_host, level, text_type, ranges, have, technical)
#     -> ({key: [{"w", "l", "m", "k", "t", "r"}]}, report)
import json, math, os, re

import translate_engines as E
from translation_check import _ask, _blocks, _sentences

BATCH = 30
MAX_WORDS = 2                                     # per sentence: a reader looks up a few words, not every unknown one
PER_1000 = 30                                     # a safety limit per 1000 words; never below the user's minimum
RANGES = {"words": (10, 15), "terms": (0, 5)}     # per file (Settings > Words); the user sets them
EXPLAIN_WORDS = 10                                # a term's explanation: longer ones are cut ("…")

WORD_LEVELS = ("A2", "B1", "B2", "C1", "C2")    # the word level: words at this CEFR level or above (Settings > Words)
REFERENCE = {"de": "the Goethe-Institut word lists and Profile deutsch", "en": "the English Vocabulary Profile",
             "es": "the Plan Curricular del Instituto Cervantes", "fr": "the Référentiel FLE / DELF word lists",
             "nl": "the CEFR word lists of Dutch as a second language (NT2)"}
NEVER = ("Never list: everyday words; words a learner below that level already knows; internationally known words that look "
         "almost the same in many languages (Internet, E-Mail, App, Smartphone, Computer, Passwort, Video, Hotel, Taxi …); names "
         "and numbers.")
TEXT_TYPES = ("auto", "technical", "general")


def technical_prompt(src, sample):
    return ("This is a classification task. Do not run commands or read files.\n"
            f"Is the following {E.LANG_NAME.get(src, src)} text written in the language of a specialist field (physics, IT, "
            "medicine, law, engineering, finance …) for adult readers, using that field's terminology? A text for children or "
            "school, a children's encyclopedia, a news report for the general public, a popular explanation or a text in plain or "
            "easy language is not technical, even when its topic is. Reply only with JSON {\"technical\": true} or "
            "{\"technical\": false}.\n" + json.dumps({"text": sample}, ensure_ascii=False))


def prompt(src, tgt, items, level="B1", technical=False, aim=(3, 0), avoid=(), more=False):
    """aim: (words, terms) wanted from this part; avoid: dictionary forms already listed; more: the second request (below the minimum)"""
    level = level if level in WORD_LEVELS else "B1"
    below = "A1" if level == "A2" else "A1–" + WORD_LEVELS[WORD_LEVELS.index(level) - 1]
    sl, tl = E.LANG_NAME.get(src, src), E.LANG_NAME.get(tgt, tgt)
    ref = f" Judge the level of a {sl} word by {REFERENCE[src]}." if src in REFERENCE else ""
    pick = (f"Choose only words worth teaching to a learner who knows the {sl} words of CEFR {below}: words of CEFR level "
            f"{level} or higher.{ref} " + NEVER)
    if more:
        pick += " The text still needs more: this time also words slightly below that level may be given."
    rank = (" Give each entry \"r\": how much it is worth teaching to this learner, 5 most … 1 least. Most sentences get no entry "
            "at all: return an empty list for them.")
    word = f"\"k\": \"word\", \"m\": the meaning in this sentence in {tl}, short (1–4 words)"
    if technical:
        what = (f"This is a technical text. Give two kinds of entries. (1) Specialised terms of the field that such a learner "
                f"would not know, at most one per sentence, about {aim[1]} in all: \"k\": \"term\", \"m\": a short explanation in "
                f"{sl} (at most {EXPLAIN_WORDS} words), \"t\": its usual equivalent in {tl} (1–3 words; always give it). A word "
                f"that is also used in everyday language (Lava, Kraft, Strom …) is not a term. (2) Rare non-technical words, at "
                f"most one per sentence, about {aim[0]} in all: {word}. " + pick)
    else:
        what = f"Give at most {MAX_WORDS} words per sentence, about {aim[0]} in all: {word}. " + pick
    if avoid:
        what += " Already listed, do not give again: " + ", ".join(sorted(avoid)[:200]) + "."
    return ("This is a vocabulary task, not a translation. Do not run commands or read files.\n" + what + rank +
            " For each word give \"w\": the word exactly as it stands in the sentence, \"l\": its dictionary form (German "
            "nouns with der/die/das, verbs in the infinitive). Names and numbers are never listed. Reply only with JSON "
            "{\"s\":[{\"id\":\"...\",\"w\":[{\"w\":\"...\",\"l\":\"...\",\"m\":\"...\",\"k\":\"word\",\"r\":3}]}]} with every id "
            "exactly once.\n" + json.dumps({"items": items}, ensure_ascii=False))


def mock(text, tgt):
    """Test engine: words of 8 or more letters at word level B1 (7 at A2 … 11 at C2; two per sentence), the lower-case form as the
    dictionary form, r = 5 for 12 letters or more, else 3. Technical when the text has "Quanten"; then one term per sentence (its
    explanation "(Erklärung) <word>", its equivalent "[<tgt>] <word> (<tgt>)") and its second long word as a word.
    OKUMA_MOCK_WORDS=badjson: no JSON; noterm: terms without the equivalent"""
    if os.environ.get("OKUMA_MOCK_WORDS") == "badjson":
        return "no"
    d = json.loads(text.rstrip().splitlines()[-1])
    if "text" in d:
        return json.dumps({"technical": "Quanten" in d["text"]})
    tech = "This is a technical text" in text
    lv = re.search(r"words of CEFR level (\w\w) or higher", text)
    n = 7 + WORD_LEVELS.index(lv.group(1)) if lv else 8         # a higher word level: longer (rarer) words
    if "slightly below that level" in text:
        n -= 2
    avoid = set(re.findall(r"Already listed, do not give again: (.*?)\.(?: |$)", text)[0].split(", ")) if "Already listed" in text else set()
    out = []
    for x in d["items"]:
        ws = [w for w in dict.fromkeys(re.findall(r"\w{%d,}" % n, x["t"])) if w.lower() not in avoid]
        r = lambda w: 5 if len(w) >= 12 else 3
        if tech:
            es = [{"w": w, "l": w.lower(), "k": "term", "m": "(Erklärung) " + w, "r": r(w)} |
                  ({} if os.environ.get("OKUMA_MOCK_WORDS") == "noterm" else {"t": "[%s] %s (%s)" % (tgt, w.lower(), tgt)}) for w in ws[:1]]
            es += [{"w": w, "l": w.lower(), "k": "word", "m": "[%s] %s" % (tgt, w.lower()), "r": r(w)} for w in ws[1:2]]
        else:
            es = [{"w": w, "l": w.lower(), "k": "word", "m": "[%s] %s" % (tgt, w.lower()), "r": r(w)} for w in ws[:MAX_WORDS]]
        out.append({"id": x["id"], "w": es})
    return json.dumps({"s": out})


def parse(reply, ids):
    t = re.sub(r"^```(?:json)?\s*|\s*```$", "", (reply or "").strip())
    a, b = t.find("{"), t.rfind("}")
    if a < 0 or b <= a:
        raise ValueError("no JSON")
    d = json.loads(t[a:b + 1]).get("s")
    if not isinstance(d, list):
        raise ValueError("no list")
    out = {}
    for x in d:
        if isinstance(x, dict) and str(x.get("id")) in ids and isinstance(x.get("w"), list):
            out[str(x["id"])] = [w for w in x["w"] if isinstance(w, dict) and all(isinstance(w.get(k), str) and w[k].strip() for k in ("w", "m"))]
    if not out:
        raise ValueError("no answer for the ids asked")
    return out


MARK = re.compile(r"\[[a-z]{2,3}(?::[A-Za-z0-9]+)?\]\s*")   # "[tr]", "[tr:B1]": an engine's or the test engine's tags, never shown


def check_terms(got, src, tgt, stats):
    """An answer whose terms mostly lack the equivalent in the meanings' language does not follow the instructions: ValueError
    (the next engine is asked); single terms without it are dropped; explanations longer than EXPLAIN_WORDS + 2 words are cut"""
    terms = [w for v in got.values() for w in v if w.get("k") == "term"]
    if src != tgt:
        bad = [w for w in terms if not (isinstance(w.get("t"), str) and MARK.sub("", w["t"]).strip())]
        stats["terms"] += len(terms); stats["no_equivalent"] += len(bad)
        if len(terms) >= 2 and len(bad) * 2 >= len(terms):
            raise ValueError("%d of %d terms without an equivalent in %s" % (len(bad), len(terms), tgt))
        for k in got:
            got[k] = [w for w in got[k] if w.get("k") != "term" or not any(w is b for b in bad)]
    for v in got.values():
        for w in v:
            if w.get("k") == "term" and len(w["m"].split()) > EXPLAIN_WORDS + 2:
                w["m"] = " ".join(w["m"].split()[:EXPLAIN_WORDS]).rstrip(",;:") + " …"; stats["long"] += 1
    return got


def is_technical(names, src, text, claude_host=None):
    """The first request: is the document technical? (False when no engine answers)"""
    for name in names:
        try:
            reply = mock(technical_prompt(src, text[:3000]), "") if name == "mock" else _ask(name, technical_prompt(src, text[:3000]), claude_host)
            t = reply[reply.find("{"):reply.rfind("}") + 1]
            return bool(json.loads(t).get("technical"))
        except (E.EngineError, ValueError, OSError, KeyError, TypeError):
            continue
    return False


def unit_of(key):
    """What a range counts over: the whole file. Per text ("## " part) was too many: a news page's subheadings are texts too
    (tagesschau.de: 7 parts, so 70–105 words with 10–15 each)"""
    return ""


def norm_ranges(ranges):
    out = {}
    for kind, (lo, hi) in RANGES.items():
        v = (ranges or {}).get(kind) or (lo, hi)
        a, b = max(0, int(v[0])), max(0, int(v[1]))
        out[kind] = (min(a, b), max(a, b))
    return out


def limits(ranges, words):
    """(min, max) per kind for a text of this many words: the safety limit of PER_1000 never goes below the minimum"""
    cap = max(3, round(words * PER_1000 / 1000))
    return {k: (lo, max(lo, min(hi, cap))) for k, (lo, hi) in ranges.items()}


def select(blocks, have, found, ranges):
    """The lists: per text and kind the entries most worth teaching (r, then document order) up to the maximum, in document order.
    have: {key: [entry]} already on the page; found: [(key, sentence index, entry)] new candidates"""
    order, text = {k: i for i, (k, _) in enumerate(blocks)}, dict(blocks)
    at = lambda k, e: (order.get(k, 1e9), text.get(k, "").find(e["w"]))       # document order: the paragraph, then the place in it
    words = {}
    for k, t in blocks:
        words[unit_of(k)] = words.get(unit_of(k), 0) + len(re.findall(r"\w+", t))
    pool = {}                                                    # (text, kind) -> [(r, order, key, sentence, entry)]
    for k, v in (have or {}).items():
        for j, e in enumerate(v):
            pool.setdefault((unit_of(k), "term" if e.get("k") == "term" else "word"), []).append((e.get("r", 3), at(k, e) + (j,), k, None, e))
    for j, (k, si, e) in enumerate(found):
        pool.setdefault((unit_of(k), "term" if e.get("k") == "term" else "word"), []).append((e.get("r", 3), at(k, e) + (j,), k, si, e))
    out, per_sentence, counts = {}, {}, {}
    for (txt, kind), v in pool.items():
        hi = limits(ranges, words.get(txt, 0))[kind + "s"][1]
        best = sorted(v, key=lambda x: (-x[0], x[1]))[:hi]
        counts[(txt, kind)] = len(best)
        for _, o, k, si, e in sorted(best, key=lambda x: x[1]):
            out.setdefault(k, []).append(e)
            if si is not None:
                per_sentence[(k, si)] = per_sentence.get((k, si), 0) + 1
    out = {k: out[k] for k in sorted(out, key=lambda k: order.get(k, 1e9))}
    return out, counts, max(per_sentence.values(), default=0), words


def meanings(folder, src, tgt, engines, keys=None, emit=lambda e: None, claude_host=None, level=None, text_type="auto",
             ranges=None, have=None, technical=None):
    """keys: the paragraphs to ask about (None: all); have: the page's lists, kept (their lemmas are not asked again);
    technical: the page's earlier decision (None: asked when the text type is auto)"""
    names = [e for e in engines if e != "apple"]
    ranges = norm_ranges(ranges)
    report = {"engine": None, "sentences": 0, "words": 0, "failed": [], "chars_in": 0, "chars_out": 0, "technical": False,
              "engines": {}, "ranges": {k: list(v) for k, v in ranges.items()}}
    with open(os.path.join(folder, src + ".md"), encoding="utf-8") as f:
        blocks = _blocks(f.read())
    have = {k: v for k, v in (have or {}).items() if k in dict(blocks)}
    level = level if level in WORD_LEVELS else "B1"
    report["level"] = level
    report["text_type"] = text_type if text_type in TEXT_TYPES else "auto"
    ask = [(k, t) for k, t in blocks if keys is None or k in keys]
    if text_type in ("technical", "general"):                   # the user's choice overrides the engine
        technical = text_type == "technical"
    elif technical is None:
        technical = is_technical(names, src, " ".join(t for _, t in blocks), claude_host) if ask and names else False
    report["technical"] = bool(technical)
    lemmas = {(e.get("l") or e["w"]).strip().lower() for v in have.values() for e in v}
    found, per_sent = [], {}                                     # per_sent: (key, sentence, kind) -> entries, over both requests

    def ask_engine(part_blocks, aim_of, more=False):
        """Asks about these blocks in batches; adds the candidates that stand in their sentence to found"""
        sents = _sentences([t for _, t in part_blocks], src)
        items = [{"id": "%d.%d" % (bi, si), "t": s} for bi, ss in enumerate(sents) for si, s in enumerate(ss)]
        report["sentences"] += len(items)
        emit({"event": "progress", "stage": "words", "done": 0, "total": len(items)})
        got = {}
        for b0 in range(0, len(items), BATCH):
            part = items[b0:b0 + BATCH]
            aim = aim_of([part_blocks[int(x["id"].split(".")[0])][0] for x in part], [x["t"] for x in part])
            avoid = {l for l in lemmas} if lemmas else ()
            p = prompt(src, tgt, part, level, technical, aim, avoid, more)
            for name in names:
                st = report["engines"].setdefault(name, {"answers": 0, "rejected": 0, "terms": 0, "no_equivalent": 0, "long": 0})
                try:
                    reply = mock(p, tgt) if name == "mock" else _ask(name, p, claude_host)
                    g = check_terms(parse(reply, {x["id"] for x in part}), src, tgt, st)
                    got.update(g)
                    st["answers"] += 1
                    report["chars_in"] += len(p); report["chars_out"] += len(reply)
                    report["engine"] = report["engine"] or name
                    break
                except (E.EngineError, ValueError, OSError, KeyError, TypeError) as e:
                    st["rejected"] += 1
                    report["failed"].append(("%s: %s" % (name, e))[:200])
            else:
                emit({"event": "warning", "code": "words_failed", "detail": "; ".join(report["failed"][-2:])[:300]})
            emit({"event": "progress", "stage": "words", "done": min(b0 + BATCH, len(items)), "total": len(items)})
        for bi, (k, text) in enumerate(part_blocks):
            for si, s_ in enumerate(sents[bi]):
                for w in got.get("%d.%d" % (bi, si), []):
                    ws, kind = w["w"].strip(), ("term" if w.get("k") == "term" and technical else "word")
                    lm = (w.get("l") or "").strip()
                    if ws not in s_ or (lm or ws).lower() in lemmas or per_sent.get((k, si, kind), 0) >= (1 if technical else MAX_WORDS):
                        continue                                         # only words that stand in their sentence, each lemma once
                    e = {"w": ws, "m": MARK.sub("", w["m"]).strip()} | ({"l": lm} if lm and lm != ws else {})
                    if kind == "term":
                        e["k"] = "term"
                        t = MARK.sub("", w.get("t") or "").strip() if isinstance(w.get("t"), str) else ""
                        if t and t.lower() != ws.lower():
                            e["t"] = t                                   # a term's equivalent in the meanings' language
                    r = w.get("r")
                    e["r"] = max(1, min(5, int(r))) if isinstance(r, (int, float)) or (isinstance(r, str) and r.isdigit()) else 3
                    if e["m"]:
                        per_sent[(k, si, kind)] = per_sent.get((k, si, kind), 0) + 1; lemmas.add((lm or ws).lower())
                        found.append((k, si, e))

    words_of = {}
    for k, t in blocks:
        words_of[unit_of(k)] = words_of.get(unit_of(k), 0) + len(re.findall(r"\w+", t))

    def aim_of(ks, sents, want=None):
        """How many words and terms to ask from a part: its share of each text's maximum (or of what is missing), with room to choose"""
        aw = at = 0.0
        for k, s in zip(ks, sents):
            n, txt = len(re.findall(r"\w+", s)), unit_of(k)
            lim = limits(ranges, words_of.get(txt, 1))
            w_, t_ = (want or {}).get(txt, (lim["words"][1], lim["terms"][1]))
            aw += w_ * n / max(words_of.get(txt, 1), 1); at += t_ * n / max(words_of.get(txt, 1), 1)
        return (math.ceil(aw * 1.5), math.ceil(at * 1.5) if technical else 0)

    if ask and names:
        ask_engine(ask, aim_of)
        out, counts, _, _ = select(blocks, have, found, ranges)
        # below the minimum: once more, for the texts that need it, without the lemmas already found
        short = {}
        for txt, n in words_of.items():
            lim = limits(ranges, n)
            need_w = lim["words"][0] - counts.get((txt, "word"), 0)
            need_t = (lim["terms"][0] - counts.get((txt, "term"), 0)) if technical else 0
            if need_w > 0 or need_t > 0:
                short[txt] = (max(need_w, 0), max(need_t, 0))
        if short:
            ask_engine([(k, t) for k, t in blocks if unit_of(k) in short], lambda ks, ss: aim_of(ks, ss, short), more=True)
    out, counts, report["max_per_sentence"], _ = select(blocks, have, found, ranges)
    report["words"] = sum(len(v) for v in out.values())
    report["source_words"] = sum(words_of.values())
    report["counts"] = {"%s %s" % k: v for k, v in counts.items()}
    return out, report


def still_valid(md, words):
    """A rebuilt page's lists: the paragraphs whose words still all stand in them, and the keys that need new ones"""
    have = dict(_blocks(md))
    keep = {k: v for k, v in (words or {}).items() if k in have and all(w["w"] in have[k] for w in v)}
    return keep, [k for k in have if k not in keep]


def texts_needing_more(md, keep, ranges, old_ranges, technical):
    """On a rebuild with another range: the texts whose lists must grow (below the new minimum, or a larger maximum than the page
    was made with); none when the range is the page's own (its texts gave what they had)"""
    ranges, old = norm_ranges(ranges), norm_ranges(old_ranges) if old_ranges else None
    if old == ranges:
        return set()
    words, count = {}, {}
    for k, t in _blocks(md):
        words[unit_of(k)] = words.get(unit_of(k), 0) + len(re.findall(r"\w+", t))
    for k, v in (keep or {}).items():
        for e in v:
            kind = "term" if e.get("k") == "term" else "word"
            count[(unit_of(k), kind)] = count.get((unit_of(k), kind), 0) + 1
    out = set()
    for txt, n in words.items():
        lim = limits(ranges, n)
        for kind in ("word", "term") if technical else ("word",):
            c, (lo, hi) = count.get((txt, kind), 0), lim[kind + "s"]
            grew = old is None or hi > limits(old, n)[kind + "s"][1]
            if c < lo or (grew and c < hi):
                out.add(txt)
    return out
