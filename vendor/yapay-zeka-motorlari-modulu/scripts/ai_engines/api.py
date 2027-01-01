"""api.py - the engines behind an HTTP address: every OpenAI-compatible server, Anthropic's Messages API and Ollama's own API. providers.json names
them: address, default model, whether a key is needed, how JSON is asked for, and the models Auto may try."""
import json
import os
import re
import urllib.parse

from . import http, images, keys, learnt
from .auto import Auto
from .bounds import Bounds
from .engine import Engine, Reply, Request, Usage
from .errors import AuthenticationError, BadReplyError, EngineError, NotFoundError, NotInstalledError

HERE = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(HERE, "providers.json"), encoding="utf-8") as _f:
    PROVIDERS = {p["id"]: p for p in json.load(_f)}


# How an answer ends when it is whole (OpenAI: stop, Anthropic: end_turn, stop_sequence; other servers: eos, nothing). Any other end (length, max_tokens,
# model_context_window_exceeded …) means that something is missing
WHOLE = (None, "", "stop", "eos", "eos_token", "stop_sequence", "end_turn")

# A 400 that says the model never takes the field, and one that is about the schema of this question only
NEVER = re.compile(r"not support|unsupported|not (allowed|permitted|available)|unknown (field|name|param)|unrecognized|extra inputs|unexpected", re.I)
ONE_SCHEMA = re.compile(r"invalid schema|propert|keyword|schema for|in (the|your) schema|schema (is|must)", re.I)
FORMS = ("response_format", "format", "output_config")       # the fields that carry the schema
STATUS_SECONDS = 5


class APIEngine(Auto, Engine):
    """A provider of providers.json. config: url, model ("auto": the first model that answers), key, context, prefer (Auto's rules), timeout, extra (fields of
    the request; None: leave the provider's own one out)"""

    def __init__(self, name, config, run):
        self.p = PROVIDERS.get(config.get("provider") or name, PROVIDERS["custom"])
        super().__init__(name, {"training": self.p.get("training", "depends"), "note": self.p.get("note", ""), **config}, run)
        self.label = config.get("label") or self.p["name"]
        self.url = (config.get("url") or self.p["url"]).rstrip("/")
        self.model = config.get("model") or ("auto" if config.get("prefer") or self.p.get("candidates") else self.p["model"])
        self.auto_start()
        self.services = keys.services(run.key_services, self.p)
        self._key, self._tried, self._entries = None, [], iter(self.services)

    def supports(self, what):
        if what == "images":
            return True if self.p.get("images") else None        # None: it depends on the chosen model
        if what == "schema":
            return self.p.get("format", "none") != "none"
        return super().supports(what)

    @property
    def local(self):
        """On this computer: its address, not only its name (a changed address may point elsewhere)"""
        return http.is_local(self.url)

    def destination(self):
        d = super().destination()
        if not d["local"] and self.p["id"] == "custom":
            d["to"] = urllib.parse.urlsplit(self.url).hostname or self.label
        return d

    def _secrets(self):
        return [k for k in (self._key, *self._tried) if k]

    # the key --------------------------------------------------------------------------------------------------------------
    def key(self):
        """The key: given by the host, the provider's environment variable (env_keys), else the first Keychain entry that has one"""
        if self._key is None:
            self._key = self.config.get("key") or (os.environ.get(self.p.get("envKey") or "", "") if self.run.env_keys else "") or self._next_key()
            if not self._key and self.p.get("key"):
                self._key = None
                raise AuthenticationError(f"{self.label} key not found in the Keychain (service {self.services[0] if self.services else '-'})", "no_key", engine=self.name)
        return self._key

    def _next_key(self):
        """The key of the next Keychain entry that is another one than those tried: a key renewed in one tool and old in the other still works"""
        for entry in self._entries:
            try:
                k = keys.read(entry)
            except AuthenticationError:
                if self.p.get("key"):
                    raise
                return ""                                    # a server that may do without a key
            if k and k not in self._tried:
                return k
        return ""

    def _root(self):
        return self.url

    def _headers(self):
        return {"Authorization": f"Bearer {self.key()}"} if self.key() else {}

    def _post(self, req, path, body):
        """One POST; a refused key is replaced by the other entry's (once each)"""
        while True:
            try:
                return self._call(req, self._root() + path, body, self._headers())
            except http.HTTPFailure as e:
                if e.status in (401, 403) and self._key and not self.config.get("key"):
                    self._tried.append(self._key)
                    other = self._next_key()
                    if other:
                        self._key = other
                        continue
                raise

    def _error(self, e):
        return self._clean(http.error_of(e.status, e.headers, e.text, self.label, self.model))

    def models(self, req=None):
        """The model names the server offers: GET {base}/models. Gemini names them "models/gemini-…"; the prefix is dropped."""
        if not self.url:
            raise NotInstalledError(f"No address for {self.label}", "no_url", engine=self.name)
        self._stays_here()
        try:
            d = self._call(req or Request(""), self.url + "/models", None, self._headers(), timeout=30)
        except http.HTTPFailure as e:
            raise self._error(e)
        rows = d.get("data", []) if isinstance(d, dict) else []
        return sorted({re.sub(r"^models/", "", m["id"]) for m in rows if isinstance(m, dict) and m.get("id")})

    def _send(self, req):
        if not self.url:
            raise NotInstalledError(f"No address for {self.label}", "no_url")
        if not self.model:
            raise NotFoundError(f"No model chosen for {self.label}", "no_model")
        if self.auto and self.model == "auto":
            self.auto_models(req)
        while True:
            self._stays_here()                               # with the model it uses now: Auto may have chosen another one
            try:
                return self._one(req)
            except http.HTTPFailure as e:
                err = self._error(e)
            except EngineError as e:
                err = e
            # Auto: a model that is gone, busy or too slow hands the question to the next one that answered
            if self.auto and err.code in ("no_model", "unavailable", "timeout") and self.next_model():
                continue
            raise err

    def _one(self, req):
        raise NotImplementedError

    def _refused(self):
        """The fields this model does not take, from this run and from the runs of a day: they are not sent again. Each would cost a request of the quota"""
        k = "|".join(("refused", self.p["id"], self.url, self.model))
        if k not in self.run.refused:
            self.run.refused[k] = set(learnt.get(self.run.auto_cache, k).get("fields", []))
        return k, self.run.refused[k]

    def _adapted(self, req, path, body, optional):
        """Sends the body; a field the server names in a 400 is left out and the question asked again. optional: [(field, words of the message)]. A field the
        model never takes is remembered; a fault of this one schema is not: the next one may be fine"""
        place, refused = self._refused()
        for f in refused:
            body.pop(f, None)
        maybe = []                                           # left out, but the message did not say that the model never takes it
        while True:
            try:
                d = self._post(req, path, body)
                break
            except http.HTTPFailure as e:
                gone = [f for f, rx in optional if f in body and e.status == 400 and re.search(rx, e.text, re.I)]
                if not gone:
                    raise
                body.pop(gone[0])
                said = http.provider_message(e.text)
                if NEVER.search(said) and not (gone[0] in FORMS and ONE_SCHEMA.search(said)):
                    self._remember(place, refused, gone[0])
                elif gone[0] not in FORMS:
                    maybe.append(gone[0])
        for f in maybe:                                      # without it the question went through
            self._remember(place, refused, f)
        return d

    def _remember(self, place, refused, field):
        refused.add(field)
        learnt.put(self.run.auto_cache, place, {"fields": sorted(refused)})

    def status(self):
        """Could it be asked now? Without a question to the model: an address, a key, a chosen model; of a server on this Mac also whether it answers and has
        the model. Whether a provider accepts the key is told only by test()"""
        try:
            self._stays_here()
            if not self.url:
                raise NotInstalledError(f"No address for {self.label}", "no_url", engine=self.name)
            self.key()
            if not self.model:
                raise NotFoundError(f"No model chosen for {self.label}", "no_model", engine=self.name)
            if http.is_local(self.url):
                try:
                    names = self.models(Request("", bounds=Bounds(STATUS_SECONDS)))
                except EngineError as e:
                    if e.status and e.status not in (401, 403):      # it answers, only not with a list
                        return super().status()
                    raise
                if self.model != "auto" and not cloud_model(self.model) and not {self.model, self.model + ":latest"} & set(names):
                    raise NotFoundError(f"{self.label} has no model {self.model}; it has: {', '.join(names[:15]) or 'none'}", "no_model", engine=self.name)
        except EngineError as e:
            self._clean(e)
            return {"state": e.code, "detail": str(e)}
        return super().status()


class OpenAICompatible(APIEngine):
    """The OpenAI chat completions API: Groq, OpenAI, OpenRouter, Mistral, Gemini, LM Studio or a custom address"""

    def _one(self, req):
        content = req.prompt
        if req.images:
            content = [{"type": "image_url", "image_url": {"url": "data:%s;base64,%s" % (m, images.b64(b))}} for m, b in map(images.load, req.images)]
            content.append({"type": "text", "text": req.prompt})
        body = {"model": self.model, "messages": ([{"role": "system", "content": req.system}] if req.system else []) + [{"role": "user", "content": content}],
                **{k: v for k, v in {**self.p.get("extra", {}), **self.config.get("extra", {})}.items() if v is not None}}
        if req.max_tokens:
            body["max_tokens"] = req.max_tokens
        how = self.p.get("format", "none")
        if req.schema and how == "schema":
            body["response_format"] = {"type": "json_schema", "json_schema": {"name": "answer", "strict": True, "schema": req.schema}}
        elif req.schema and how == "object":
            body["response_format"] = {"type": "json_object"}
        try:
            d = self._adapted(req, "/chat/completions", body, [("response_format", r"response_format|json_schema|json_object"),
                                                               ("reasoning_effort", r"reasoning_effort|reasoning effort")])
        except http.HTTPFailure as e:
            # The model's JSON did not match the schema (Groq: code json_validate_failed, with the text it generated in failed_generation): that text
            # is the reply (the host may repair what is unambiguous)
            if e.status == 400 and re.search(r"json_validate_failed|does not match the expected schema|failed to (generate|validate) json|failed_generation", e.text, re.I):
                try:
                    text = json.loads(e.text).get("error", {}).get("failed_generation")
                except (ValueError, AttributeError):
                    text = None
                if isinstance(text, str) and text.strip():
                    return Reply(text, model=self.model)
                raise BadReplyError(f"{self.label}: the answer did not match the expected JSON ({http.provider_message(e.text)})", "bad_json")
            raise
        try:
            c = d["choices"][0]
            u, text, end = d.get("usage") or {}, c["message"].get("content") or "", c.get("finish_reason")
            if end == "content_filter" or (c["message"].get("refusal") and not text):
                raise BadReplyError(f"{self.label}: the answer was filtered or declined", "refused")
            return Reply(text, model=self.model, usage=Usage(u.get("prompt_tokens"), u.get("completion_tokens")), truncated=end not in WHOLE)
        except (KeyError, IndexError, TypeError, AttributeError) as e:
            raise EngineError(f"{self.label}: unexpected answer ({type(e).__name__}: {e})", "http")


class Anthropic(APIEngine):
    """Anthropic's Messages API with an API key (Claude Code's subscription is the engine "claude")"""
    can = {**Engine.can, "schema": True}

    def supports(self, what):
        return True if what == "schema" else super().supports(what)

    def _headers(self):
        return {"x-api-key": self.key(), "anthropic-version": "2023-06-01"}

    def _one(self, req):
        content = [{"type": "image", "source": {"type": "base64", "media_type": m, "data": images.b64(b)}} for m, b in map(images.load, req.images)]
        content.append({"type": "text", "text": req.prompt})
        extra = {**self.p.get("extra", {}), **self.config.get("extra", {})}
        out = dict(extra.pop("output_config", {}))
        if req.schema:
            out["format"] = {"type": "json_schema", "schema": req.schema}
        body = {"model": self.model, "max_tokens": req.max_tokens or 4000, "messages": [{"role": "user", "content": content}], **extra}
        if req.system:
            body["system"] = req.system
        if out:
            body["output_config"] = out
        d = self._adapted(req, "/messages", body, [("output_config", r"output_config|effort|json_schema")])     # an older model takes none of it
        stop, u = d.get("stop_reason"), d.get("usage") or {}
        if stop == "refusal":
            raise BadReplyError(f"{self.label}: the model declined to answer", "refused")
        if stop == "schema_enforcement_failed":
            raise BadReplyError(f"{self.label}: the answer did not match the expected JSON", "bad_json")
        text = "".join(b.get("text", "") for b in d.get("content") or [] if b.get("type") == "text")
        return Reply(text, model=self.model, usage=Usage(u.get("input_tokens"), u.get("output_tokens")), truncated=stop not in WHOLE)


class Ollama(APIEngine):
    """Ollama's own API: only there a request can switch thinking off and set the context size (the default on a Mac with less than 24 GB is 4,096
    tokens). config think: a model that can think does so before it answers (default: no). A model with "cloud" in its tag runs on Ollama's servers: it is not local."""
    can = {**Engine.can, "schema": True}
    timeout = 180

    def __init__(self, name, config, run):
        super().__init__(name, config, run)
        self.base = re.sub(r"/v1$", "", self.url)
        self.context = int(config.get("context") or self.p.get("context") or 8192)

    def supports(self, what):
        return True if what == "schema" else super().supports(what)

    @property
    def local(self):
        return super().local and not cloud_model(self.model)

    def destination(self):
        d = super().destination()
        if not d["local"] and cloud_model(self.model):
            d["to"] = "Ollama"
        return d

    def _root(self):
        return self.base

    def auto_fits(self, model):
        """Auto never takes a model that runs on Ollama's servers: who wants one names it"""
        return not cloud_model(model)

    def models(self, req=None):
        self._stays_here()
        try:
            d = self._call(req or Request(""), self.base + "/api/tags", None, {}, timeout=30)
        except http.HTTPFailure as e:
            raise self._error(e)
        return sorted({m["name"] for m in d.get("models", []) if isinstance(m, dict) and m.get("name")})

    def _one(self, req):
        # about 3 characters a token in German and Turkish text. A longer question gets a larger context (in steps: a new size loads the model again)
        need = (len(req.prompt) + len(req.system)) // 3 + 2000
        context = self.context if need <= self.context else -(-need // 8192) * 8192
        user = {"role": "user", "content": req.prompt}
        if req.images:
            user["images"] = [images.b64(b) for _, b in map(images.load, req.images)]
        body = {"model": self.model, "stream": False, "think": bool(self.config.get("think")), "options": {"num_ctx": context, **self.config.get("options", {})},
                "messages": ([{"role": "system", "content": req.system}] if req.system else []) + [user]}
        if req.max_tokens:
            body["options"]["num_predict"] = req.max_tokens
        if req.schema:
            body["format"] = req.schema
        d = self._adapted(req, "/api/chat", body, [("think", r"think"), ("format", r"format|schema|grammar")])
        try:
            return Reply(d["message"].get("content") or "", model=self.model, usage=Usage(d.get("prompt_eval_count"), d.get("eval_count")),
                         truncated=d.get("done_reason") not in WHOLE)
        except (KeyError, TypeError, AttributeError) as e:
            raise EngineError(f"{self.label}: unexpected answer ({type(e).__name__}: {e})", "http")


def cloud_model(name):
    return bool(re.search(r"[:-]cloud$", name or ""))


def make(name, config, run):
    p = PROVIDERS.get(config.get("provider") or name, PROVIDERS["custom"])
    return {"anthropic": Anthropic, "ollama": Ollama}.get(p.get("api"), OpenAICompatible)(name, config, run)
