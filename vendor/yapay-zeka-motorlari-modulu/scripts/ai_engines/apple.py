"""apple.py - Apple's model on this Mac (Apple Intelligence, FoundationModels) through the small program apple-model (apple_model.swift). Free, no key,
nothing leaves the Mac; a small model with a context of 4,096 tokens."""
import json
import os
import subprocess

from .cli import finish
from .engine import Engine, Reply
from .errors import (BadReplyError, ContextWindowExceededError, EngineError, NotInstalledError, NotSupportedError, RateLimitError)

HERE = os.path.dirname(os.path.abspath(__file__))
KINDS = {"missing": NotInstalledError, "unsupported": NotSupportedError, "too_long": ContextWindowExceededError, "refused": BadReplyError, "limit": RateLimitError}


class AppleModel(Engine):
    """config: helper (the program's path), lang (the text's language: an unsupported one is an error before the question)"""
    company = "Apple"

    def __init__(self, name, config, run):
        super().__init__(name, config, run)
        self.label = config.get("label") or "Apple Intelligence"
        self.helper = config.get("helper") or os.environ.get("AI_ENGINES_APPLE_MODEL") or os.path.join(HERE, "..", "apple-model")

    @property
    def local(self):
        return True

    def status(self):
        """Asked from macOS: no model call"""
        if not os.access(self.helper, os.X_OK):
            return {"state": "missing", "detail": "the program apple-model is missing"}
        try:
            r = subprocess.run([self.helper, "status"] + ([self.config["lang"]] if self.config.get("lang") else []), capture_output=True, text=True, timeout=25)
            d = json.loads(r.stdout)
        except (OSError, ValueError, subprocess.TimeoutExpired) as e:
            return {"state": "error", "detail": str(e)[:200]}
        return {"state": "active", "detail": ""} if d.get("state") == "active" else {"state": "missing", "detail": d.get("error", "")}

    def _send(self, req):
        if not os.access(self.helper, os.X_OK):
            raise NotInstalledError(f"{self.label}: the program apple-model is missing ({self.helper})", "missing")
        rc, out, err = finish(self, req, [self.helper, "ask"], json.dumps({"system": req.system, "prompt": req.prompt, "lang": self.config.get("lang") or ""},
                                                                      ensure_ascii=False), None, None)
        try:
            d = json.loads(out)
        except ValueError:
            raise EngineError(f"{self.label}: {(err or out).strip()[-200:] or 'exit %d' % rc}")
        if "error" in d:
            code = d.get("code") or "error"
            raise KINDS.get(code, EngineError)(f"{self.label}: {d['error']}", code)
        return Reply(d.get("text") or "")
