# -*- coding: utf-8 -*-
"""translate_engines.py - translation engines for the reading-file worker.

Every engine translates a batch of items [{"id", "t"}] from one language to another and returns {id: text}.
Engines may return wrong or missing items; the caller (translate_doc.py) validates and retries.

  openai  any OpenAI-compatible chat completions server; presets in api_presets.json (Groq, OpenAI, OpenRouter, Mistral,
          Gemini, Ollama, LM Studio, custom). Key from the Keychain: service bilingual-reader-<preset> (Settings >
          Translation saves it there). groq = the Groq preset: openai/gpt-oss-120b, json_schema strict, reasoning_effort
          low (measured: half the tokens of medium, 0.4 s for 2 sentences); an older install's service name is still
          read; free tier: 8,000 tokens/min, 1,000 requests/day.
  claude  `claude -p` in ONE long-lived session per document (stream-json input): every batch is a new message in the
          same conversation, so earlier sentences stay in context. Runs on this Mac (default) or over SSH on another
          machine (Settings > Translation > Claude). The first turn is expensive (system prompt),
          later turns are cheap (measured).
  codex   `codex exec` with the ChatGPT login, one session per document (exec, then exec resume).
  apple   on-device Apple Translation through bin/apple-text (language packs must be installed).
  mock    deterministic fake for tests; faults are injected with OKUMA_MOCK_FAULT (drop, merge, badjson, same, fail).
"""
import json, os, queue, re, shlex, shutil, subprocess, sys, tempfile, threading, time, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
import app_paths  # noqa: E402
sys.path.insert(0, app_paths.CORE)
from whole_file import whole, write_whole  # noqa: E402
LANG_NAME = {x["code"]: x["name"]["en"] for x in app_paths.languages()}
PROMPT_VERSION = 1


class EngineError(Exception):
    """The engine cannot work at all (no key, not logged in, no network, language pack missing). code: wrong_key,
    no_key, no_model, not_running, network, limit, login, missing, timeout, http, error (the window explains it)."""
    def __init__(self, msg, code="error"):
        super().__init__(msg)
        self.code = code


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
    """Model reply -> {id: text}. Accepts a ```json fence and leading/trailing prose around one JSON object.
    ids: the ids asked for, in order. An item given as a plain string instead of {"id", "t"} (Groq, 11.12.2026:
    "'/s/3' ... expected object, but got string") is taken by its place when the list has exactly one entry per id."""
    t = (text or "").strip()
    t = re.sub(r"^```(?:json)?\s*|\s*```$", "", t)
    if not t.startswith("{"):
        a, b = t.find("{"), t.rfind("}")
        t = t[a:b + 1] if a >= 0 and b > a else t
    d = json.loads(t)
    if not isinstance(d, dict):                       # e.g. a bare list or a string: a bad answer, asked again
        raise ValueError("the reply is not a JSON object")
    s = d.get("s", d.get("items", []))
    if not isinstance(s, list):
        raise ValueError("the reply has no list of items")
    out = {}
    for k, x in enumerate(s):
        if isinstance(x, dict):
            out[str(x["id"])] = str(x["t"])
        elif isinstance(x, str) and ids and len(s) == len(ids) and str(ids[k]) not in out:
            out[str(ids[k])] = x
    return out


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


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """An API request is never sent on to another address: urllib's redirect kept the Authorization header, so a
    redirect would hand the key to the other server (measured with two local ports)."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(req.full_url, code, f"redirect to {newurl} refused", headers, fp)


API_OPENER = urllib.request.build_opener(NoRedirect)


# ---------------------------------------------------------------------------------------------------------------------

def load_presets():
    """api_presets.json: the providers of the OpenAI-compatible engine (the app's Settings read the same file)."""
    with open(os.path.join(HERE, "api_presets.json"), encoding="utf-8") as f:
        return {p["id"]: p for p in json.load(f)}


PRESETS = load_presets()
GROQ_LEGACY = "Dosya-Adlandirma-Groq"     # an older install kept the Groq key here; still read
# Keys another tool of the user (File Namer) already keeps: read when the app's own entry is missing, then copied once into
# the app's entry, so deleting the other tool's entry later does not break this app
# ÖNERİ-275: while a provider's limit makes the job wait, the window can send the rest to another engine. It passes a
# control file (OKUMA_CONTROL); a line "skip <engine name>" ends the wait at once with EngineError code "skip" (target:
# that engine). NEXT: the engines after the one translating ({name, label}), sent with the "waiting" event for the buttons.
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


def limit_wait(seconds):
    """Waits like time.sleep(seconds); a "skip" line from the window ends it with EngineError code "skip"."""
    end = time.monotonic() + seconds
    while (left := end - time.monotonic()) > 0:
        to = control_skip()
        if to:
            e = EngineError(f"waiting for the limit stopped; {to} takes over", "skip")
            e.target = to
            raise e
        time.sleep(min(0.2, left))


NOTIFY = None                              # make_reader sets it to its event writer: the window shows a wait
LEGACY = {"groq": GROQ_LEGACY, "gemini": "Dosya-Adlandirma-Gemini"}


def keychain_read(service):
    """The key of a Keychain entry, "" if there is none. 10 s at most: a Keychain that waits for a dialog is an error."""
    try:
        r = subprocess.run(["/usr/bin/security", "find-generic-password", "-s", service, "-w"], capture_output=True,
                           text=True, timeout=10)
    except subprocess.TimeoutExpired:
        raise EngineError(f"the Keychain did not answer in 10 s (entry {service})", "keychain")
    return r.stdout.strip()


def keychain_write(service, key):
    """Adds or updates a generic password; the key goes through security's stdin (-i), never into a command line."""
    if not re.fullmatch(r"[\x21-\x7e]+", key) or '"' in key or "\\" in key:
        return False
    cmd = 'add-generic-password -U -s "%s" -a "%s" -w "%s"\n' % (service, os.environ.get("USER", "user"), key)
    r = subprocess.run(["/usr/bin/security", "-i"], input=cmd, capture_output=True, text=True)
    return r.returncode == 0


def key_service(preset):
    """Keychain service of a provider's key: one per provider (Groq keeps the name it always had)."""
    return "bilingual-reader-" + preset


def provider_message(body):
    """The provider's own error text from an error body ({"error": {"message"}}, Google: a list of them), else the body"""
    try:
        d = json.loads(body)
        d = d[0] if isinstance(d, list) and d else d
        m = d.get("error", {}).get("message") if isinstance(d, dict) and isinstance(d.get("error"), dict) else None
        if not m and isinstance(d, dict):
            m = d.get("message") or (d.get("error") if isinstance(d.get("error"), str) else None)
    except (ValueError, AttributeError):
        m = None
    return " ".join(str(m or body).split())[:300]


class OpenAICompatible:
    """Any server with the OpenAI chat completions API: Groq, OpenAI, OpenRouter, Mistral, Gemini, Ollama, LM Studio or
    a custom base URL. The preset gives URL, default model, response format and whether a key is required; the window
    passes URL and model (OKUMA_API_PRESET, OKUMA_API_URL, OKUMA_API_MODEL). Key: OKUMA_API_KEY (tests), else the
    Keychain service bilingual-reader-<preset> (Groq: then the older service name)."""
    batch = 20

    def __init__(self, preset=None, base_url=None, model=None, keychain_service=None, timeout=120):
        self.preset = preset or os.environ.get("OKUMA_API_PRESET") or "groq"
        p = PRESETS.get(self.preset, PRESETS["custom"])
        self.p = p
        self.name = self.preset                 # cache key and messages: "groq" keeps the cache of earlier versions
        self.label = p["name"]
        self.url = (base_url or os.environ.get("OKUMA_API_URL") or p["url"]).rstrip("/")
        env_model = os.environ.get("OKUMA_GROQ_MODEL") if self.preset == "groq" else None
        self.model = model or os.environ.get("OKUMA_API_MODEL") or env_model or ("auto" if p.get("candidates") else p["model"])
        # Auto (presets with a candidate list): the model is chosen at the first request (auto_models: a short probe, or
        # the answer remembered for a day); when it fails (404, 503, timeout) the next one that answered takes over
        self.auto = self.model == "auto"
        self.cache_model = self.model           # the translation cache keeps "auto" as the model of an Auto job
        self.chain = []                         # Auto: the models that answered, fastest first
        self.probe_seconds = {}
        self.probe_failed = {}                  # Auto probe: model -> why it gave no answer (an EngineError code)
        self.services = [keychain_service or (os.environ.get("OKUMA_GROQ_KEYCHAIN") if self.preset == "groq" else None)
                         or key_service(self.preset)] + ([LEGACY[self.preset]] if self.preset in LEGACY else [])
        self.service = self.services[0]
        self.timeout = timeout
        self.format = p.get("format", "none")
        self._key = None
        self.deadline = None                    # Test: the whole request must end by then (time.monotonic())
        self.no_wait = False                    # Test: a limit (429) is reported at once, not waited out
        # cache key: a custom or local server is told apart by its address (two Ollama models of one name on two hosts)
        self.cache_name = self.name + ("@" + self.url.lower() if self.preset in ("custom", "ollama", "lmstudio") else "")

    def key(self):
        if self._key is None:
            self._key = os.environ.get("OKUMA_API_KEY", "")
            for i, service in enumerate([] if self._key else self.services):
                self._key = keychain_read(service)
                if self._key:
                    if i and self.services[0] == key_service(self.preset):   # found in the other tool's entry: copy once
                        keychain_write(self.services[0], self._key)
                    break
            if not self._key and self.p.get("key"):
                raise EngineError(f"{self.label} key not found in the Keychain (service {self.service})", "no_key")
        return self._key

    def _error(self, code, body):
        """HTTP error -> EngineError with a code the window can explain; the text quotes the provider's own message.
        no_model only when that message is about the model (a 404 may also mean a retired model or a wrong path)."""
        msg = provider_message(body)
        said = f" (HTTP {code}): {msg}" if msg else f" (HTTP {code})"
        low = msg.lower()
        if code in (401, 403):
            return EngineError(f"{self.label} refused the key{said}", "wrong_key")
        if code in (400, 404) and "model" in low and re.search(r"not found|does not exist|not exist|invalid model|unknown model|model_not_found|no longer available|not supported", low):
            return EngineError(f"{self.label}: model {self.model or '(empty)'} can't be used{said}", "no_model")
        if code == 429:
            return EngineError(f"{self.label} limit reached{said}", "limit")
        if code == 503:
            return EngineError(f"{self.label} is busy{said}", "unavailable")
        return EngineError(f"{self.label}{said}", "http")

    def chat(self, messages, schema=None):
        """One chat completion -> the reply text. 429: waits as long as the server says (up to 3 times). A server that
        rejects response_format (HTTP 400 naming it) is asked once more without it."""
        if not self.url:
            raise EngineError("No base URL for the OpenAI-compatible engine", "no_url")
        if not self.model:
            raise EngineError(f"No model chosen for {self.label}", "no_model")
        if self.auto and self.model == "auto":
            self.auto_models()
        body = {"model": self.model, "messages": messages, **self.p.get("extra", {})}
        if schema and self.format == "schema":
            body["response_format"] = {"type": "json_schema", "json_schema": {"name": "translation", "strict": True, "schema": schema}}
        elif schema and self.format == "object":
            body["response_format"] = {"type": "json_object"}
        # Groq's CDN answers 403 to Python's default User-Agent (measured)
        headers = {"Content-Type": "application/json", "User-Agent": "bilingual-reader/1.0"}
        if self.key():
            headers["Authorization"] = f"Bearer {self.key()}"
        waits = 0
        for attempt in range(12):
            req = urllib.request.Request(self.url + "/chat/completions", data=json.dumps(body).encode(), headers=headers)
            try:
                with API_OPENER.open(req, timeout=self._time_left()) as f:
                    d = json.load(f)
                return d["choices"][0]["message"]["content"] or ""
            except urllib.error.HTTPError as e:
                text = e.read().decode("utf-8", "replace")
                if e.code == 429 and waits < 3 and not self.no_wait:   # minute limit: wait as long as the server says
                    waits += 1
                    s = min(float(e.headers.get("retry-after") or 10), 60)
                    if NOTIFY:
                        NOTIFY({"event": "waiting", "engine": self.label, "seconds": s, "reason": "limit", "next": [dict(x) for x in NEXT]})
                    limit_wait(s)
                    continue
                # The model's JSON did not match the schema (Groq: code json_validate_failed, with the text it generated in
                # failed_generation): that text is the reply (parse_reply repairs what is unambiguous); without it the
                # error is "bad_json": the caller asks again for this part only, the engine stays in use
                if e.code == 400 and re.search(r"json_validate_failed|does not match the expected schema|failed to (generate|validate) json|failed_generation", text, re.I):
                    try:
                        fg = json.loads(text).get("error", {}).get("failed_generation")
                    except (ValueError, AttributeError):
                        fg = None
                    if isinstance(fg, str) and fg.strip():
                        return fg
                    raise EngineError(f"{self.label}: the answer did not match the expected JSON ({provider_message(text)})", "bad_json")
                if e.code == 400 and "response_format" in body and re.search(r"response_format|json_schema|json_object", text):
                    body.pop("response_format")
                    continue
                err = self._error(e.code, text)
            except urllib.error.URLError as e:
                refused = isinstance(e.reason, ConnectionRefusedError) or "refused" in str(e.reason).lower()
                if refused:
                    raise EngineError(f"{self.label}: no server at {self.url} (is it running?)", "not_running")
                if not isinstance(e.reason, TimeoutError):
                    raise EngineError(f"{self.label} not reachable ({e.reason})", "network")
                err = EngineError(f"{self.label} did not answer in time", "timeout")
            except TimeoutError:                           # a read timeout comes unwrapped, not as URLError (measured)
                err = EngineError(f"{self.label} did not answer in time", "timeout")
            except (KeyError, IndexError, ValueError) as e:
                raise EngineError(f"{self.label}: unexpected answer ({e})", "http")
            # Auto: a model that is gone, busy (503) or too slow hands the request to the next one that answered
            if self.auto and err.code in ("no_model", "unavailable", "timeout") and self._next_model():
                body["model"] = self.model
                continue
            raise err
        raise EngineError(f"{self.label} limit reached", "limit")

    # Auto model ------------------------------------------------------------------------------------------------------
    def candidates(self, ids):
        """The short list to probe: per rule of the preset ("candidates", regexes in order of preference) its 3 newest
        numbered models; at most 6. Gemini, measured 08.12.2026: of 3.8/3.7/3.6-flash, flash-latest and 3.5/2.5-flash-lite,
        3.6-flash and 3.5-flash-lite answered (21 s, 19 s); the others were busy (503), silent for 30 s or retired (404)."""
        num = lambda i: [int(x) for x in re.findall(r"\d+", i)]
        out = []
        for rx in self.p.get("candidates", []):
            for m in sorted((i for i in ids if re.search(rx, i) and i not in out), key=num, reverse=True)[:3]:
                out.append(m)
        return out[:6]

    def probe(self, models, limit=30, wait_all=False):
        """One short translation to each model at once (at most `limit` s each); returns when the first one answers
        correctly (wait_all: when all have ended). self.chain fills with the models that answered, fastest first;
        later ones are added as they answer and the remembered list is written again."""
        lock, first, ended = threading.Lock(), threading.Event(), []
        msg = [{"role": "user", "content": "Translate into Turkish. Answer with the translation only: Guten Morgen."}]

        def one(m):
            e = OpenAICompatible(self.preset, base_url=self.url, model=m, timeout=limit)
            e._key = self.key(); e.deadline = time.monotonic() + limit; e.no_wait = True
            t0 = time.monotonic()
            why = "empty"
            try:
                ok = bool(re.search(r"\w", e.chat(msg)))
            except EngineError as x:
                ok, why = False, x.code
            with lock:
                if not ok:
                    self.probe_failed[m] = why
                if ok:
                    self.chain.append(m); self.probe_seconds[m] = round(time.monotonic() - t0, 1)
                    auto_remember(self, self.chain)
                    first.set()
                ended.append(m)
                if len(ended) == len(models):
                    first.set()
        self.chain = []; self.probe_t = time.time(); self.probe_failed = {}
        threads = [threading.Thread(target=one, args=(m,), daemon=True) for m in models]
        for th in threads:
            th.start()
        if wait_all:
            for th in threads:
                th.join(limit + 1)
            with lock:
                for m in models:
                    if m not in self.chain and m not in self.probe_failed:
                        self.probe_failed[m] = "timeout"
        else:
            first.wait(limit + 1)
        with lock:
            return list(self.chain)

    def auto_models(self, fresh=False, wait_all=False):
        """Auto: the remembered models (a day old at most) or a probe of the candidates; the first becomes self.model"""
        chain = [] if fresh else auto_recall(self)
        if not chain:
            cands = self.candidates(self.models())
            if not cands:
                raise EngineError(f"{self.label}: no model to try in its list", "no_model")
            chain = self.probe(cands, wait_all=wait_all)
            if not chain:
                raise EngineError(f"{self.label}: none of {', '.join(cands)} answered in 30 s", "timeout")
        self.chain = list(chain)
        self.model = self.chain[0]
        return self.chain

    def _next_model(self):
        """Auto: drops the failing model (also from the remembered list) and takes the next one that answered"""
        if self.model in self.chain:
            self.chain.remove(self.model)
            auto_remember(self, self.chain)
        if not self.chain:
            return False
        self.model = self.chain[0]
        return True

    @property
    def report_name(self):
        """The name in the job's report: with Auto the model that translated ("gemini:gemini-3.6-flash")"""
        return f"{self.preset}:{self.model}" if self.auto else self.name

    def _time_left(self):
        """The socket timeout of the next request: the engine's timeout, or what is left until the deadline"""
        if self.deadline is None:
            return self.timeout
        left = self.deadline - time.monotonic()
        if left <= 0.5:
            raise EngineError(f"{self.label} did not answer in time", "timeout")
        return min(self.timeout, left)

    def models(self):
        """The model names the server offers: GET {base}/models (OpenAI's list format). Gemini's OpenAI-compatible endpoint
        names them "models/gemini-…"; the prefix is dropped (the chat request takes the plain name)."""
        if not self.url:
            raise EngineError("No base URL for the OpenAI-compatible engine", "no_url")
        headers = {"User-Agent": "bilingual-reader/1.0"}
        if self.key():
            headers["Authorization"] = f"Bearer {self.key()}"
        try:
            with API_OPENER.open(urllib.request.Request(self.url + "/models", headers=headers), timeout=min(30, self._time_left())) as f:
                d = json.load(f)
        except urllib.error.HTTPError as e:
            raise self._error(e.code, e.read().decode("utf-8", "replace"))
        except (urllib.error.URLError, TimeoutError) as e:
            raise EngineError(f"{self.label}: no model list ({getattr(e, 'reason', e)})", "network")
        except ValueError as e:
            raise EngineError(f"{self.label}: unexpected model list ({e})", "http")
        return sorted({re.sub(r"^models/", "", m["id"]) for m in d.get("data", []) if isinstance(m, dict) and m.get("id")})

    @engine_errors
    def translate(self, src, tgt, items, before=(), after=()):
        schema = {"type": "object", "additionalProperties": False, "required": ["s"], "properties": {"s": {
            "type": "array", "items": {"type": "object", "additionalProperties": False, "required": ["id", "t"],
                                       "properties": {"id": {"type": "string"}, "t": {"type": "string"}}}}}}
        return parse_reply(self.chat([{"role": "system", "content": instructions(src, tgt)},
                                      {"role": "user", "content": payload(items, before, after)}], schema), [i["id"] for i in items])

    def close(self):
        pass


class Groq(OpenAICompatible):
    """The Groq preset (punctuate.py and older settings use this name)."""
    def __init__(self, model=None, keychain_service=None, timeout=120):
        super().__init__("groq", model=model, keychain_service=keychain_service, timeout=timeout)


class Claude:
    """One `claude -p` process = one conversation for the whole document."""
    name = "claude"
    batch = 40

    def __init__(self, host=None, model=None, timeout=240):
        self.host = host if host is not None else os.environ.get("OKUMA_CLAUDE_HOST", "")
        self.model = model or os.environ.get("OKUMA_CLAUDE_MODEL", "sonnet")
        self.timeout = timeout
        self.proc, self.lines, self.lang_pair = None, None, None

    def _start(self):
        flags = (f'-p --input-format stream-json --output-format stream-json --verbose --tools "" '
                 f'--no-session-persistence --model {self.model}')
        # the same lookup as the status check: on this Mac cli_path, over SSH the remote PATH with its usual places
        if self.host:
            cmd = SSH + [self.host, f'cd "$(mktemp -d)" && {REMOTE_PATH}; env -u ANTHROPIC_API_KEY claude {flags}']
            env, cwd = None, None
        else:
            claude = cli_path("claude")
            if not claude:
                raise EngineError("claude not found (install Claude Code)", "missing")
            # An API key in the environment takes precedence over the subscription: removed on purpose
            env = {k: v for k, v in os.environ.items() if k != "ANTHROPIC_API_KEY"}
            cwd = tempfile.mkdtemp(prefix="okuma-claude-")
            cmd = ["/bin/sh", "-c", f'exec "{claude}" {flags}']
        # stderr into a file: an unread pipe fills up and blocks claude
        self.err = tempfile.TemporaryFile(mode="w+")
        self.proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=self.err,
                                     text=True, bufsize=1, env=env, cwd=cwd)
        self.lines = queue.Queue()

        def pump(stream):
            for line in stream:
                self.lines.put(line)
            self.lines.put(None)
        threading.Thread(target=pump, args=(self.proc.stdout,), daemon=True).start()

    def _ask(self, text):
        if self.proc is None or self.proc.poll() is not None:
            self._start()
        msg = {"type": "user", "message": {"role": "user", "content": text}}
        try:
            self.proc.stdin.write(json.dumps(msg, ensure_ascii=False) + "\n")
            self.proc.stdin.flush()
        except BrokenPipeError:
            raise EngineError("Claude process ended: " + self._stderr())
        deadline = time.time() + self.timeout
        while True:
            try:
                line = self.lines.get(timeout=max(1, deadline - time.time()))
            except queue.Empty:
                self.close()
                raise EngineError("Claude did not answer in time")
            if line is None:
                raise EngineError("Claude process ended: " + self._stderr())
            try:
                d = json.loads(line)
            except ValueError:
                continue
            if d.get("type") == "result":
                res = d.get("result") or ""
                if d.get("is_error") or re.search(r"(?i)failed to authenticate|not logged in|oauth", res[:200]):
                    raise EngineError("Claude: " + res[:200])
                return res

    def _stderr(self):
        try:
            self.err.seek(0)
            return (self.err.read() or "")[-300:].strip()
        except Exception:
            return ""

    @engine_errors
    def translate(self, src, tgt, items, before=(), after=()):
        if self.lang_pair != (src, tgt):
            head = instructions(src, tgt) + ("\nNew target language from now on." if self.lang_pair else "")
            self.lang_pair = (src, tgt)
        else:
            head = f"Next part of the same document, same rules ({LANG_NAME[src]} -> {LANG_NAME[tgt]}):"
        # Earlier batches are already in the conversation: no context sentences are sent
        reply = self._ask(head + "\n" + payload(items))
        try:
            return parse_reply(reply)
        except ValueError:
            reply = self._ask("Your last reply was not valid JSON. Send only the JSON object for the same items.")
            return parse_reply(reply)

    def close(self):
        if self.proc and self.proc.poll() is None:
            try:
                self.proc.stdin.close()
                self.proc.wait(timeout=10)
            except Exception:
                self.proc.kill()
        self.proc = None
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
            raise EngineError("Apple Translation: " + d["error"])
        return {x["id"]: x["t"] for x in d.get("items", [])}

    def close(self):
        pass


# CLI engines (Claude Code, Codex): where the program is, and whether it can work -------------------------------------
CLI_STATUS = {"claude": ["auth", "status"], "codex": ["login", "status"]}
REMOTE_PATH = 'PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"'
SSH = ["/usr/bin/ssh", "-o", "BatchMode=yes", "-o", "ClearAllForwardings=yes", "-o", "ConnectTimeout=10"]


def cli_path(name):
    """Path of claude or codex on this Mac, or None (app_paths.cli: the same copy Components shows)."""
    return app_paths.cli(name)


def login_command(path):
    """What the user types in Terminal to start Claude Code and sign in. ~/.local/bin is not on macOS's default PATH, so a
    copy there is named with its folder (the plain name would be "command not found" after an install from Components)."""
    local = os.path.expanduser("~/.local/bin/")
    return "~/.local/bin/" + path[len(local):] if path.startswith(local) else os.path.basename(path)


def parse_status(name, rc, out):
    """Output of `claude auth status` / `codex login status` (or of ssh running it) -> (state, detail).
    state: active | login | missing | unreachable | error."""
    t = (out or "").strip()
    low = t.lower()
    if rc == 127 or re.search(r"command not found|no such file or directory", low):
        return "missing", ""
    if rc == 255 and re.search(r"ssh:|could not resolve|connection refused|timed out|permission denied \(", low):
        return "unreachable", t.splitlines()[-1][:200] if t else "ssh failed"
    if name == "claude" and "{" in t:
        try:
            d = json.loads(t[t.find("{"):t.rfind("}") + 1])
            if d.get("loggedIn"):
                return "active", d.get("authMethod", "")
            return "login", ""
        except ValueError:
            pass
    if re.search(r"not logged in|please log ?in|login required|invalid api key|unauthori[sz]ed|authentication failed|token (has )?expired", low):
        return "login", ""
    if rc == 0 and (name != "codex" or "logged in" in low):
        return "active", t.splitlines()[0][:120] if t else ""
    return "error", t.splitlines()[-1][:200] if t else f"exit {rc}"


def status(name, host=""):
    """Is the CLI engine ready on this Mac or on an SSH host? The cheapest reliable check: its own auth status command
    (no model call, no quota). -> {"state", "detail"}, for a local Claude login also "command" (login_command)"""
    args = CLI_STATUS[name]
    env = {k: v for k, v in os.environ.items() if k != "ANTHROPIC_API_KEY"}
    if host:
        cmd = SSH + [host, f"{REMOTE_PATH}; env -u ANTHROPIC_API_KEY {name} {' '.join(args)}"]
    else:
        path = cli_path(name)
        if not path:
            return {"state": "missing", "detail": ""}
        cmd = [path] + args
        env["PATH"] = "/opt/homebrew/bin:/usr/local/bin:" + env.get("PATH", "/usr/bin:/bin")
        if name == "codex":
            env["CODEX_HOME"] = codex_home()[0]                # the same login the engine uses
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=25, env=env, stdin=subprocess.DEVNULL)
    except subprocess.TimeoutExpired:
        return {"state": "error", "detail": "no answer in 25 s"}
    except OSError as e:
        return {"state": "missing", "detail": str(e)}
    state, detail = parse_status(name, r.returncode, (r.stdout or "") + "\n" + (r.stderr or ""))
    if state == "login" and name == "claude" and not host:
        return {"state": state, "detail": detail, "command": login_command(path)}
    return {"state": state, "detail": detail}


CODEX_INSTRUCTIONS = ("You are a translation engine inside a reading app. Translate exactly what the user message asks and "
                      "reply only with the JSON it asks for. Never run commands, read files or use tools.")
# Codex's own agent context is left out: its base instructions (replaced by CODEX_INSTRUCTIONS), skills, permissions,
# apps, environment and collaboration texts, plugins and sub-agents. Measured with codex-cli 0.172.0, one sentence:
# 36,571 input tokens / 5.6 s per turn with everything, 8,861 / 3.4 s without. resume needs every flag again.
CODEX_FLAGS = ["-c", "skills.include_instructions=false", "-c", "include_permissions_instructions=false",
               "-c", "include_apps_instructions=false", "-c", "include_environment_context=false",
               "-c", "include_collaboration_mode_instructions=false", "-c", "project_doc_max_bytes=0",
               "--disable", "plugins", "--disable", "apps", "--disable", "multi_agent"]


def codex_home():
    """The app's own CODEX_HOME: the user's global ~/.codex/AGENTS.md (personal rules) would otherwise go with every
    translation; no setting turns it off, only another CODEX_HOME. It holds the short instruction file, the sessions of
    our documents and auth.json as a symlink to the user's login. Codex may replace auth.json with a file when it
    refreshes the token: a newer file is copied back to the user's login, then the symlink is made again."""
    import app_paths
    real_home = os.environ.get("OKUMA_REAL_CODEX_HOME") or os.path.expanduser("~/.codex")
    real = os.path.join(real_home, "auth.json")
    home = os.environ.get("OKUMA_CODEX_HOME") or os.path.join(
        os.path.expanduser("~/Library/Application Support"), app_paths.APP_ID, "codex-home")
    os.makedirs(home, exist_ok=True)
    ours = os.path.join(home, "auth.json")
    if os.path.isfile(ours) and not os.path.islink(ours):
        if not os.path.exists(real) or os.path.getmtime(ours) > os.path.getmtime(real):
            mask = os.umask(0o077)                                 # only the user may read it, also when there was no login file before
            try:
                with whole(real) as tmp:
                    shutil.copyfile(ours, tmp)
            finally:
                os.umask(mask)
        os.remove(ours)
    if os.path.islink(ours) and os.readlink(ours) != real:
        os.remove(ours)
    if not os.path.lexists(ours) and os.path.exists(real):
        os.symlink(real, ours)
    instr = os.path.join(home, "translation-instructions.md")
    if not os.path.exists(instr) or open(instr, encoding="utf-8").read() != CODEX_INSTRUCTIONS:
        with open(instr, "w", encoding="utf-8") as f:
            f.write(CODEX_INSTRUCTIONS)
    return home, instr


class Codex:
    """`codex exec` with the user's ChatGPT login (no API key). One Codex session per document: the first batch starts
    it (`codex exec --json`, the id comes in thread.started), later batches continue it (`codex exec resume <id>`), so
    earlier sentences stay in context. The prompt goes in on stdin ("-"). On this Mac it runs in the app's own
    CODEX_HOME with a short instruction file and without Codex's agent context (CODEX_FLAGS, codex_home). Over SSH
    (OKUMA_CODEX_HOST) the same flags go along; the other computer's CODEX_HOME stays."""
    name = "codex"
    batch = 60

    def __init__(self, host=None, model=None, timeout=300):
        self.host = host if host is not None else os.environ.get("OKUMA_CODEX_HOST", "")
        self.model = model or os.environ.get("OKUMA_CODEX_MODEL", "")
        self.timeout = timeout
        self.thread, self.lang_pair, self.cwd = None, None, None

    def _cmd(self, instr):
        flags = (["-c", f"model_instructions_file={instr}"] if instr else []) + CODEX_FLAGS
        if self.thread:
            args = ["exec", "resume", "--skip-git-repo-check", "--json"] + flags + [self.thread, "-"]
        else:
            args = ["exec", "--skip-git-repo-check", "--sandbox", "read-only", "--color", "never", "--json"] + flags \
                + (["-m", self.model] if self.model else []) + ["-"]
        if self.host:
            return SSH + [self.host, f'cd "$(mktemp -d)" && {REMOTE_PATH}; codex ' + " ".join(shlex.quote(a) for a in args)], None
        path = cli_path("codex")
        if not path:
            raise EngineError("codex not found (install the Codex CLI)", "missing")
        if self.cwd is None:
            self.cwd = tempfile.mkdtemp(prefix="okuma-codex-")
        return [path] + args, self.cwd

    def _ask(self, text):
        env = dict(os.environ)
        env["PATH"] = "/opt/homebrew/bin:/usr/local/bin:" + env.get("PATH", "/usr/bin:/bin")
        instr = None
        if not self.host:
            env["CODEX_HOME"], instr = codex_home()
        cmd, cwd = self._cmd(instr)
        try:
            r = subprocess.run(cmd, input=text, capture_output=True, text=True, timeout=self.timeout, cwd=cwd, env=env)
        except subprocess.TimeoutExpired:
            raise EngineError("Codex did not answer in time", "timeout")
        finally:
            if not self.host:
                codex_home()                                   # a token refresh may have replaced the symlink
        reply, failure = None, ""
        for line in r.stdout.splitlines():
            try:
                d = json.loads(line)
            except ValueError:
                continue
            if d.get("type") == "thread.started":
                self.thread = self.thread or d.get("thread_id")
            elif d.get("type") == "item.completed" and (d.get("item") or {}).get("type") == "agent_message":
                reply = d["item"].get("text", "")
            elif d.get("type") in ("turn.failed", "error"):
                failure = json.dumps(d.get("error") or d.get("message") or d)[:300]
        if reply is None:
            detail = failure or (r.stderr or "").strip()[-300:] or f"exit {r.returncode}"
            state, _ = parse_status("codex", r.returncode, detail)
            raise EngineError("Codex: " + detail, "login" if state == "login" else ("missing" if state == "missing" else "error"))
        return reply

    @engine_errors
    def translate(self, src, tgt, items, before=(), after=()):
        if self.lang_pair != (src, tgt):
            head = instructions(src, tgt) + ("\nNew target language from now on." if self.lang_pair else "")
            self.lang_pair = (src, tgt)
        else:
            head = f"Next part of the same document, same rules ({LANG_NAME[src]} -> {LANG_NAME[tgt]}):"
        head = "Do not run commands or read files; only translate.\n" + head
        reply = self._ask(head + "\n" + payload(items))
        try:
            return parse_reply(reply)
        except ValueError:
            return parse_reply(self._ask("Your last reply was not valid JSON. Send only the JSON object for the same items."))

    def close(self):
        if self.cwd and os.path.isdir(self.cwd) and not os.listdir(self.cwd):
            os.rmdir(self.cwd)
        self.thread, self.lang_pair, self.cwd = None, None, None


class Mock:
    """Test engine: '[tgt] text'. OKUMA_MOCK_FAULT=drop|merge|badjson|same|fail applies to the FIRST call only
    (OKUMA_MOCK_FAULT_ALL=1: to every call)."""
    name = "mock"
    batch = 5

    def __init__(self):
        self.calls = 0

    @engine_errors
    def translate(self, src, tgt, items, before=(), after=()):
        self.calls += 1
        time.sleep(float(os.environ.get("OKUMA_MOCK_DELAY", "0")))   # tests of the Stop button
        fault = os.environ.get("OKUMA_MOCK_FAULT", "")
        if self.calls > 1 and os.environ.get("OKUMA_MOCK_FAULT_ALL") != "1":
            fault = ""
        if fault == "fail":
            raise EngineError("mock engine unavailable")
        if fault == "badjson":
            return parse_reply("this is not json")
        out = {i["id"]: f"[{tgt}{':' + level() if level() else ''}{':S' if structure() else ''}] {i['t']}" for i in items}   # the level shows in the test output
        if fault == "drop" and items:
            out.pop(items[-1]["id"])
        elif fault == "merge" and len(items) >= 2:
            a, b = items[0]["id"], items[1]["id"]
            out[a] = out[a] + " " + out.pop(b)
        elif fault == "same" and items:
            out[items[0]["id"]] = items[0]["t"]
        return out

    def close(self):
        pass


def api_config(preset):
    """The URL and model the window set for one API provider (OKUMA_API_CONFIG: {"groq": {"url", "model"}, ...}); {} if none"""
    try:
        return json.loads(os.environ.get("OKUMA_API_CONFIG") or "{}").get(preset, {})
    except ValueError:
        return {}


def make(name, **kw):
    """An engine by name: "api:<provider>" is that provider of the OpenAI-compatible engine (several can be in one chain:
    Groq, then Gemini …); "openai" is the provider of OKUMA_API_PRESET (the older single slot)"""
    if name.startswith("api:"):
        c = api_config(name[4:])
        return OpenAICompatible(name[4:], base_url=c.get("url") or None, model=c.get("model") or None, **kw)
    return {"groq": Groq, "openai": OpenAICompatible, "claude": Claude, "codex": Codex, "apple": Apple, "mock": Mock}[name](**kw)


AUTO_DAY = 86400


def _auto_file():
    return os.environ.get("OKUMA_AUTO_CACHE") or os.path.join(os.path.expanduser("~"), "Library", "Caches",
                                                              "io.github.mehmet520.bilingual-reader", "auto-models.json")


def _auto_key(e):
    return e.preset + "|" + e.url


def auto_recall(e):
    """The models that answered the last probe, if it is less than a day old"""
    try:
        d = json.load(open(_auto_file())).get(_auto_key(e), {})
    except (OSError, ValueError):
        return []
    return d.get("models", []) if time.time() - d.get("t", 0) < AUTO_DAY else []


def auto_remember(e, chain):
    try:
        f = _auto_file()
        os.makedirs(os.path.dirname(f), exist_ok=True)
        try:
            d = json.load(open(f))
        except (OSError, ValueError):
            d = {}
        d[_auto_key(e)] = {"t": getattr(e, "probe_t", None) or d.get(_auto_key(e), {}).get("t", time.time()), "models": list(chain)}
        write_whole(f, json.dumps(d))
    except OSError:
        pass


def list_models(preset=None, url=None):
    """The Settings model picker and the Terminal check: {"state": "ok", "models": [...]} or {"state": code, "detail"}"""
    try:
        return {"state": "ok", "models": OpenAICompatible(preset, base_url=url, timeout=30).models()}
    except EngineError as e:
        return {"state": e.code, "detail": str(e)}


def probe_rows(e):
    """The Auto probe for the Test button: the models that answered (fastest first, seconds), then the others with
    the reason (an EngineError code: limit, timeout, no_model, http …) -> [{"model", "seconds"} | {"model", "error"}]"""
    ok = sorted(e.chain, key=lambda m: e.probe_seconds.get(m, 0))
    return ([{"model": m, "seconds": e.probe_seconds.get(m, 0)} for m in ok]
            + [{"model": m, "error": c} for m, c in e.probe_failed.items() if m not in ok])


def test_api(preset=None, url=None, model=None, limit=30):
    """The Settings Test button: one tiny request, at most `limit` seconds in all; a limit (429) is reported, not waited out.
    -> {"state": ok | wrong_key | no_model | not_running | no_key | timeout | limit | ..., "detail": the provider's message}"""
    out = {}

    def run():
        try:
            e = OpenAICompatible(preset, base_url=url, model=model, timeout=limit)
            if e.auto:                                  # Auto: a fresh probe; which answered and how fast
                e.no_wait = True
                chain = e.auto_models(fresh=True, wait_all=True)
                out.update({"state": "ok", "model": chain[0], "models": chain,
                            "detail": ", ".join(f"{m} {e.probe_seconds.get(m, 0)} s" for m in chain), "rows": probe_rows(e)})
                return
            e.deadline = time.monotonic() + limit - 2; e.no_wait = True
            reply = e.chat([{"role": "user", "content": "Reply with the single word OK."}])
            out.update({"state": "ok", "detail": reply.strip()[:60], "model": e.model})
        except EngineError as x:
            out.update({"state": x.code, "detail": str(x)})
            if "e" in locals() and getattr(e, "probe_failed", None):
                out["rows"] = probe_rows(e)
            if x.code == "no_model" and e.deadline - time.monotonic() > 3:   # say which ones exist
                try:
                    ms = e.models()
                except EngineError:
                    ms = []
                if ms:
                    out.update({"detail": str(x) + "; available: " + ", ".join(ms[:15]), "models": ms})
    t = threading.Thread(target=run, daemon=True)
    t.start(); t.join(limit)
    return dict(out) if out else {"state": "timeout", "detail": f"no answer in {limit} s"}


def main(argv):
    """translate_engines.py status claude|codex [--host H]      -> JSON {"state", "detail"} (no model call)
       translate_engines.py test openai [--preset P] [--url U] [--model M]   -> JSON {"state", "detail"} (one tiny request)
       translate_engines.py models openai [--preset P] [--url U]   -> JSON {"state": "ok", "models": [...]} (no key printed)"""
    opts = {argv[i][2:]: argv[i + 1] for i in range(2, len(argv) - 1, 2) if argv[i].startswith("--")}
    if len(argv) >= 2 and argv[0] == "status" and argv[1] in CLI_STATUS:
        print(json.dumps(status(argv[1], opts.get("host", ""))))
        return 0
    if len(argv) >= 2 and argv[0] == "test" and argv[1] in ("openai", "groq"):
        print(json.dumps(test_api(opts.get("preset") or (argv[1] if argv[1] == "groq" else None), opts.get("url"), opts.get("model")), ensure_ascii=False))
        return 0
    if len(argv) >= 2 and argv[0] == "models" and argv[1] in ("openai", "groq"):
        print(json.dumps(list_models(opts.get("preset") or (argv[1] if argv[1] == "groq" else None), opts.get("url")), ensure_ascii=False))
        return 0
    print(main.__doc__)
    return 2


if __name__ == "__main__":
    import sys
    sys.exit(main(sys.argv[1:]))
