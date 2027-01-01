"""mock.py - the test engine: no request is sent. What the engine does wrong is asked for by words; what it answers comes from the host's function.

  AI_ENGINES_MOCK (or the engine's config "fault"), several with commas; "@2": only at the 2nd question, "@1-3": at the first three
    limit:40    a limit; the provider asks to wait 40 s           login, no_key, wrong_key, missing, not_running, no_model, network, unavailable,
    slow:3      answers after 3 s                                  http, timeout, too_long, refused, empty, error: that error
    badjson     an answer that is no JSON                          truncated   the answer cut in half, marked as cut off
  config "replies": a function prompt -> text, or a list of texts and EngineErrors answered in turn; none: "OK" """
import os
import re
import time

from . import errors as E
from .engine import Engine, Reply, Usage

KINDS = {"login": E.AuthenticationError, "no_key": E.AuthenticationError, "wrong_key": E.AuthenticationError, "missing": E.NotInstalledError,
         "not_running": E.NotInstalledError, "no_model": E.NotFoundError, "network": E.APIConnectionError, "unavailable": E.InternalServerError,
         "http": E.InternalServerError, "timeout": E.APITimeoutError, "too_long": E.ContextWindowExceededError, "refused": E.BadReplyError, "empty": E.BadReplyError,
         "error": E.EngineError}


class Mock(Engine):
    can = {"system": True, "schema": True, "images": True, "conversation": False}

    def __init__(self, name, config, run):
        super().__init__(name, {"label": "Mock", "model": "mock", **config}, run)
        self.replies = config.get("replies")
        self.calls = []                                      # every question: {"prompt", "system", "schema", "images"}

    @property
    def local(self):
        return True

    def faults(self, n):
        for x in (self.config.get("fault") or os.environ.get("AI_ENGINES_MOCK") or "").split(","):
            m = re.fullmatch(r"([a-z_]+)(?::([\d.]+))?(?:@(\d+)(?:-(\d+))?)?", x.strip())
            if m and (not m[3] or int(m[3]) <= n <= int(m[4] or m[3])):
                yield m[1], float(m[2] or 0)
            elif x.strip() and not m:
                raise ValueError("AI_ENGINES_MOCK: " + x)

    def _send(self, req):
        self.calls.append({"prompt": req.prompt, "system": req.system, "schema": req.schema, "images": req.images})
        cut = False
        for kind, value in self.faults(len(self.calls)):
            if kind == "slow":
                left = self._left(req)
                end = time.monotonic() + min(value, left)
                while time.monotonic() < end:
                    if self.run.stop and self.run.stop():
                        raise E.Cancelled("stopped")
                    time.sleep(min(0.05, max(0, end - time.monotonic())))
                if value > left:
                    raise E.APITimeoutError("Mock did not answer in time")
            elif kind == "limit":
                raise E.RateLimitError("Mock limit reached", retry_after=value)
            elif kind == "badjson":
                return Reply("this is not json", model=self.model)
            elif kind == "truncated":
                cut = True
            else:
                raise KINDS[kind](f"Mock: {kind}", kind)
        if isinstance(self.replies, (list, tuple)):
            r = self.replies[(len(self.calls) - 1) % len(self.replies)] if self.replies else "OK"
        else:
            r = self.replies(req.prompt) if self.replies else "OK"
        if isinstance(r, Exception):
            raise r
        return Reply(r[:len(r) // 2] if cut else r, model=self.model, usage=Usage(len(req.prompt) // 4, len(r) // 4), truncated=cut)
