# -*- coding: utf-8 -*-
"""punctuate.py - punctuation and capitals for automatic YouTube captions before translation.

The chosen translation engine does it when it is Claude or an OpenAI-compatible API (Groq ...); Apple Intelligence (on this Mac, bin/apple-text
punctuate) when the engine is Apple or Claude/Groq fail; else the captions stay as they are.
Words never change: the model's reply is aligned word by word with the captions (difflib, letters and digits only)
and only punctuation and capitals are taken over; a word the model changed keeps its caption form and gets only the
punctuation that followed it. A chunk with less than 70 % aligned words stays raw. Measured: Apple
Intelligence turned Turkish "once" into "Oncelikle" in 3 of 3 tries although told not to.
"""
import difflib, json, os, re, subprocess, unicodedata

import translate_engines as E

HERE = os.path.dirname(os.path.abspath(__file__))
INSTRUCTIONS = ("Add punctuation and capital letters to this {lang} speech transcript. Do not change, add, remove or "
                "reorder any word. Reply with the text only.")
CHUNK = {"claude": 350, "groq": 350, "openai": 350, "apple": 120}          # words; Apple Intelligence has a 4,096-token context


def key(s):
    s = unicodedata.normalize("NFKD", s.replace("ı", "i").replace("İ", "i"))
    s = "".join(c for c in s if not unicodedata.combining(c)).casefold()
    return re.sub(r"[\W_]+", "", s)


def upper1(w, lang):
    if not w:
        return w
    c = ("İ" if w[0] == "i" else "I" if w[0] == "ı" else w[0].upper()) if lang in ("tr", "az") else w[0].upper()
    return c + w[1:]


def merge(word, model, lang):
    """The caption's word with the model's punctuation around it and its capital first letter, nothing else: the
    letters stay the caption's (the key ignores accents and ı/i, so the model's "yil" matched the caption's "yıl")."""
    core = re.sub(r"^[^\w]*|[^\w]*$", "", word)
    mcore = re.sub(r"^[^\w]*|[^\w]*$", "", model)
    if not core:
        return model
    if mcore[:1].isupper() and core[:1].islower():
        core = upper1(core, lang)
    return re.match(r"^[^\w]*", model).group(0) + core + re.search(r"[^\w]*$", model).group(0)


def transfer(raw, fixed, lang):
    """Punctuation and capitals of `fixed` on the words of `raw`. -> (text, share of aligned words)."""
    a, b = raw.split(), fixed.split()
    if not a:
        return raw, 1.0
    ka, kb = [key(w) for w in a], [key(w) for w in b]
    res, same = list(a), 0
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, ka, kb, autojunk=False).get_opcodes():
        if tag == "equal":
            for k in range(i2 - i1):
                if ka[i1 + k]:
                    res[i1 + k] = merge(a[i1 + k], b[j1 + k], lang); same += 1
        elif tag == "replace" and i2 - i1 == j2 - j1:          # a changed word: keep it, take the punctuation after it
            for k in range(i2 - i1):
                tail = re.search(r"[^\w]*$", b[j1 + k]).group(0)
                res[i1 + k] = a[i1 + k].rstrip(".,;:!?") + tail
    for k in range(len(res)):                                 # sentence starts after . ! ? get a capital
        if k == 0 or re.search(r"[.!?…][\"'»”)]*$", res[k - 1]):
            res[k] = upper1(res[k], lang)
    end = re.search(r"[.!?…]$", fixed.strip())
    if end and not re.search(r"[.!?…][\"'»”)]*$", res[-1]):
        res[-1] = res[-1].rstrip(",;:") + end.group(0)
    return " ".join(res), same / len(a)


def chunks(paras, size):
    """[(para index, text)]: long paragraphs are cut at word boundaries."""
    out = []
    for i, p in enumerate(paras):
        w = p.split()
        for j in range(0, max(len(w), 1), size):
            out.append((i, " ".join(w[j:j + size])))
    return out


class API(E.OpenAICompatible):
    """The OpenAI-compatible engine (Groq and the other presets): plain text in, plain text out."""
    def text(self, lang, t):
        return self.chat([{"role": "system", "content": INSTRUCTIONS.format(lang=E.LANG_NAME[lang])},
                          {"role": "user", "content": t}])


class Claude(E.Claude):
    started = False

    def text(self, lang, t):
        head = INSTRUCTIONS.format(lang=E.LANG_NAME[lang]) if not self.started else "Next part, same rules:"
        self.started = True
        return self._ask(head + "\n\n" + t)


class Apple:
    name = "apple"

    def __init__(self):
        self.helper = os.path.join(HERE, "bin", "apple-text")

    def text(self, lang, t):
        req = {"t": t, "instructions": INSTRUCTIONS.format(lang=E.LANG_NAME[lang])}
        r = subprocess.run([self.helper, "punctuate", lang], input=json.dumps(req, ensure_ascii=False),
                           capture_output=True, text=True, timeout=120)
        try:
            d = json.loads(r.stdout)
        except ValueError:
            raise E.EngineError("Apple Intelligence: " + (r.stderr or r.stdout)[-200:])
        if "error" in d:
            raise E.EngineError("Apple Intelligence: " + d["error"])
        return d["t"]

    def close(self):
        pass


def order(engine):
    """Engines that may fix punctuation, in order: the chosen one if Claude or Groq, then Apple Intelligence."""
    return ([engine] if engine in ("claude", "groq", "openai") or engine.startswith("api:") else []) + ["apple"]


def make(name, claude_host=None):
    if name == "claude":
        return Claude(host=claude_host)
    if name.startswith("api:"):
        c = E.api_config(name[4:])
        return API(name[4:], base_url=c.get("url") or None, model=c.get("model") or None)
    if name in ("groq", "openai"):
        return API("groq" if name == "groq" else None)
    return Apple()


def punctuate(paras, lang, engine, emit=lambda e: None, claude_host=None):
    """-> (paragraphs, report {"engine", "fixed", "kept", "failed"}). Never raises for engine problems."""
    names = order(engine)
    report = {"engine": None, "fixed": 0, "kept": 0, "failed": []}
    words = sum(len(p.split()) for p in paras)
    ends = sum(len(re.findall(r"[.!?…](?:\s|$)", p)) for p in paras)
    if words and ends * 100 >= words * 3:      # YouTube already punctuates (Turkish auto captions: 12 per 100 words)
        report["skipped"] = "already punctuated"
        emit({"event": "progress", "stage": "punctuate", "skipped": "already punctuated"})
        return paras, report
    for name in names:
        eng = make(name, claude_host)
        parts = chunks(paras, CHUNK.get(name, 350))
        out = [[] for _ in paras]
        try:
            for n, (i, t) in enumerate(parts):
                emit({"event": "progress", "stage": "punctuate", "done": n, "total": len(parts), "engine": name})
                fixed, share = transfer(t, (eng.text(lang, t) or ""), lang)
                if share >= 0.7:
                    out[i].append(fixed); report["fixed"] += 1
                else:
                    out[i].append(t); report["kept"] += 1
            emit({"event": "progress", "stage": "punctuate", "done": len(parts), "total": len(parts), "engine": name})
            report["engine"] = name
            return [" ".join(x) for x in out], report
        except (E.EngineError, OSError, subprocess.SubprocessError) as e:
            report["failed"].append(f"{name}: {e}"[:200]); report["fixed"] = report["kept"] = 0
            emit({"event": "warning", "code": "punctuation_engine_failed", "engine": name, "detail": str(e)[:200]})
        finally:
            try:
                eng.close()
            except Exception:
                pass
    return paras, report
