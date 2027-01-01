"""engine.py - what every engine does the same way: one question (ask), waiting for a limit, trying again after a passing error, and remembering
that it cannot work in this run. An engine itself only sends (_send) and says what it can do."""
import json
import random
import re
import time

from . import http
from .bounds import Bounds
from .errors import (BAD_REPLY, PERMANENT, APIConnectionError, APITimeoutError, BadReplyError, Cancelled, EngineError, InternalServerError, NotSupportedError,
                     RateLimitError)
from .keys import hide

RETRIES = 2                       # a passing error (a broken connection, 5xx): as the official SDKs
LIMIT_WAITS = 3                   # a limit: waits in one question
NO_HINT = 10.0                    # seconds when the provider names no time


class Usage:
    def __init__(self, input=0, output=0):
        self.input, self.output = int(input or 0), int(output or 0)


class Reply:
    """text; json (the JSON object in it, ValueError without one); engine, model, seconds; usage.input, usage.output (tokens, 0: not said);
    truncated (cut off at the output limit)"""

    def __init__(self, text, *, model="", usage=None, truncated=False):
        self.text, self.model, self.usage, self.truncated = text, model, usage or Usage(), truncated
        self.engine, self.seconds = "", 0.0

    @property
    def json(self):
        return parse_json(self.text)


def parse_json(text):
    """The JSON object in a model's reply: a ```json fence and words around it are left out. ValueError: none"""
    t = re.sub(r"^```(?:json)?\s*|\s*```$", "", (text or "").strip())
    if not t.startswith("{"):
        a, b = t.find("{"), t.rfind("}")
        if a < 0 or b <= a:
            raise ValueError("no JSON object in the reply")
        t = t[a:b + 1]
    d = json.loads(t)
    if not isinstance(d, dict):
        raise ValueError("the reply is not a JSON object")
    return d


class Request:
    def __init__(self, prompt, system="", schema=None, images=(), max_tokens=None, timeout=None, bounds=None):
        self.prompt, self.system, self.schema, self.images = prompt, system or "", schema, list(images or ())
        self.max_tokens, self.timeout, self.bounds = max_tokens, timeout, bounds or Bounds()


class Engine:
    """name: as in the host's list; label: for people; local: nothing leaves this Mac; model"""
    can = {"system": True, "schema": False, "images": False, "conversation": False}
    timeout = 120
    company = ""

    def __init__(self, name, config, run):
        self.name, self.config, self.run = name, config, run
        self.label = config.get("label") or name
        self.model = config.get("model") or ""
        self.timeout = config.get("timeout") or self.timeout
        self.no_wait = False                                 # Test: a limit is told at once, nothing is tried again

    # what a host asks -------------------------------------------------------------------------------------------------
    def supports(self, what):
        return self.can.get(what, False)

    @property
    def local(self):
        return False

    def destination(self):
        """Where the text goes: {"local", "to", "training": no | yes | depends, "note"}"""
        if self.local:
            return {"local": True, "to": "", "training": "no", "note": ""}
        return {"local": False, "to": self.company or self.label, "training": self.config.get("training", "depends"), "note": self.config.get("note", "")}

    def status(self):
        return {"state": "active", "detail": ""}

    def models(self):
        return []

    def conversation(self, system=""):
        """A conversation that remembers what was said (Claude Code, Codex); for the others every question stands for itself. ask(prompt), close();
        prompt: a text, or a function new -> text: new is true at the start and after a conversation that broke off and starts again without its memory"""
        return Questions(self, system)

    def ask(self, prompt, *, system="", schema=None, images=(), max_tokens=None, timeout=None, deadline=None, allow_truncated=False):
        """One question -> Reply; EngineError when there is no answer. timeout: of one request; deadline: seconds for everything, waits included (or the Bounds of the
        question this one belongs to). Only this engine is asked (Engines.ask goes on to the next one)"""
        req = Request(prompt, system, schema, images, max_tokens, timeout, Bounds.of(deadline, self.run.stop))
        return self._asked(lambda: self._send(req), req, allow_truncated)

    # one question, with waits and retries -----------------------------------------------------------------------------
    def _asked(self, send, req, allow_truncated=False):
        t0, waits, tries = time.monotonic(), 0, 0
        try:
            self._may_ask(req)
        except EngineError as e:
            e.engine = e.engine or self.name
            raise
        while True:
            try:
                r = send()
                if not r.text.strip():
                    raise BadReplyError(f"{self.label}: an empty answer", "empty")
                if r.truncated and not allow_truncated:
                    raise BadReplyError(f"{self.label}: the answer was cut off at its output limit", "truncated")
                break
            except EngineError as e:
                e.engine = e.engine or self.name
                self._clean(e)
                if isinstance(e, RateLimitError) and not self.no_wait:
                    s = NO_HINT if e.retry_after is None else e.retry_after
                    self.run.rest[self.identity] = time.monotonic() + s        # also of the last one: the next question waits for it
                    if waits < LIMIT_WAITS and self._worth_waiting(s, req):
                        waits += 1
                        self._wait(s, req)
                        continue
                elif isinstance(e, (InternalServerError, APIConnectionError)) and not isinstance(e, APITimeoutError) and not self.no_wait and tries < RETRIES:
                    s = e.retry_after if e.retry_after is not None else min(8, 0.5 * 2 ** tries) * (1 + random.random() / 4)
                    if self._worth_waiting(s, req):
                        tries += 1
                        self._pause(s, req)
                        continue
                if e.code in PERMANENT:
                    self.run.down[self.identity] = e
                self.run.tell({"event": "error", "engine": self.name, "label": self.label, "model": self.model, "code": e.code, "detail": str(e),
                               "seconds": round(time.monotonic() - t0, 1)})
                raise
        r.engine, r.model, r.seconds = self.name, r.model or self.model, round(time.monotonic() - t0, 1)
        self.run.tell({"event": "answer", "engine": self.name, "label": self.label, "model": r.model, "seconds": r.seconds,
                       "input": r.usage.input, "output": r.usage.output})
        return r

    @property
    def identity(self):
        """What a remembered error belongs to: this engine at this place with this model"""
        return "|".join((self.name, self.config.get("url") or self.config.get("host") or "", self.config.get("model") or ""))

    def _secrets(self):
        """What must not stand in an error, an event or a log"""
        return ()

    def _clean(self, e):
        """The error without a key: a provider may quote it. Every error of this engine goes through here"""
        for k in self._secrets():
            e.args = tuple(hide(a, k) if isinstance(a, str) else a for a in e.args)
            e.provider_message = hide(e.provider_message, k)
        return e

    def _stays_here(self):
        """Raises when only this Mac is allowed and the engine, with the model it uses now, is elsewhere"""
        if self.run.local_only and not self.local:
            raise NotSupportedError(f"{self.label} is not on this Mac; only engines on this Mac are allowed", "not_local", engine=self.name)

    def _worth_waiting(self, seconds, req):
        return seconds <= self.run.max_wait and seconds < req.bounds.left()

    def _may_ask(self, req):
        try:
            req.bounds.check()
        except APITimeoutError:
            raise APITimeoutError(f"{self.label} was not asked: the time is over", engine=self.name)
        self._stays_here()
        if req.images and self.supports("images") is False:
            raise NotSupportedError(f"{self.label} can't read images", engine=self.name)
        down = self.run.down.get(self.identity)
        if down and not self.no_wait:
            raise type(down)(str(down), down.code, engine=self.name, status=down.status, provider_message=down.provider_message)
        left = self.run.rest.get(self.identity, 0) - time.monotonic()
        if left > 0 and not self.no_wait:                    # its quota is used up until the time it named: waited for, or the next engine
            if not self._worth_waiting(left, req):
                raise RateLimitError(f"{self.label} limit reached", engine=self.name, retry_after=left)
            self._wait(left, req)

    def _pause(self, seconds, req):
        end = time.monotonic() + seconds
        while (left := end - time.monotonic()) > 0:
            req.bounds.check()
            to = self.run.leave() if self.run.leave else None
            if to:
                e = Cancelled(f"waiting for the limit stopped; {to} takes over", "skip", engine=self.name)
                e.target = to
                raise e
            time.sleep(min(0.2, left))

    def _wait(self, seconds, req):
        """Waits for a limit: the host is told (event "waiting"); its leave() may name the engine that goes on instead"""
        self.run.tell({"event": "waiting", "engine": self.label, "name": self.name, "seconds": seconds, "reason": "limit"})
        self._pause(seconds, req)

    def _request(self, req, timeout=None):
        """The bounds of one request: the engine's own time limit, and no longer than the question has left"""
        return req.bounds.within(timeout or req.timeout or self.timeout)

    def _call(self, req, url, body=None, headers=None, timeout=None):
        """http.call with this engine's name in its errors; HTTPFailure comes through"""
        try:
            return http.call(url, body, headers, bounds=self._request(req, timeout), app=self.run.app)
        except Cancelled:
            raise
        except EngineError as e:
            raise type(e)(f"{self.label}: {e}", e.code, engine=self.name)

    def _send(self, req):
        raise NotImplementedError

    def close(self):
        pass


class Questions:
    """conversation() of an engine without a memory: the system text goes with every question"""

    def __init__(self, engine, system):
        self.engine, self.system = engine, system

    def ask(self, prompt, **kw):
        return self.engine.ask(prompt(True) if callable(prompt) else prompt, system=self.system, **kw)

    def close(self):
        pass


def good(reply_ask, check, again=1):
    """reply_ask() -> a reply that check() accepts (ValueError, KeyError, TypeError: a bad answer); asked `again` times more, then BadReplyError"""
    for n in range(again + 1):
        try:
            r = reply_ask()
            if check:
                check(r)
            return r
        except (ValueError, KeyError, TypeError) as e:
            bad = BadReplyError(f"the answer is not as asked for ({e})")
        except BadReplyError as e:
            if e.code not in BAD_REPLY:
                raise
            bad = e
    raise bad
