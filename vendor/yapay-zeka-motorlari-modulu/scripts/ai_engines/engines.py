"""engines.py - the engines of one run in the host's order. The run remembers which engine cannot work (no key, not signed in, no program, a used up
quota), so that nobody asks it again and again."""
import os
import re
import threading
import time

from . import api
from .apple import AppleModel
from .bounds import Bounds
from .claude import Claude
from .codex import Codex
from .engine import Request, good
from .errors import Cancelled, EngineError, NotInstalledError
from .mock import Mock
from .programs import Command

KINDS = {"claude": Claude, "codex": Codex, "apple-model": AppleModel, "mock": Mock}


class Run:
    """What the engines of a run share"""

    def __init__(self, app, key_services, env_keys, on_event, stop, leave, log, max_wait, local_only, find_cli, auto_cache):
        self.app, self.key_services, self.env_keys = app, key_services, env_keys
        self.on_event, self.stop, self.leave, self.log = on_event, stop, leave, log
        self.max_wait, self.local_only, self.find_cli, self.auto_cache = max_wait, local_only, find_cli, auto_cache
        self.down = {}                                       # identity -> the error that ended its use in this run
        self.refused = {}                                    # a provider's model -> the fields of a request it does not take
        self.rest = {}                                       # identity -> time.monotonic() from which its quota is there again

    def silent(self):
        """The same run for Auto's tries: no events, nothing remembered"""
        r = Run(self.app, (), False, None, self.stop, None, None, self.max_wait, self.local_only, self.find_cli, self.auto_cache)
        r.refused = self.refused                             # the one thing a try may teach: it saves a request
        return r

    def tell(self, event):
        if self.log and event["event"] in ("answer", "error"):
            self._write(event)
        if self.on_event:
            self.on_event(event)

    def _write(self, e):
        """One line per question, never its text: time, app, engine, model, seconds, tokens in and out, the error code"""
        line = "\t".join(str(x) for x in (time.strftime("%Y-%m-%d %H:%M:%S"), self.app, e["engine"], e["model"], e["seconds"], e.get("input", ""), e.get("output", ""),
                                          e.get("code", "ok")))
        try:
            os.makedirs(os.path.dirname(os.path.abspath(self.log)), exist_ok=True)
            with open(self.log, "a", encoding="utf-8") as f:
                f.write(line + "\n")
        except OSError:
            pass


class Engines:
    """config: {"engines": [names in order], "providers": {name: {"url", "model", "timeout", "host", "context", "prefer" …}}, "local_only": False}
    app: the host's name in requests; key_services: Keychain entries of a key in order, "{id}" and "{Name}" stand for the provider;
    env_keys: also read GROQ_API_KEY and the like; on_event(dict): "waiting", "answer", "error", "fallback"; stop() -> true ends everything at once;
    leave() -> an engine's name ends the wait for a limit, that engine goes on; max_wait: seconds a limit is waited for at most, longer: the next engine;
    log: a file that gets one line per question without its text"""

    def __init__(self, config=None, *, app="ai-engines", key_services=("ai-engines-{id}",), env_keys=False, on_event=None, stop=None, leave=None, log=None,
                 max_wait=60, find_cli=None, auto_cache=None):
        self.config = config or {}
        self.order = list(self.config.get("engines") or [])
        self.run = Run(app, tuple(key_services), env_keys, on_event, stop, leave, log, max_wait, bool(self.config.get("local_only")), find_cli, auto_cache)
        self.left = {}                                       # engines the host or the user left: name -> why
        self._made, self._lock = {}, threading.Lock()

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()

    def close(self):
        for e in self._made.values():
            e.close()
        self._made = {}

    def make(self, name, **config):
        """A new engine with its own settings; what the run remembers is shared"""
        name = re.sub(r"^api:", "", name)                    # "api:groq": how Bilingual Reader writes a provider
        c = {**self.config.get("providers", {}).get(name, {}), **{k: v for k, v in config.items() if v is not None}}
        if name in KINDS:
            return KINDS[name](name, c, self.run)
        if name.startswith("command:"):
            return Command(name, c, self.run)
        if name in api.PROVIDERS or c.get("provider") or c.get("url"):
            return api.make(name, c, self.run)
        raise NotInstalledError(f"no engine named {name}", "missing", engine=name)

    def engine(self, name):
        """The engine of this name, the same one each time"""
        with self._lock:
            if name not in self._made:
                self._made[name] = self.make(name)
            return self._made[name]

    def skip(self, name, reason="left"):
        self.left[name] = reason

    @property
    def names(self):
        """The engines that may still be asked, in order"""
        return [n for n in self.order if n not in self.left]

    def ask(self, prompt, *, engines=None, check=None, again=1, deadline=None, **kw):
        """The first engine in order that answers -> Reply. check(reply): ValueError, KeyError or TypeError for a bad answer, then the same engine is asked
        once more, then the next one. deadline: seconds for everything together, all engines and tries. EngineError of the last engine when none answers; its
        `errors` holds every engine's (name, error)"""
        bounds = Bounds.of(deadline, self.run.stop)
        names, errors, n = [x for x in (engines or self.order) if x not in self.left], [], 0
        while n < len(names):
            name = names[n]
            n += 1
            try:
                e = self.engine(name)
                return good(lambda: e.ask(prompt, deadline=bounds, **kw), check, again)
            except Cancelled as x:
                if x.code != "skip":
                    raise
                self.skip(name, "left while it waited for its limit")
                errors.append((name, x))
                if x.target in names[n:]:
                    n = names.index(x.target)
            except EngineError as x:
                errors.append((name, x))
            if bounds.over():                                # no time is left for another one
                break
            if n < len(names):
                self.run.tell({"event": "fallback", "engine": name, "next": names[n], "code": errors[-1][1].code, "detail": str(errors[-1][1]), "model": "", "seconds": 0})
        if not errors:
            raise NotInstalledError("no engine to ask", "missing")
        last = errors[-1][1]
        last.errors = errors
        raise last

    def asker(self, **kw):
        """ask(name, prompt) -> text: the signature the word modules (word_meanings, word_cards) take"""
        return lambda name, prompt: self.engine(name).ask(prompt, **kw).text

    def destinations(self):
        return {n: self.engine(n).destination() for n in self.names}

    def test(self, name, limit=30, **config):
        """One tiny question, at most `limit` seconds in all; a limit is told, not waited out. -> {"state": ok | an error code, "detail": the provider's
        words, "model", "models", "rows"}"""
        out, bounds = {}, Bounds(limit - min(2, limit / 2), self.run.stop)

        def run():
            e = None
            try:
                e = self.make(name, **config)
                e.no_wait = True
                if getattr(e, "auto", False):                # Auto: a new try; which model answered and how fast
                    chain = e.auto_models(Request("", bounds=Bounds(limit, self.run.stop)), fresh=True, wait_all=True)
                    out.update({"state": "ok", "model": chain[0], "models": chain, "rows": e.probe_rows(),
                                "detail": ", ".join(f"{m} {e.probe_seconds.get(m, 0)} s" for m in chain)})
                    return
                r = e.ask("Reply with the single word OK.", deadline=bounds, allow_truncated=True)
                out.update({"state": "ok", "detail": r.text.strip()[:60], "model": r.model})
            except EngineError as x:
                found = {"state": x.code, "detail": str(x)}
                if getattr(e, "probe_errors", None):
                    found["rows"] = e.probe_rows()
                if x.code == "no_model" and bounds.left() > 1:      # say which ones exist
                    try:
                        ms = e.models(Request("", bounds=bounds))
                    except EngineError:
                        ms = []
                    if ms:
                        found.update({"detail": str(x) + "; available: " + ", ".join(ms[:15]), "models": ms})
                out.update(found)
        t = threading.Thread(target=run, daemon=True)
        t.start()
        t.join(limit)
        return dict(out) if out else {"state": "timeout", "detail": f"no answer in {limit} s"}

    def list_models(self, name, **config):
        """{"state": "ok", "models": [...]} or {"state": code, "detail"}"""
        try:
            return {"state": "ok", "models": self.make(name, **{"timeout": 30, **config}).models()}
        except EngineError as e:
            return {"state": e.code, "detail": str(e)}
