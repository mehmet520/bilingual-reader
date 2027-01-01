# -*- coding: utf-8 -*-
"""translate_engines.py - the translation request and its answer, and Bilingual Reader's settings for the shared module ai_engines.

ai_engines (the yapay-zeka-motorlari-modulu skill; beside the bilingual-reader skill in ~/.agent-skills, vendor/ and the app) asks the engines: keys,
models, waiting for a limit, retries, what went wrong. This file holds what is this app's own: how a translation is asked for and read, the language
level, the structure-showing translation, Apple Translation (bin/apple-text, which takes no free prompt), and the settings the window passes.

  make(name)            an engine that translates a batch of items [{"id", "t"}] -> {id: text}: "api:<provider>" (groq, gemini, ollama ...), claude,
                        codex, apple, mock. It may return wrong or missing items; the caller (translate_doc.py) validates and retries
  ask(name, text)       one free question to an engine -> its reply (word meanings, checks, levels); engine(name) for a conversation (punctuate.py)
  status, test_api, list_models   what the Settings window shows; also on the command line (main)
Settings: OKUMA_API_CONFIG, OKUMA_API_PRESET/URL/MODEL, OKUMA_CLAUDE_HOST, OKUMA_CODEX_HOST (job_options.py). Keys: the Keychain entry
bilingual-reader-<provider>, else the one of File Namer (Dosya-Adlandirma-<Provider>); tests: OKUMA_API_KEY.
"""
import json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
import app_paths  # noqa: E402
sys.path.insert(0, app_paths.ENGINES)
import ai_engines as AI  # noqa: E402
from ai_engines import EngineError, login_command, parse_status  # noqa: E402,F401

LANG_NAME = {x["code"]: x["name"]["en"] for x in app_paths.languages()}
PROMPT_VERSION = 1


# Language level (the window's Level, --level with --level-mode translate): the translation is written at a CEFR level or in
# everyday spoken language; the source stays as it is. OKUMA_LEVEL: A1 A2 B1 B2 C1 C2 or conv (read at each call: one job, one level).
LEVELS = {"A1": "CEFR level A1 (beginner: the most common words, present tense, very short simple sentences)",
          "A2": "CEFR level A2 (elementary: common everyday words, simple past and future, short sentences)",
          "B1": "CEFR level B1 (intermediate: everyday and familiar topics, clear standard language, few idioms)",
          "B2": "CEFR level B2 (upper intermediate: varied vocabulary and complex sentences, still clear)",
          "C1": "CEFR level C1 (advanced: precise, idiomatic, well-structured language)",
          "C2": "CEFR level C2 (proficient: full native-like range and nuance)",
          "conv": "everyday spoken language (conversational register, the words people use when they talk, short sentences)"}


def level():
    v = os.environ.get("OKUMA_LEVEL", "")
    return v if v in LEVELS else ""


def level_note(lang):
    """The sentence that asks for the level, "" without one"""
    v = level()
    return (f" Write the {LANG_NAME.get(lang, lang)} at {LEVELS[v]}: simpler words and structures where the level needs "
            f"them, but keep the meaning, names, numbers and dates of each item.") if v else ""


# Show the original's structure (--structure, OKUMA_STRUCTURE=1; the user's concept, 23.12.2026): the translation makes visible how
# the source language builds what it says and how its speaker perceives it, instead of the natural wording that hides it; the
# natural wording follows in parentheses. For a learner of the source language: the natural equivalent feeds typical mistakes
# ("-den sorumlu" -> *zuständig von), the structural one helps to think in the source language.
def structure():
    return os.environ.get("OKUMA_STRUCTURE") == "1"


STRUCTURE_VERSION = 2          # in the cache key of a structure translation: a changed instruction is not served from the cache
_PAREN = re.compile(r"\s*\(([^()]{1,80})\)")


def _words(t):
    return re.findall(r"\w+", t.casefold())


def _same(a, b):
    """Two words that differ at most in their ending (çıkıyor / çıkmaktadır, çalışıyorlar / çalışıyor): a common start of at
    least 3 letters and 40 % of the shorter word"""
    n = 0
    for x, y in zip(a, b):
        if x != y:
            break
        n += 1
    return a == b or (n >= 3 and n >= 0.4 * min(len(a), len(b)))


def prune_twins(text, source=""):
    """A structure translation's "(natural wording)" that repeats the words just before it, or differs only in their endings,
    says nothing: it is removed ("uygun olması (uygun olması)", "çıkıyor (çıkmaktadır)"). Kept: other words ("ölçüm
    değerlerini (verilerini)"), a gloss after a word left in the source language ("Polarisation (polarizasyon)"), anything
    with →, and parentheses the source itself has. Measured on a structure-mode technical text (24.12.2026): most of its
    parentheses were such twins."""
    src, srcl = set(_words(source)), source.casefold()

    def rep(m):
        inner = m.group(1)
        iw = _words(inner)
        if not iw or "→" in inner or "(" + inner.casefold() + ")" in srcl:
            return m.group(0)
        before = _words(text[:m.start()])[-len(iw):]
        gloss = any(w in src for w in before) and not all(w in src or len(w) < 3 for w in iw)   # a source word, then its translation
        if len(before) == len(iw) and all(_same(a, b) for a, b in zip(before, iw)) and not gloss:
            return ""
        return m.group(0)
    return _PAREN.sub(rep, text)


def structure_note(src, tgt):
    """The sentence that asks for the structure-revealing translation, "" without it"""
    if not structure():
        return ""
    sl, tl = LANG_NAME.get(src, src), LANG_NAME.get(tgt, tgt)
    return (f" Translate so that the {tl} shows how the {sl} is built and how a {sl} speaker perceives it: keep reflexive verbs, "
            f"prepositions and the case they govern, separable verbs, the parts of compound words and fixed verb phrases visible, "
            f"even when the {tl} sounds unusual; do not replace them with the natural {tl} wording. Where the natural wording is "
            f"needed to understand, add it in parentheses right after, only where it uses other words than yours: never repeat your "
            f"own words or the same word with another ending in the parentheses; if that place already stands in parentheses, write "
            f"→ between the two. Translate every word into {tl}, also the parts of a compound; only names stay as they are. Never "
            f"write \"=\" or \"…\" for this. Examples into Turkish: Ich erinnere mich → \"kendime hatırlatıyorum "
            f"(hatırlıyorum)\"; Ich freue mich auf das Wochenende → \"kendimi hafta sonuna sevindiriyorum (hafta sonunu dört gözle "
            f"bekliyorum)\"; Me gusta el café → \"kahve bana hoş geliyor (kahveyi severim)\"; Ik heb honger → \"açlığım var "
            f"(acıktım)\". Keep names, numbers and dates of each item.")


def instructions(src, tgt):
    return instructions_plain(src, tgt) + level_note(tgt) + structure_note(src, tgt)


def instructions_plain(src, tgt):
    return (f"You translate from {LANG_NAME[src]} to {LANG_NAME[tgt]}. The input is JSON with \"items\": consecutive "
            f"sentences of one document, each {{\"id\", \"t\"}}. \"context_before\" and \"context_after\", if present, "
            f"are neighbouring sentences for understanding only: do not translate them. Translate every item into "
            f"natural, faithful {LANG_NAME[tgt]}; keep names, numbers and dates correct; use the whole document as "
            f"context for ambiguous words. Keep placeholders like ⟦1⟧ exactly as they are and keep ** markers. "
            f"Never merge or split items; return every id exactly once. Reply only with JSON "
            f"{{\"s\":[{{\"id\":\"...\",\"t\":\"...\"}}]}}.")


def payload(items, before=(), after=()):
    d = {"items": [{"id": i["id"], "t": i["t"]} for i in items]}
    if before:
        d["context_before"] = list(before)
    if after:
        d["context_after"] = list(after)
    return json.dumps(d, ensure_ascii=False)


def parse_reply(text, ids=None):
    """Model reply -> {id: text}. Accepts a ```json fence and leading/trailing prose around one JSON object. Only what is certain is taken: a text that is a text
    (null, false, an error object or a list is none), an id that was asked for and comes once. What is left out is asked for again by the caller.
    ids: the ids asked for, in order. An item given as a plain string instead of {"id", "t"} (Groq, 11.12.2026: "'/s/3' ... expected object, but got
    string") is taken by its place when the list has exactly one entry per id and every other entry stands at its own place."""
    d = AI.parse_json(text)                           # ValueError: no JSON object, a bad answer, asked again
    s = d.get("s", d.get("items", []))
    if not isinstance(s, list):
        raise ValueError("the reply has no list of items")
    asked = [str(i) for i in ids] if ids else None
    named = [str(x["id"]) if isinstance(x, dict) and isinstance(x.get("id"), (str, int)) and not isinstance(x["id"], bool) else None for x in s]
    in_place = asked and len(s) == len(asked) and all(n in (None, a) for n, a in zip(named, asked))
    out, twice = {}, set()
    for k, x in enumerate(s):
        name, t = (asked[k], x) if isinstance(x, str) and in_place else (named[k], x.get("t") if isinstance(x, dict) else None)
        if name is None or not isinstance(t, str) or (asked and name not in asked):
            continue
        if name in out:
            twice.add(name)
        out[name] = t
    return {k: t for k, t in out.items() if k not in twice}


def engine_errors(translate):
    """Every engine's translate(): an exception that is not a bad answer (ValueError, KeyError, TypeError: asked again)
    becomes EngineError, so the fallback engine takes over. A timeout from urllib (TimeoutError, not wrapped in URLError)
    or subprocess (TimeoutExpired) and OSError otherwise ended the whole job (measured)."""
    def wrapped(self, *a, **kw):
        try:
            return translate(self, *a, **kw)
        except (EngineError, ValueError, KeyError, TypeError):
            raise
        except (TimeoutError, subprocess.TimeoutExpired) as e:
            raise EngineError(f"{getattr(self, 'label', self.name)} did not answer in time ({e})", "timeout")
        except Exception as e:
            raise EngineError(f"{getattr(self, 'label', self.name)}: {type(e).__name__}: {e}", "error")
    return wrapped

# ---------------------------------------------------------------------------------------------------------------------
# The engines of this process

PRESETS = {k: p for k, p in AI.PROVIDERS.items() if p.get("api") != "anthropic"}      # what Settings offers as API providers
NOTIFY = None                              # make_reader sets it to its event writer: the window shows a wait
# ÖNERİ-275: while a provider's limit makes the job wait, the window can send the rest to another engine. It passes a control file (OKUMA_CONTROL); a
# line "skip <engine name>" ends the wait at once with EngineError code "skip" (target: that engine). NEXT: the engines after the one translating
# ({name, label}), sent with the "waiting" event for the buttons.
CONTROL = os.environ.get("OKUMA_CONTROL") or ""
NEXT = []
SKIPPED = set()                            # engines the user left while they waited for a limit (this job)


def control_skip():
    """The engine the user chose instead of waiting, or None. The line is read once (the file is emptied)."""
    if not CONTROL:
        return None
    try:
        with open(CONTROL, "r+", encoding="utf-8") as f:
            t = f.read().strip()
            if not t:
                return None
            f.seek(0); f.truncate()
    except OSError:
        return None
    return t[5:].strip() if t.startswith("skip ") else None


def _event(e):
    if e["event"] == "waiting" and NOTIFY:
        NOTIFY({"event": "waiting", "engine": e["engine"], "seconds": e["seconds"], "reason": e["reason"], "next": [dict(x) for x in NEXT]})


_JOB, _MADE = None, {}


def job():
    """The engines of this process (one job): one that cannot work (no key, not signed in, a used up quota) is not asked again"""
    global _JOB
    if _JOB is None:
        _JOB = AI.Engines(app="bilingual-reader", key_services=("bilingual-reader-{id}", "Dosya-Adlandirma-{Name}"), on_event=_event,
                          leave=control_skip, find_cli=app_paths.cli, auto_cache=os.environ.get("OKUMA_AUTO_CACHE") or os.path.join(
                              os.path.expanduser("~/Library/Caches"), app_paths.APP_ID, "auto-models.json"))
    return _JOB


def forget():
    """A new job in the same process (tests)"""
    global _JOB
    _JOB = None
    _MADE.clear(); SKIPPED.clear()


def provider(name):
    """ "api:gemini" -> "gemini"; "openai": the provider of OKUMA_API_PRESET (the older single slot)"""
    return name[4:] if name.startswith("api:") else (os.environ.get("OKUMA_API_PRESET") or "groq") if name == "openai" else name


def label(name):
    """The engine's name for people: "api:groq" -> "Groq", "claude" -> "Claude" """
    p = provider(name)
    return PRESETS[p]["name"] if p in PRESETS else {"claude": "Claude", "codex": "Codex", "apple": "Apple", "mock": "Mock"}.get(p, p)


def settings(name, host=None):
    """What the window chose for an engine (job_options.py puts it into the environment)"""
    env, p = os.environ.get, provider(name)
    if p == "claude":
        return {"host": env("OKUMA_CLAUDE_HOST", "") if host is None else host, "model": env("OKUMA_CLAUDE_MODEL")}
    if p == "codex":
        return {"host": env("OKUMA_CODEX_HOST", "") if host is None else host, "model": env("OKUMA_CODEX_MODEL"), "login_home": env("OKUMA_REAL_CODEX_HOME"),
                "home": env("OKUMA_CODEX_HOME") or os.path.join(os.path.expanduser("~/Library/Application Support"), app_paths.APP_ID, "codex-home")}
    if p == "apple-model":
        return {"helper": app_paths.APPLE_MODEL}
    try:
        c = json.loads(env("OKUMA_API_CONFIG") or "{}").get(p, {}) if name.startswith("api:") else {"url": env("OKUMA_API_URL"), "model": env("OKUMA_API_MODEL")}
    except ValueError:
        c = {}
    # Ollama thinks before it translates: gemma4:12b, three sentences to Turkish, 21-31 s instead of 4-5 s, and without it one of them was wrong
    return {"think": True if p == "ollama" else None, "url": c.get("url") or None, "model": c.get("model") or None, "key": env("OKUMA_API_KEY") or None}


def engine(name, host=None, **kw):
    """The ai_engines engine behind a name, the same one while its settings are the same"""
    c = {k: v for k, v in {**settings(name, host), **kw}.items() if v is not None}
    k = provider(name) + json.dumps(c, sort_keys=True)
    if k not in _MADE:
        _MADE[k] = job().make(provider(name), **c)
    return _MADE[k]


def ask(name, text, claude_host=None, mock=None):
    """One free question to an engine -> its reply. mock: what the test engine answers, a function text -> reply"""
    if name == "apple":
        raise EngineError("Apple has no free prompt", "unsupported")
    if provider(name) in SKIPPED:
        raise EngineError(f"{label(name)} was left while it waited for its limit", "skip")
    try:
        return (job().make("mock", replies=mock) if name == "mock" else engine(name, claude_host if name == "claude" else None)).ask(text).text
    except EngineError as e:
        if e.code == "skip":                                   # the user did not want to wait: not for the next part either
            SKIPPED.add(provider(name))
        raise


# ---------------------------------------------------------------------------------------------------------------------
# Engines that translate

SCHEMA = {"type": "object", "additionalProperties": False, "required": ["s"], "properties": {"s": {
    "type": "array", "items": {"type": "object", "additionalProperties": False, "required": ["id", "t"],
                               "properties": {"id": {"type": "string"}, "t": {"type": "string"}}}}}}


class Translator:
    """An ai_engines engine that translates. Claude and Codex keep one conversation per document: earlier sentences stay in context."""
    BATCH = {"claude": 40, "codex": 60}

    def __init__(self, e):
        self.engine, self.name, self.label = e, e.name, e.label
        self.batch = self.BATCH.get(e.name, 20)
        self.talk = e.conversation() if e.supports("conversation") else None
        self.lang_pair = None
        # the translation cache's key: the model as it was chosen ("auto" for an Auto job); a custom or local server is told apart by its address
        self.cache_model = "auto" if getattr(e, "auto", False) else e.model
        self.cache_name = e.name + ("@" + e.url.lower() if e.name in ("custom", "ollama", "lmstudio") else "")

    @property
    def report_name(self):
        """The name in the job's report: with Auto the model that translated ("gemini:gemini-3.6-flash")"""
        return f"{self.name}:{self.engine.model}" if getattr(self.engine, "auto", False) else self.name

    @engine_errors
    def translate(self, src, tgt, items, before=(), after=()):
        ids = [i["id"] for i in items]
        if not self.talk:
            return parse_reply(self.engine.ask(payload(items, before, after), system=instructions(src, tgt), schema=SCHEMA).text, ids)
        last = self.lang_pair

        def request(new):                                       # new: the conversation starts (also again, after it broke off)
            if new or last != (src, tgt):
                head = instructions(src, tgt) + ("" if new else "\nNew target language from now on.")
            else:
                head = f"Next part of the same document, same rules ({LANG_NAME[src]} -> {LANG_NAME[tgt]}):"
            return head + "\n" + payload(items)                 # earlier batches are already in the conversation: no context sentences are sent
        try:
            reply = self.talk.ask(request).text
            self.lang_pair = (src, tgt)
            try:
                return parse_reply(reply, ids)
            except ValueError:
                return parse_reply(self.talk.ask("Your last reply was not valid JSON. Send only the JSON object for the same items.").text, ids)
        except EngineError:
            self.close()                                        # the next question starts a new conversation, with the instructions
            raise

    def close(self):
        if self.talk:
            self.talk.close()
        self.lang_pair = None


class Apple:
    name = "apple"
    batch = 200

    def __init__(self, helper=None):
        self.helper = helper or os.path.join(HERE, "bin", "apple-text")

    @engine_errors
    def translate(self, src, tgt, items, before=(), after=()):
        if not os.access(self.helper, os.X_OK):
            raise EngineError(f"Apple helper missing ({self.helper})")
        req = {"src": src, "tgt": tgt, "items": [{"id": i["id"], "t": i["t"]} for i in items]}
        r = subprocess.run([self.helper, "translate"], input=json.dumps(req, ensure_ascii=False), capture_output=True,
                           text=True, timeout=600)
        try:
            d = json.loads(r.stdout or "{}")
        except ValueError:
            raise EngineError("Apple helper: " + (r.stderr or r.stdout)[:200])
        if "error" in d:
            code = "no_pack" if d["error"].startswith("not installed") else "unsupported" if d["error"].startswith("not supported") else "error"
            raise EngineError("Apple Translation: " + d["error"], code)
        return {x["id"]: x["t"] for x in d.get("items", [])}

    def close(self):
        pass


class Mock(Translator):
    """Test engine: '[tgt] text'. OKUMA_MOCK_FAULT=drop|merge|same|badjson|fail applies to the FIRST call only (OKUMA_MOCK_FAULT_ALL=1: to every
    call); OKUMA_MOCK_DELAY: seconds per call (tests of the Stop button)"""
    def __init__(self, **kw):
        fault, every = os.environ.get("OKUMA_MOCK_FAULT", ""), os.environ.get("OKUMA_MOCK_FAULT_ALL") == "1"
        faults = [{"badjson": "badjson", "fail": "error"}[fault] + ("" if every else "@1")] if fault in ("badjson", "fail") else []
        super().__init__(job().make("mock", replies=self.reply, fault=",".join(faults + ["slow:" + os.environ.get("OKUMA_MOCK_DELAY", "0")]), **kw))
        self.batch, self.fault, self.every = 5, fault, every

    def translate(self, src, tgt, items, before=(), after=()):
        self.tgt = tgt
        return super().translate(src, tgt, items, before, after)

    def reply(self, prompt):
        items = json.loads(prompt)["items"]
        fault = self.fault if self.every or len(self.engine.calls) == 1 else ""
        mark = "%s%s%s" % (self.tgt, ":" + level() if level() else "", ":S" if structure() else "")     # the level shows in the test output
        out = [{"id": i["id"], "t": i["t"] if fault == "same" and n == 0 else "[%s] %s" % (mark, i["t"])} for n, i in enumerate(items)]
        if fault == "drop":
            out.pop()
        elif fault == "merge" and len(out) >= 2:
            out[0]["t"] += " " + out.pop(1)["t"]
        return json.dumps({"s": out}, ensure_ascii=False)


def make(name, **kw):
    """An engine that translates, by name. kw: settings that replace the window's (host, url, model, timeout, key, provider)"""
    if name == "apple":
        return Apple(**kw)
    if name == "mock":
        return Mock(**kw)
    p = kw.pop("provider", None)
    return Translator(engine("api:" + p if p else name, **kw))


# ---------------------------------------------------------------------------------------------------------------------
# What the Settings window asks

def cli_path(name):
    """Path of claude or codex on this Mac, or None (app_paths.cli: the same copy Components shows)."""
    return app_paths.cli(name)


def status(name, host=""):
    """Is Claude Code or Codex ready on this Mac or on an SSH host? -> {"state", "detail"}, for a missing Claude login also "command" """
    return engine(name, host).status()


def list_models(preset=None, url=None):
    """The Settings model picker: {"state": "ok", "models": [...]} or {"state": code, "detail"}"""
    return job().list_models(preset or provider("openai"), url=url or None, key=os.environ.get("OKUMA_API_KEY") or None)


def test_api(preset=None, url=None, model=None, limit=30):
    """The Settings Test button: one tiny request, at most `limit` seconds in all; a limit (429) is reported, not waited out.
    -> {"state": ok | wrong_key | no_model | not_running | no_key | timeout | limit | ..., "detail": the provider's message}"""
    return job().test(preset or provider("openai"), limit, url=url or None, model=model or None, key=os.environ.get("OKUMA_API_KEY") or None)


def main(argv):
    """translate_engines.py status claude|codex [--host H]      -> JSON {"state", "detail"} (no model call)
       translate_engines.py test openai [--preset P] [--url U] [--model M]   -> JSON {"state", "detail"} (one tiny request)
       translate_engines.py models openai [--preset P] [--url U]   -> JSON {"state": "ok", "models": [...]} (no key printed)"""
    opts = {argv[i][2:]: argv[i + 1] for i in range(2, len(argv) - 1, 2) if argv[i].startswith("--")}
    what = argv[0] if len(argv) >= 2 else ""
    if what == "status" and argv[1] in ("claude", "codex"):
        d = status(argv[1], opts.get("host", ""))
    elif what in ("test", "models") and argv[1] in ("openai", "groq"):
        preset = opts.get("preset") or ("groq" if argv[1] == "groq" else None)
        d = test_api(preset, opts.get("url"), opts.get("model")) if what == "test" else list_models(preset, opts.get("url"))
    else:
        print(main.__doc__)
        return 2
    print(json.dumps(d, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
