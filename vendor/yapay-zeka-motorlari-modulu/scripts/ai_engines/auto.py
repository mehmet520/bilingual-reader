"""auto.py - Auto: the model is chosen by trying. Model names change with every version and a listed model may be closed to new users, busy or slow;
so the newest models that fit the rules are asked one short question at once, the first that answers is taken, and the answer is remembered for a day."""
import json
import os
import re
import threading
import time

from .errors import APITimeoutError, EngineError, NotFoundError
from .files import write_whole

DAY = 86400
PROBE = "Translate into Turkish. Answer with the translation only: Guten Morgen."
DEFAULT_CACHE = os.path.join(os.path.expanduser("~"), "Library", "Caches", "ai-engines", "models.json")


class Auto:
    def auto_start(self):
        self.auto = self.model == "auto"
        self.rules = self.config.get("prefer") or self.p.get("candidates", [])
        self.chain = []                         # the models that answered, fastest first
        self.probe_seconds = {}
        self.probe_failed = {}                  # model -> why it gave no answer (an EngineError code)
        self.probe_time = None

    def candidates(self, ids):
        """The short list to try: per rule (regexes in order of preference) its 3 newest numbered models; at most 6. Gemini, measured 08.12.2026: of
        3.8/3.7/3.6-flash, flash-latest and 3.5/2.5-flash-lite only 3.6-flash and 3.5-flash-lite answered (21 s, 19 s); the others were busy (503),
        silent for 30 s or retired (404)."""
        def num(i):
            return [int(x) for x in re.findall(r"\d+", i)]
        out = []
        for rx in self.rules:
            out += sorted((i for i in ids if re.search(rx, i) and i not in out), key=num, reverse=True)[:3]
        return out[:6]

    def probe(self, models, limit=30, wait_all=False):
        """One short question to each model at once (at most `limit` s each); returns when the first one answers (wait_all: when all have ended).
        Later answers are added to the chain and the remembered list is written again."""
        lock, first, ended = threading.Lock(), threading.Event(), []

        def one(m):
            e = type(self)(self.name, {**self.config, "provider": self.p["id"], "model": m, "url": self.url, "key": self.key(), "timeout": limit}, self.run.silent())
            e.no_wait = True
            t0, why = time.monotonic(), "empty"
            try:
                ok = bool(re.search(r"\w", e.ask(PROBE, deadline=limit, allow_truncated=True).text))
            except EngineError as x:
                ok, why = False, x.code
            with lock:
                if ok:
                    self.chain.append(m)
                    self.probe_seconds[m] = round(time.monotonic() - t0, 1)
                    self.remember()
                    first.set()
                else:
                    self.probe_failed[m] = why
                ended.append(m)
                if len(ended) == len(models):
                    first.set()
        self.chain, self.probe_time, self.probe_failed = [], time.time(), {}
        threads = [threading.Thread(target=one, args=(m,), daemon=True) for m in models]
        for t in threads:
            t.start()
        if wait_all:
            for t in threads:
                t.join(limit + 1)
            with lock:
                for m in models:
                    if m not in self.chain and m not in self.probe_failed:
                        self.probe_failed[m] = "timeout"
        else:
            first.wait(limit + 1)
        with lock:
            return list(self.chain)

    def auto_models(self, req=None, fresh=False, wait_all=False):
        """The remembered models (a day old at most) or a new try; the first becomes self.model"""
        chain = [] if fresh else self.recall()
        if not chain:
            found = self.candidates(self.models(req))
            if not found:
                raise NotFoundError(f"{self.label}: no model to try in its list", "no_model", engine=self.name)
            chain = self.probe(found, wait_all=wait_all)
            if not chain:
                raise APITimeoutError(f"{self.label}: none of {', '.join(found)} answered in 30 s", engine=self.name)
        self.chain = list(chain)
        self.model = self.chain[0]
        return self.chain

    def next_model(self):
        """Drops the failing model (also from the remembered list) and takes the next one that answered"""
        if self.model in self.chain:
            self.chain.remove(self.model)
            self.remember()
        if not self.chain:
            return False
        self.model = self.chain[0]
        return True

    # remembered for a day --------------------------------------------------------------------------------------------------
    def _file(self):
        return self.run.auto_cache or DEFAULT_CACHE

    def _place(self):
        return self.p["id"] + "|" + self.url + ("|" + " ".join(self.config["prefer"]) if self.config.get("prefer") else "")

    def recall(self):
        try:
            with open(self._file(), encoding="utf-8") as f:
                d = json.load(f).get(self._place(), {})
            return d.get("models", []) if time.time() - d.get("t", 0) < DAY else []
        except (OSError, ValueError, AttributeError):
            return []

    def remember(self):
        f = self._file()
        try:
            os.makedirs(os.path.dirname(f), exist_ok=True)
            try:
                with open(f, encoding="utf-8") as x:
                    d = json.load(x)
            except (OSError, ValueError):
                d = {}
            d = {k: v for k, v in d.items() if time.time() - v.get("t", 0) < DAY}
            d[self._place()] = {"t": self.probe_time or d.get(self._place(), {}).get("t", time.time()), "models": list(self.chain)}
            write_whole(f, json.dumps(d))
        except OSError:
            pass

    def probe_rows(self):
        """For a Test button: the models that answered (fastest first, seconds), then the others with the reason"""
        ok = sorted(self.chain, key=lambda m: self.probe_seconds.get(m, 0))
        return ([{"model": m, "seconds": self.probe_seconds.get(m, 0)} for m in ok]
                + [{"model": m, "error": c} for m, c in self.probe_failed.items() if m not in ok])
