# engine.py - word meanings written by an AI engine: the request (prompt), the test engine (mock), reading and checking the
# answer, and the whole run over a page's segments (meanings). The engine call itself comes from the host: ask(name, prompt)
# -> reply text (Bilingual Reader: its engines; a study page: command_engine(), any command that reads the prompt on stdin).
# For every segment a list of {w: the word as it stands in the sentence, l: its dictionary form, m: its meaning in that sentence,
# r: how much it is worth teaching (10 most … 1 least), x: a short simple example sentence of the engine's own with the same
# meaning, xt: its translation}; terms (k "term") with their explanation in the text's language (m) and equivalent (t);
# abbreviations (k "abbr") with their full forms. Only entries that stand in their sentence and keep every rule of data.py are
# kept; a malformed answer leaves that part without meanings (a warning event).
# requested_meanings: the words a reader asked a meaning for on the page (Add Meaning), each filed by its kind with the same checks.
import json, math, os, re, subprocess

from word_entry import LANG_NAME

from .data import LANG_FIELDS, entry_problems
from .rules import (EXAMPLE_WORDS, EXPLAIN_WORDS, KINDS, MARK, PER_SENTENCE, TEXT_TYPES, WORD_LEVELS, abbr_entry_ok, cands_of,
                    kind_of, level_of, limits, meaning_words, MEANING_WORDS, norm, norm_ranges, select, stands_in)

BATCH = 30
REFERENCE = {"de": "the Goethe-Institut word lists and Profile deutsch", "en": "the English Vocabulary Profile",
             "es": "the Plan Curricular del Instituto Cervantes", "fr": "the Référentiel FLE / DELF word lists",
             "nl": "the CEFR word lists of Dutch as a second language (NT2)"}
NEVER = ("Never list: everyday words; words a learner below that level already knows; internationally known words that look "
         "almost the same in many languages (Internet, E-Mail, App, Smartphone, Computer, Passwort, Video, Hotel, Taxi …); names "
         "and numbers.")
ERRORS = (ValueError, OSError, KeyError, TypeError, AttributeError, subprocess.SubprocessError)


def technical_prompt(src, sample, lang_name=None):
    ln = lang_name or LANG_NAME
    return ("This is a classification task. Do not run commands or read files.\n"
            f"Is the following {ln.get(src, src)} text written in the language of a specialist field (physics, IT, "
            "medicine, law, engineering, finance …) for adult readers, using that field's terminology? A text for children or "
            "school, a children's encyclopedia, a news report for the general public, a popular explanation or a text in plain or "
            "easy language is not technical, even when its topic is. Reply only with JSON {\"technical\": true} or "
            "{\"technical\": false}.\n" + json.dumps({"text": sample}, ensure_ascii=False))


def prompt(src, tgt, items, level="B1", technical=False, aim=(3, 0), avoid=(), more=False, abbr=False, *, words=True,
           also=(), structure=False, lang_name=None, term_expl=False):
    """term_expl: a term's explanation also in the explanation languages ("d"); aim: (words, terms) wanted from this part at most; avoid: dictionary forms already listed; more: the second request;
    abbr: abbreviations too, in the same request; words: words asked (False: only terms or abbreviations); technical: terms
    asked; also: further explanation languages (their fields in "o"); structure: meanings that show how the word is built"""
    ln = lang_name or LANG_NAME
    level = level if level in WORD_LEVELS else "B1"
    below = "A1" if level == "A2" else "A1–" + WORD_LEVELS[WORD_LEVELS.index(level) - 1]
    sl, tl = ln.get(src, src), ln.get(tgt, tgt)
    ref = f" Judge the level of a {sl} word by {REFERENCE[src]}." if src in REFERENCE else ""
    pick = (f"Choose only words worth teaching to a learner who knows the {sl} words of CEFR {below}: words of CEFR level "
            f"{level} or higher.{ref} " + NEVER)
    if more:
        pick += " The text still needs more: this time also words slightly below that level may be given."
    rank = (" Give each entry \"r\": how much it is worth teaching to this learner, 10 most … 1 least; the list is a ranked list of "
            "candidates, the reader is shown the best of them. Sentences without such a word get an empty list.")
    struct = (f" Write each meaning so that it shows how the {sl} word is built and how a {sl} speaker perceives it (a reflexive "
              f"verb, a preposition or case it governs, a separable verb, the parts of a compound, a fixed phrase), not the natural "
              f"{tl} that hides this; the natural {tl} follows in parentheses, e.g. sich erinnern → \"kendine hatırlatmak "
              f"(hatırlamak)\", zuständig sein für → \"için yetkili olmak (-den sorumlu olmak)\". Never write \"=\" or \"…\"."
              ) if structure else ""
    word = f"\"k\": \"word\", \"m\": the meaning in this sentence in {tl}, short (1–4 words)"
    example = (f" For every word also \"x\": a short, simple {sl} example sentence of your own (at most 10 words) that uses the word "
               f"with the same meaning as in the text but is not taken from the text, and \"xt\": its translation into {tl}"
               + (" written the same structure-showing way" if structure else "") + "; a term needs no example (it is explained, "
               "not taught).")
    if term_expl and technical:
        example += f" For every term also \"d\": its explanation \"m\" written in {tl} (at most {EXPLAIN_WORDS} words)."
    term = (f"Specialised terms of the field that a university graduate from another field would need explained; never basic or "
            f"general words every educated reader knows (Funktion, System, Prozess, Daten, Energie, Methode, Analyse, Technologie, "
            f"Speicher), at most {PER_SENTENCE['term']} per sentence, up to {aim[1]} in all: \"k\": \"term\", \"m\": a "
            f"short explanation in {sl} (at most {EXPLAIN_WORDS} words), \"t\": its usual equivalent in {tl} (1–4 words; always "
            f"give it). An everyday word that the text uses in its field's technical sense is a term, never a word (in physics "
            f"Kraft, Feld, Ladung, Strom, Spannung, Leistung, Arbeit; in computing Speicher as a device part); used in its everyday "
            f"sense it is a word. The same word is never given as both.")
    if technical and words:
        what = (f"This is a technical text. Give two kinds of entries. (1) " + term + f" (2) Rare "
                f"non-technical words (never a word used here in the field's technical sense: that is a term), at most "
                f"{PER_SENTENCE['word']} per sentence, up to {aim[0]} in all: {word}. " + pick)
    elif technical:
        what = "This is a technical text. Give only " + term[0].lower() + term[1:]
    elif words:
        what = f"Give at most {PER_SENTENCE['word']} words per sentence, up to {aim[0]} in all: {word}. " + pick
    else:
        what = ""
    if abbr:                                     # abbreviations: in the same request, no extra call
        what += ((" Also abbreviations" if what else "Give only abbreviations") +
                 f" a reader of this text might not know, at most {PER_SENTENCE['abbr']} per sentence: \"k\": "
                 f"\"abbr\", \"al\": the code of the language the abbreviation comes from (en for DRAM in a {sl} text), \"e\": its full "
                 f"form in that language, whose word initials give the abbreviation (DRAM: Dynamic Random-Access Memory), \"m\": the "
                 f"full form in {sl} (the same as \"e\" when the abbreviation is {sl}), \"t\": the full form in {tl}; never common ones "
                 f"every reader knows (EU, USA, UNO, z. B., usw., e.g., km, kg, Nr.); no \"r\", \"x\" or \"xt\" for them.")
    if also:
        names = ", ".join(ln.get(l, l) for l in also)
        what += (f" Further explanation languages: {', '.join(also)}. For every entry also give \"o\": an object with one key per "
                 f"further language ({names}), each holding the same language-dependent fields in that language: for a word \"m\" "
                 f"and \"xt\", for a term \"t\"" + (" and \"d\"" if term_expl and technical else "") + " (\"xt\" when it has an example), "
                 f"for an abbreviation \"t\".")
    if avoid:
        what += " Already listed, do not give again: " + ", ".join(sorted(avoid)[:300]) + "."
    tail = (struct + example + rank) if (words or technical) else ""
    return ("This is a vocabulary task, not a translation. Do not run commands or read files.\n" + what + tail +
            " For each word give \"w\": the word exactly as it stands in the sentence, \"l\": its dictionary form (German "
            "nouns with der/die/das, verbs in the infinitive). Names and numbers are never listed. Reply only with JSON "
            "{\"s\":[{\"id\":\"...\",\"w\":[{\"w\":\"...\",\"l\":\"...\",\"m\":\"...\",\"k\":\"word\",\"r\":7,\"x\":\"...\",\"xt\":\"...\"}]}]} with every id "
            "exactly once.\n" + json.dumps({"items": items}, ensure_ascii=False))


def mock(text, tgt):
    """Test engine: words of 8 or more letters at word level B1 (7 at A2 … 11 at C2; three per sentence), the lower-case form as the
    dictionary form, r = 9 for 12 letters or more, else 5. Technical when the text has "Quanten"; then one term per sentence (its
    explanation "(Erklärung) <word>", its equivalent "[<tgt>] <word> (<tgt>)") and its other long words as words. Abbreviations:
    2–6 capital letters (EU and USA are common, never given). Further explanation languages: their fields "[<lang>] …" in "o".
    WORDS_MOCK (or OKUMA_MOCK_WORDS)=badjson: no JSON; noterm: terms without the equivalent; badabbr: a wrong full form the first
    time"""
    mode = os.environ.get("WORDS_MOCK") or os.environ.get("OKUMA_MOCK_WORDS")
    if mode == "badjson":
        return "no"
    d = json.loads(text.rstrip().splitlines()[-1])
    if "text" in d:
        return json.dumps({"technical": "Quanten" in d["text"]})
    if REQ_MARK in text:
        return _mock_requests(text, d, tgt, mode)
    tech = "This is a technical text" in text
    words = '"k": "word"' in text
    lv = re.search(r"words of CEFR level (\w\w) or higher", text)
    n = 7 + WORD_LEVELS.index(lv.group(1)) if lv else 8         # a higher word level: longer (rarer) words
    if "slightly below that level" in text:
        n -= 2
    avoid = set(re.findall(r"Already listed, do not give again: (.*?)\.(?: |$)", text)[0].split(", ")) if "Already listed" in text else set()
    also = re.search(r"Further explanation languages: ([a-z, ]+)\.", text)
    also = also.group(1).split(", ") if also else []
    out, ex = [], lambda w: {"x": "Beispiel mit %s hier." % w, "xt": "[%s] örnek: %s" % (tgt, w.lower())}

    def o(e):                                   # the further languages' fields
        if also:
            e["o"] = {l: {f: "[%s] %s %s" % (l, f, e["w"].lower()) for f in LANG_FIELDS[kind_of(e)] if f in e or f == "m"} for l in also}
        return e
    for x in d["items"]:
        ws = [w for w in dict.fromkeys(re.findall(r"\w{%d,}" % n, x["t"])) if w.lower() not in avoid]
        r = lambda w: 9 if len(w) >= 12 else 5
        if tech:
            es = [{"w": w, "l": w.lower(), "k": "term", "m": "(Erklärung) " + w, "r": r(w)} | ex(w) |
                  ({"d": "[%s] explanation of %s" % (tgt, w.lower())} if '"d"' in text else {}) |
                  ({} if mode == "noterm" else {"t": "[%s] %s (%s)" % (tgt, w.lower(), tgt)}) for w in ws[:1]]
            if words:
                es += [{"w": w, "l": w.lower(), "k": "word", "m": "[%s] %s" % (tgt, w.lower()), "r": r(w)} | ex(w) for w in ws[1:4]]
        elif words:
            es = [{"w": w, "l": w.lower(), "k": "word", "m": "[%s] %s" % (tgt, w.lower()), "r": r(w)} | ex(w) for w in ws[:PER_SENTENCE["word"]]]
        else:
            es = []
        if '"k": "abbr"' in text:
            bad = mode == "badabbr" and "_retry" not in os.environ.get("WORDS_MOCK_STATE", "")
            full = lambda a: "Wrong Thing" if bad else " ".join(c + "xx" for c in a)    # its initials give the abbreviation
            es += [{"w": a, "k": "abbr", "al": "en", "e": full(a), "m": "(Langform) " + full(a), "t": "[%s] %s (%s)" % (tgt, full(a), tgt)}
                   for a in dict.fromkeys(re.findall(r"\b[A-Z]{2,6}\b", x["t"])) if a not in ("EU", "USA") and a.lower() not in avoid][:2]
            if bad:
                os.environ["WORDS_MOCK_STATE"] = "_retry"          # the engine asked again answers right
        out.append({"id": x["id"], "w": [o(e) for e in es]})
    return json.dumps({"s": out})


def _mock_requests(text, d, tgt, mode):
    """The test engine for requested_meanings: the word asked for as an abbreviation (2–6 capitals), a term (its sentence has
    "Quanten") or a word, by the kinds allowed; WORDS_MOCK=reqbad: a word without its example (the check rejects it)"""
    allowed = re.search(r"Kinds allowed: ([a-z, ]+)\.", text)
    allowed = allowed.group(1).split(", ") if allowed else list(KINDS)
    also = re.search(r"Further explanation languages: ([a-z, ]+)\.", text)
    also = also.group(1).split(", ") if also else []
    out = []
    for x in d["items"]:
        w = x["w"]
        if re.fullmatch(r"[A-Z]{2,6}", w) and "abbr" in allowed:
            full = " ".join(c + "xx" for c in w)
            e = {"w": w, "k": "abbr", "al": "en", "e": full, "m": "(Langform) " + full, "t": "[%s] %s (%s)" % (tgt, full, tgt)}
        elif "Quanten" in x["t"] and "term" in allowed:
            e = {"w": w, "l": w.lower(), "k": "term", "m": "(Erklärung) " + w, "t": "[%s] %s (%s)" % (tgt, w.lower(), tgt), "r": 8}
            if '"d"' in text:
                e["d"] = "[%s] explanation of %s" % (tgt, w.lower())
        else:
            e = {"w": w, "l": w.lower(), "k": "word", "m": "[%s] %s" % (tgt, w.lower()), "r": 7}
            if mode != "reqbad":
                e |= {"x": "Beispiel mit %s hier." % w, "xt": "[%s] örnek: %s" % (tgt, w.lower())}
        if also:
            e["o"] = {l: {f: "[%s] %s %s" % (l, f, w.lower()) for f in LANG_FIELDS[kind_of(e)] if f in e or f == "m"} for l in also}
        out.append({"id": x["id"], "w": [e]})
    return json.dumps({"s": out})


def command_engine(cmd, timeout=600):
    """An engine for ask(): any command that reads the prompt on stdin and writes the reply (claude -p, codex exec -, llm).
    -> ask(name, prompt)"""
    def ask(name, text):
        r = subprocess.run(cmd, shell=True, input=text, capture_output=True, text=True, timeout=timeout)
        if r.returncode != 0:
            raise OSError("%s: exit %d: %s" % (cmd, r.returncode, (r.stderr or r.stdout).strip()[:200]))
        return r.stdout
    return ask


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
            good = [w for w in x["w"] if isinstance(w, dict) and all(isinstance(w.get(k), str) and w[k].strip() for k in ("w", "m"))
                    and all(isinstance(w[k], str) for k in ("l", "k", "t", "x", "xt") if w.get(k) is not None)]   # a malformed entry is dropped
            if good or not x["w"]:                       # entries that were all malformed: not answered (the next engine)
                out[str(x["id"])] = good
    if not out:
        raise ValueError("no answer for the ids asked")
    return out


def check_abbr(got, stats, src=""):
    """Abbreviations whose full form does not give them are dropped (the rule of their language: rules.ABBR_RULE); -> the ids
    that had one (asked again)"""
    bad = set()
    for k, v in got.items():
        keep = []
        for w in v:
            if w.get("k") == "abbr" and not abbr_entry_ok(w, src):
                bad.add(k); stats["abbr_mismatch"] = stats.get("abbr_mismatch", 0) + 1
            else:
                keep.append(w)
        got[k] = keep
    return bad


def check_complete(got, src, tgt, also, stats, terms_on=False, term_expl=False):
    """Words and terms an answer gives incomplete are dropped and their sentences asked again (-> the ids): a word needs an
    example "x" (at most EXAMPLE_WORDS words) and, in each explanation language other than the text's, its translation "xt" and
    its meaning (1–4 words); a term its equivalent there ("o" for the further languages), with term_expl its explanation "d",
    and an example only when it gives one (then its translations). In a technical text a word given both as a word and as a term is kept
    as the term (the field's technical sense)"""
    bad = set()
    have = lambda d, f: isinstance(d.get(f), str) and MARK.sub("", d[f]).strip() != ""
    for k, v in got.items():
        terms = {(w.get("l") or w["w"]).strip().lower() for w in v if w.get("k") == "term"} if terms_on else set()
        keep = []
        for w in v:
            kind = w.get("k") if w.get("k") in ("term", "abbr") else "word"
            if kind == "abbr":
                keep.append(w); continue
            if kind == "word" and (w.get("l") or w["w"]).strip().lower() in terms:
                stats["word_as_term"] = stats.get("word_as_term", 0) + 1; continue
            o = w.get("o") if isinstance(w.get("o"), dict) else {}
            ex_ = kind == "word" or have(w, "x")       # a term: an example is optional
            miss = ex_ and (not have(w, "x") or len(w["x"].split()) > EXAMPLE_WORDS or (tgt != src and not have(w, "xt")))
            miss = miss or (kind == "term" and term_expl and tgt != src and not have(w, "d"))
            miss = miss or (kind == "word" and meaning_words(MARK.sub("", w["m"])) > MEANING_WORDS)
            for l in (x for x in also if x != src):  # the text's own language needs no fields
                f = o.get(l) if isinstance(o.get(l), dict) else {}
                need = ("m", "xt") if kind == "word" else ("t",) + (("xt",) if ex_ else ()) + (("d",) if term_expl else ())
                miss = miss or not all(have(f, n) for n in need) or (kind == "word" and have(f, "m") and meaning_words(f["m"]) > MEANING_WORDS)
            if miss:
                bad.add(k); stats["incomplete"] = stats.get("incomplete", 0) + 1
            else:
                keep.append(w)
        got[k] = keep
    return bad


def check_terms(got, src, tgt, stats):
    """An answer whose terms mostly lack the equivalent in the explanation language does not follow the instructions: ValueError
    (the next engine is asked); single terms without it are dropped; explanations longer than EXPLAIN_WORDS words are cut"""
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
            if w.get("k") == "term" and len(w["m"].split()) > EXPLAIN_WORDS:
                w["m"] = " ".join(w["m"].split()[:EXPLAIN_WORDS]).rstrip(",;:") + " …"; stats["long"] += 1
    return got


def is_technical(names, src, text, ask, errors=(), lang_name=None):
    """The first request: is the document technical? (None when no engine gives a true or false)"""
    p = technical_prompt(src, text[:3000], lang_name)
    for name in names:
        try:
            reply = mock(p, "") if name == "mock" else ask(name, p)
            t = reply[reply.find("{"):reply.rfind("}") + 1]
            v = json.loads(t).get("technical")
            if isinstance(v, bool):
                return v
        except ERRORS + tuple(errors):
            continue
    return None


def split_sentences(texts, lang):
    """A simple sentence splitter for hosts without their own, for any script: a sentence ends at . ! ? … ؟ 。 ！ ？ followed by
    a space, unless the next word starts with a lower-case letter or the end is a common abbreviation (z. B., d. h., e.g., Nr.,
    a single letter with a dot). -> [[sentence]] per text"""
    abbr = re.compile(r"(?:(?<![^\s(])[^\W\d_]\.\s?){1,3}$|(?<!\w)(?:Nr|S|bzw|usw|vgl|ca|Dr|Prof|Fr|Hr|etc|e\.g|i\.e|Abb|Gl|Kap|Tab)\.$")
    out = []
    for t in texts:
        parts, cur = [], ""
        for piece in re.split(r"(?<=[.!?…؟。！？])\s+", (t or "").strip()):
            if cur and (abbr.search(cur) or piece[:1].islower()):
                cur = cur + " " + piece                # an abbreviation, or the sentence goes on in lower case
                continue
            if cur:
                parts.append(cur)
            cur = piece
        if cur:
            parts.append(cur)
        out.append([p for p in parts if p.strip()])
    return out


REQ_MARK = "A reader asked for the meaning of"
REQ_WHY = ("gone", "listed", "kind", "engine", "check", "lang")


def request_prompt(src, tgt, items, kinds=KINDS, also=(), term_expl=False, structure=False, lang_name=None):
    """The request for the words a reader asked a meaning for: items [{"id", "t": its sentence, "w": the word}], one entry each,
    of one of the kinds allowed (the data's kinds); the same fields as prompt()"""
    ln = lang_name or LANG_NAME
    sl, tl = ln.get(src, src), ln.get(tgt, tgt)
    kinds = [k for k in KINDS if k in kinds] or ["word"]
    defs = {"word": (f"a word: \"k\": \"word\", \"l\": its dictionary form (German nouns with der/die/das, verbs in the infinitive), \"m\": its "
                     f"meaning in this sentence in {tl}, short (1–4 words), \"x\": a short, simple {sl} example sentence of your own (at most "
                     f"{EXAMPLE_WORDS} words) that uses the word with the same meaning but is not taken from the text, \"xt\": its translation "
                     f"into {tl}, \"r\": how much it is worth teaching, 10 most … 1 least"),
            "term": (f"a specialised term (a word the text uses in its field's technical sense): \"k\": \"term\", \"l\": its dictionary form, "
                     f"\"m\": a short explanation in {sl} (at most {EXPLAIN_WORDS} words), \"t\": its usual equivalent in {tl} (1–4 words; "
                     f"always give it)" + (f", \"d\": the explanation written in {tl} (at most {EXPLAIN_WORDS} words)" if term_expl else "")
                     + ", \"r\": how much it is worth teaching, 10 most … 1 least"),
            "abbr": (f"an abbreviation: \"k\": \"abbr\", \"al\": the code of the language it comes from, \"e\": its full form in that "
                     f"language, whose word initials give the abbreviation, \"m\": the full form in {sl} (the same as \"e\" when it is "
                     f"{sl}), \"t\": the full form in {tl}; no \"r\", \"x\" or \"xt\"")}
    what = (f"{REQ_MARK} one word of a {sl} text in each sentence below: \"w\" is the word as it stands in the sentence \"t\". "
            f"Give exactly one entry for that word as it is used in that sentence, with \"w\" exactly as it stands there. "
            f"Kinds allowed: {', '.join(kinds)}. Choose the kind that fits: " + "; ".join(defs[k] for k in kinds) + ".")
    if structure:
        what += (f" Write each meaning so that it shows how the {sl} word is built (a reflexive verb, a preposition or case it governs, "
                 f"a separable verb, the parts of a compound, a fixed phrase); the natural {tl} follows in parentheses. Never write \"=\" or \"…\".")
    if also:
        names = ", ".join(ln.get(l, l) for l in also)
        what += (f" Further explanation languages: {', '.join(also)}. For every entry also give \"o\": an object with one key per "
                 f"further language ({names}), each holding the same language-dependent fields in that language: for a word \"m\" "
                 f"and \"xt\", for a term \"t\"" + (" and \"d\"" if term_expl else "") + " (\"xt\" when it has an example), for an "
                 f"abbreviation \"t\".")
    return ("This is a vocabulary task, not a translation. Do not run commands or read files.\n" + what +
            " Reply only with JSON {\"s\":[{\"id\":\"...\",\"w\":[{\"w\":\"...\",\"l\":\"...\",\"k\":\"word\",\"m\":\"...\",\"r\":7,"
            "\"x\":\"...\",\"xt\":\"...\"}]}]} with every id exactly once.\n" + json.dumps({"items": items}, ensure_ascii=False))


def requested_meanings(reqs, segments, langs, ask=None, names=("mock",), *, items=None, more=None, removed=None, kinds=KINDS,
                       src="", sentences=None, term_expl=False, structure=False, prune=None, lang_name=None, errors=(),
                       own_sentence=False, emit=lambda e: None):
    """The words a reader asked a meaning for (the page's Add Meaning: [{"k": segment key, "w": the word, "lang", "s": its
    sentence}]), each written by the engine and filed by its kind (word, term, abbreviation) with the same check as every entry
    (entry_problems; a term's "d" with term_expl), marked ("items") and flagged "q": true (the level filter keeps it).
    segments [{"key", "text", "lang"}] of the text languages the data marks; a request whose key no longer has the word is looked
    up by its sentence. A word already among the candidates ("more") is moved into the marked ones without asking; one already
    marked elsewhere in its language fails ("listed"). A word no segment has is "gone", except one asked for at a place that is no
    segment (its key begins with ~: a figure's caption, an AI's answer) or, with own_sentence, at any place whose text is not in the source (a text a
    script writes): it stands in its own sentence, kept in the entry as "s" (its language "sl"); it is listed, not marked. removed (a set of lemmas the reader removed): a requested lemma leaves it.
    -> (items, more, failed [request + {"why": one of REQ_WHY, "detail"}], report)"""
    langs = [langs] if isinstance(langs, str) else list(langs)
    tgt, also = langs[0], [l for l in langs[1:] if l]
    sentences = sentences or split_sentences
    errs = ERRORS + tuple(errors)
    call = lambda name, p: mock(p, tgt) if name == "mock" else ask(name, p)
    kinds = [k for k in KINDS if k in (kinds or ())]
    items = {k: list(v) for k, v in (items or {}).items()}
    more = {k: list(v) for k, v in (more or {}).items()}
    removed = removed if removed is not None else set()
    seg = {s["key"]: s for s in segments}
    lang_of = lambda s: (s.get("lang") or src or "")
    report = {"requested": 0, "added": [], "moved": [], "failed": [], "engine": None, "chars_in": 0, "chars_out": 0}
    failed = []

    def fail(r, why, detail=""):
        failed.append({k: r[k] for k in ("k", "w", "lang", "s") if r.get(k)} | {"why": why} | ({"detail": detail[:300]} if detail else {}))
        report["failed"].append({"w": r["w"], "why": why})

    def index():                         # (language, lemma or word) -> (group, key, entry)
        ix = {}
        for g, name in ((items, "items"), (more, "more")):
            for k, v in g.items():
                s = seg.get(k)
                for e in v:
                    if isinstance(e, dict) and e.get("w") and (s or e.get("s")):
                        for f in {(e.get("l") or e["w"]).strip().lower(), e["w"].strip().lower()}:
                            ix.setdefault((e.get("sl") or lang_of(s or {}), f), (name, k, e))
        return ix

    def move(hit, r):                    # a candidate already there: marked, flagged
        name, k, e = hit
        if name == "more":
            more[k] = [x for x in more[k] if x is not e]
            if not more[k]:
                del more[k]
            e["q"] = True
            items.setdefault(k, []).append(e)
            report["moved"].append({"w": e["w"], "k": k})
            return True
        fail(r, "listed")
        return False

    pending, seen = {}, set()            # language -> [(request, key, sentence)]
    for r in reqs or []:
        if not (isinstance(r, dict) and isinstance(r.get("k"), str) and isinstance(r.get("w"), str) and r["w"].strip()):
            continue
        r = {k: str(r[k]).strip() for k in ("k", "w", "lang", "s") if isinstance(r.get(k), str) and r[k].strip()}
        if (r["k"], r["w"]) in seen:
            continue
        seen.add((r["k"], r["w"]))
        report["requested"] += 1
        want = r["k"].rsplit("@", 1)[1] if "@" in r["k"] else (r.get("lang") or src)
        same = [s for s in segments if lang_of(s)[:2] == (want or "")[:2]]
        if not same:
            fail(r, "lang"); continue
        s = seg.get(r["k"])
        if not (s and stands_in(r["w"], s["text"])):      # the paragraph's key moved (an edit removed one before it): by its sentence
            # the page gives the sentence as the reader sees it (white space, a formula as one line): compared by its letters and digits
            plain = lambda t: re.sub(r"[\W_]+", "", t or "").casefold()
            q = plain(r.get("s"))
            s = next((x for x in same if q and q in plain(x["text"]) and stands_in(r["w"], x["text"])), None)
        own = None
        if not s:
            if not (r.get("s") and stands_in(r["w"], r["s"]) and (own_sentence or r["k"].startswith("~"))):
                fail(r, "gone"); continue
            own = {"key": r["k"], "text": r["s"], "lang": r.get("lang") or src, "own": True}
            s = own
        lang = lang_of(s)
        hit = index().get((lang, r["w"].lower()))
        if hit:
            if move(hit, r):
                removed.discard(r["w"].lower())
            continue
        sent = next((x for x in sentences([s["text"]], lang)[0] if stands_in(r["w"], x)), r.get("s") or s["text"][:400])
        pending.setdefault(lang, []).append((r, s["key"], sent, s))

    for lang, todo in pending.items():
        all_sents = {norm(x) for ss in sentences([s_["text"] for s_ in segments if lang_of(s_) == lang], lang) for x in ss}
        left = list(range(len(todo)))
        why = {i: ("engine", "") for i in left}
        for name in [n for n in names if n != "apple"]:
            if not left:
                break
            its = [{"id": str(i), "t": todo[i][2], "w": todo[i][0]["w"]} for i in left]
            p = request_prompt(lang, tgt, its, kinds, also, term_expl, structure, lang_name)
            try:
                reply = call(name, p)
                got = parse(reply, {x["id"] for x in its})
                report["chars_in"] += len(p); report["chars_out"] += len(reply)
            except errs as e:
                for i in left:
                    why[i] = ("engine", ("%s: %s" % (name, e))[:200])
                continue
            for i in list(left):
                r, key, sent, at = todo[i]
                cand = got.get(str(i)) or []
                raw = next((x for x in cand if x["w"].strip().lower() == r["w"].lower()), cand[0] if cand else None)
                if not raw:
                    continue
                kind = raw.get("k") if raw.get("k") in ("term", "abbr") else "word"
                if kind not in kinds:
                    why[i] = ("kind", kind); continue
                e = _entry(r["w"] if not stands_in(raw["w"].strip(), at["text"]) else raw["w"].strip(), raw, kind, also,
                           all_sents, term_expl, structure, prune)
                probs = entry_problems(e, at["text"], lang, langs, all_sents, langs if term_expl else ())
                if probs:
                    why[i] = ("check", "; ".join(probs)); continue
                lm = (e.get("l") or e["w"]).strip().lower()
                hit = index().get((lang, lm))
                if hit:                       # its dictionary form is listed already: that entry is used
                    if move(hit, r):
                        removed.discard(lm)
                    left.remove(i); continue
                e["q"] = True
                if at.get("own"):
                    e["s"], e["sl"] = r["s"], lang
                items.setdefault(key, []).append(e)
                removed.discard(lm); removed.discard(e["w"].lower())
                report["added"].append({"w": e["w"], "k": key, "kind": kind})
                report["engine"] = report["engine"] or name
                left.remove(i)
        for i in left:
            fail(todo[i][0], *why[i])
    if failed:
        emit({"event": "warning", "code": "words_requested", "detail": "; ".join("%s: %s" % (f["w"], f["why"]) for f in failed)[:300]})
    return items, more, failed, report


def _entry(w, raw, kind, also, all_sents, term_expl, structure=False, prune=None):
    """One entry from an engine's answer, cleaned as meanings() keeps it"""
    cl = lambda f: MARK.sub("", raw.get(f) or "").strip() if isinstance(raw.get(f), str) else ""
    e = {"w": w, "m": cl("m")}
    if kind == "abbr":
        e["k"] = "abbr"
        for f in ("t", "al", "e"):
            if cl(f):
                e[f] = cl(f).lower() if f == "al" else cl(f)
    else:
        if cl("l") and cl("l") != w:
            e["l"] = cl("l")
        if structure and prune:
            e["m"] = prune(e["m"])
        if kind == "term":
            e["k"] = "term"
            if cl("t"):
                e["t"] = cl("t")
            if term_expl and cl("d"):
                e["d"] = cl("d")
        x = cl("x")
        if x and len(x.split()) <= EXAMPLE_WORDS and norm(x) not in all_sents:
            e["x"] = x
            if cl("xt"):
                e["xt"] = prune(cl("xt")) if structure and prune else cl("xt")
        r = raw.get("r")
        e["r"] = max(1, min(10, int(r))) if (isinstance(r, (int, float)) and math.isfinite(r)) or (isinstance(r, str) and r.isdigit()) else 7
    o = raw.get("o") if isinstance(raw.get("o"), dict) else {}
    got = {}
    for l in also:
        v = o.get(l) if isinstance(o.get(l), dict) else {}
        f = {k: MARK.sub("", v[k]).strip() for k in LANG_FIELDS[kind] if isinstance(v.get(k), str) and MARK.sub("", v[k]).strip()
             and ("x" in e or k != "xt")}
        if f:
            got[l] = f
    if got:
        e["o"] = got
    return e


def meanings(blocks, src, langs, ask=None, names=("mock",), *, sentences=None, emit=lambda e: None, keys=None, level=None,
             text_type="auto", ranges=None, have=None, technical=None, exclude=(), candidates=None, kinds=("term", "word"),
             structure=False, prune=None, lang_name=None, errors=(), strict_level=False, term_expl=False):
    """The word meanings of one text language's segments.
    blocks: [(key, text)] of language src, in document order; langs: the explanation languages (a list; the first one's fields
    are flat in the entry, the others in "o"); ask(name, prompt) -> reply, for every engine name in names ("mock": the test
    engine, no ask needed); sentences(texts, lang) -> [[sentence]] (default split_sentences); keys: the segments to ask about
    (None: all; an empty list: none, only the range is applied); have: the page's candidates (marked and more), kept, their
    lemmas not asked again; technical: the page's earlier decision (None: asked when text_type is auto); exclude: lemmas the
    reader removed; kinds: the kinds asked ("abbr", "term", "word"); structure, prune(text): Bilingual Reader's structure mode.
    -> ({key: [entry]} marked, {key: [entry]} more, report)"""
    langs = [langs] if isinstance(langs, str) else list(langs)
    tgt, also = langs[0], [l for l in langs[1:] if l]
    sentences = sentences or split_sentences
    errs = ERRORS + tuple(errors)
    call = lambda name, p: mock(p, tgt) if name == "mock" else ask(name, p)
    names = list(names)
    kinds = [k for k in KINDS if k in (kinds or ())]
    want_words, want_terms, abbr = "word" in kinds, "term" in kinds, "abbr" in kinds
    ranges = norm_ranges(ranges)
    cands = cands_of(ranges, candidates)
    if not want_words:
        cands["word"] = 0
    if not want_terms:
        cands["term"] = 0
    report = {"engine": None, "sentences": 0, "words": 0, "failed": [], "chars_in": 0, "chars_out": 0, "technical": False,
              "engines": {}, "ranges": {k: list(v) for k, v in ranges.items()}, "kinds": kinds, "dropped": 0}
    have = {k: v for k, v in (have or {}).items() if k in dict(blocks)}
    level = level_of(level, src) or "B1"                       # one level, or one per text language: this language's
    report["level"], report["text_type"] = level, text_type if text_type in TEXT_TYPES else "auto"
    ask_blocks = [(k, t) for k, t in blocks if keys is None or k in keys]
    if text_type in ("technical", "general"):                   # the user's choice overrides the engine
        technical = text_type == "technical"
    elif technical is None:
        technical = is_technical(names, src, " ".join(t for _, t in blocks), call, errors, lang_name) if ask_blocks and names and want_terms else False
        if technical is None:                                    # no engine said: words only, and the host says so
            emit({"event": "warning", "code": "words_type", "detail": "; ".join(report["failed"][-2:])[:300]})
            report["technical_unknown"] = True
    report["technical"] = bool(technical)
    terms_on = bool(technical) and want_terms
    for kind, on in (("term", terms_on), ("abbr", abbr), ("word", want_words)):   # a kind switched off or a general text: none kept
        if not on:                                   # (a term the reader asked for, "q", stays in a general text while terms are on)
            have = {k: [e for e in v if kind_of(e) != kind or (e.get("q") and kind in kinds)] for k, v in have.items()}
    lemmas = {(e.get("l") or e["w"]).strip().lower() for v in have.values() for e in v} | set(exclude)   # exclude: removed by the reader
    found, per_sent = [], {}                                     # per_sent: (key, sentence, kind) -> candidates, both requests
    words_all = sum(len(re.findall(r"\w+", t)) for _, t in blocks)
    all_sents = {norm(s) for ss in sentences([t for _, t in blocks], src) for s in ss}   # an example is none of them
    text_of = dict(blocks)

    def extra(w, kind, has_x=True):
        """The further explanation languages' fields of an engine entry -> {"o": {...}} or {}; has_x: the entry kept its example (else
        no example translation "xt" either: a valid term was dropped for "xt" without "x", Gemini 9)"""
        o = w.get("o") if isinstance(w.get("o"), dict) else {}
        got = {}
        for l in also:
            v = o.get(l) if isinstance(o.get(l), dict) else {}
            f = {k: MARK.sub("", v[k]).strip() for k in LANG_FIELDS[kind] if isinstance(v.get(k), str) and MARK.sub("", v[k]).strip()
                 and (has_x or k != "xt")}
            if f and (kind != "word" or f.get("m")):
                got[l] = f
        return {"o": got} if got else {}

    def ask_engine(part_blocks, aim_of, more=False):
        """Asks about these blocks in batches; adds the candidates that stand in their sentence to found"""
        sents = sentences([t for _, t in part_blocks], src)
        items = [{"id": "%d.%d" % (bi, si), "t": s} for bi, ss in enumerate(sents) for si, s in enumerate(ss)]
        report["sentences"] += len(items)
        emit({"event": "progress", "stage": "words", "done": 0, "total": len(items)})
        got = {}
        for b0 in range(0, len(items), BATCH):
            pending = items[b0:b0 + BATCH]                       # sentences an engine has not answered yet
            for name in names:
                st = report["engines"].setdefault(name, {"answers": 0, "rejected": 0, "terms": 0, "no_equivalent": 0, "long": 0})
                for attempt in (1, 2):                   # an abbreviation whose full form does not give it, an incomplete
                                                         # word or term: its sentence asked once more
                    p = prompt(src, tgt, pending, level, terms_on, aim_of([x["t"] for x in pending]), lemmas, more, abbr and not more,
                               words=want_words, also=also, structure=structure, lang_name=lang_name, term_expl=term_expl)
                    try:
                        reply = call(name, p)
                        ans = check_terms(parse(reply, {x["id"] for x in pending}), src, tgt, st)
                        redo = check_abbr(ans, st, src) | check_complete(ans, src, tgt, also, st, terms_on, term_expl)
                        got.update(ans)
                        st["answers"] += 1
                        report["chars_in"] += len(p); report["chars_out"] += len(reply)
                        report["engine"] = report["engine"] or name
                    except errs as e:
                        st["rejected"] += 1
                        report["failed"].append(("%s: %s" % (name, e))[:200])
                        ans, redo = {}, set()
                        break
                    pending = [x for x in pending if x["id"] not in ans or x["id"] in redo]
                    if not redo:
                        break
                    report["failed"].append(("%s: %d sentences asked again (an abbreviation whose full form does not give it, or a word or "
                                             "term without its example or explanation fields)" % (name, len(redo)))[:200])
                if not pending:
                    break
                report["failed"].append(("%s: %d of the sentences not answered" % (name, len(pending)))[:200])
            if pending:
                report["missing"] = report.get("missing", 0) + len(pending)
                emit({"event": "warning", "code": "words_failed", "detail": "; ".join(report["failed"][-2:])[:300]})
            emit({"event": "progress", "stage": "words", "done": min(b0 + BATCH, len(items)), "total": len(items)})
        for bi, (k, text) in enumerate(part_blocks):
            for si, s_ in enumerate(sents[bi]):
                for w in got.get("%d.%d" % (bi, si), []):
                    ws, kind = w["w"].strip(), ("term" if w.get("k") == "term" and terms_on else "abbr" if w.get("k") == "abbr" else "word")
                    if (kind == "word" and not want_words) or (kind == "abbr" and not abbr):
                        continue
                    lm = (w.get("l") or "").strip()
                    if kind == "abbr":                           # an abbreviation: its full form and that in the explanation language
                        t = MARK.sub("", w.get("t") or "").strip()
                        if stands_in(ws, s_) and ws.lower() not in lemmas and per_sent.get((k, si, kind), 0) < PER_SENTENCE[kind] and w["m"].strip():
                            e = {"w": ws, "k": "abbr", "m": MARK.sub("", w["m"]).strip()} | ({"t": t} if t else {})
                            al, ex = (w.get("al") or "").strip().lower(), MARK.sub("", w.get("e") or "").strip()
                            if al and ex and al != src and ex.lower() != e["m"].lower():   # from another language: its own full form first
                                e |= {"al": al, "e": ex}
                            e |= extra(w, kind)
                            if entry_problems(e, text_of[k], src, langs):
                                report["dropped"] += 1; continue
                            per_sent[(k, si, kind)] = per_sent.get((k, si, kind), 0) + 1; lemmas.add(ws.lower())
                            found.append((k, si, e))
                        continue
                    if not stands_in(ws, s_) or (lm or ws).lower() in lemmas or per_sent.get((k, si, kind), 0) >= PER_SENTENCE[kind]:
                        continue                                         # only words that stand in their sentence, each lemma once
                    e = {"w": ws, "m": MARK.sub("", w["m"]).strip()} | ({"l": lm} if lm and lm != ws else {})
                    if structure and prune:                  # "(natural)" that repeats the words before it says nothing
                        e["m"] = prune(e["m"])
                    if kind == "term":
                        e["k"] = "term"
                        t = MARK.sub("", w.get("t") or "").strip() if isinstance(w.get("t"), str) else ""
                        if t:                                        # a term's equivalent in the explanation language, also when it is
                            e["t"] = t                                   # the same word (Plasma, Laser: the check needs it; Gemini 9)
                        d_ = MARK.sub("", w.get("d") or "").strip() if isinstance(w.get("d"), str) else ""
                        if d_ and term_expl:
                            e["d"] = d_                                  # its explanation in the explanation language
                    x_ = MARK.sub("", w.get("x") or "").strip()
                    if x_ and len(x_.split()) <= EXAMPLE_WORDS and norm(x_) not in all_sents:   # short, not a sentence of the text
                        for f_ in ("x", "xt"):                  # the example and its translation
                            if isinstance(w.get(f_), str) and MARK.sub("", w[f_]).strip():
                                e[f_] = MARK.sub("", w[f_]).strip()
                        if structure and prune and e.get("xt"):
                            e["xt"] = prune(e["xt"])
                    r = w.get("r")
                    e["r"] = max(1, min(10, int(r))) if (isinstance(r, (int, float)) and math.isfinite(r)) or (isinstance(r, str) and r.isdigit()) else 5
                    e |= extra(w, kind, "x" in e)
                    if e["m"]:   # the same check as validate (its sentences and the explanation languages asked for)
                        if entry_problems(e, text_of[k], src, langs, all_sents, langs if term_expl else ()):
                            report["dropped"] += 1; continue
                        per_sent[(k, si, kind)] = per_sent.get((k, si, kind), 0) + 1; lemmas.add((lm or ws).lower())
                        found.append((k, si, e))

    def aim_of(sents, need=None):
        """Candidates to ask from a part: cands per 1000 words of it (the second request: what is missing, with room)"""
        n = sum(len(re.findall(r"\w+", s)) for s in sents)
        if need:
            share = n / max(words_all, 1)
            return (math.ceil(need[0] * share * 1.5), math.ceil(need[1] * share * 1.5) if terms_on else 0)
        nz = lambda c: max(1, math.ceil(c * n / 1000)) if c else 0      # a kind whose numbers are all 0 is not asked
        return (nz(cands["word"]), nz(cands["term"]) if terms_on else 0)

    if not ((want_words and cands["word"]) or (terms_on and cands["term"]) or abbr):   # nothing to ask: every number is 0
        ask_blocks = []
    if ask_blocks and names:
        ask_engine(ask_blocks, aim_of)
        # below the minimum: once more, without the lemmas found and slightly below the level; strict_level (a page without a range
        # per 1000 words, e.g. a study page): the level first, fewer entries rather than easier ones
        if keys is None and (want_words or terms_on) and not strict_level:
            _, _, counts, _ = select(blocks, have, found, ranges, cands)
            lim = limits(ranges, words_all)
            need = (max(0, lim["words"][0] - counts["word"][1]) if want_words else 0,
                    max(0, lim["terms"][0] - counts["term"][1]) if terms_on else 0)
            if need[0] or need[1]:
                ask_engine(blocks, lambda ss: aim_of(ss, need), more=True)
    marked, more, counts, report["max_per_sentence"] = select(blocks, have, found, ranges, cands)
    report["asked_candidates"] = {k: v for k, v in cands_of(ranges, candidates).items()}
    report["words"] = sum(len(v) for v in marked.values())
    report["candidates"] = {k: v[1] for k, v in counts.items() if k != "abbr"}
    report["abbreviations"] = counts.get("abbr", (0, 0))[0]
    report["source_words"] = words_all
    return marked, more, report
