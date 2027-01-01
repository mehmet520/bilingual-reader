"""first_use_worker.py - make_reader.py whose engines do what FIRST_USE says ("groq=no_key apple=no_pack", "groq=limit@1 apple=ok"), for what the user reads
when an engine can't translate (first_use_test.py, worker_test.swift, render_main.swift). No engine is asked, no key is read. <code>@<n>: after n sentences.
Usage: FIRST_USE=… first_use_worker.py <the arguments of make_reader.py>"""
import os
import sys

sys.path.insert(0, os.environ.get("FIRST_USE_REPO") or os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.update(AI_ENGINES_TEST="1", OKUMA_CACHE="off", OKUMA_NO_LOG="1", OKUMA_SESSIZ="1")
import make_reader
import translate_engines as E

WORDS = {"no_key": "Groq key not found in the Keychain (service bilingual-reader-groq)", "no_pack": "Apple Translation: not installed: de>tr",
         "limit": "Groq: limit reached (HTTP 429): Rate limit reached for requests per day"}
PLAN = dict(x.split("=") for x in os.environ["FIRST_USE"].split())


class Engine:
    batch, model = 1, ""

    def __init__(self, name):
        self.name = name.removeprefix("api:")
        self.label = {"groq": "Groq", "apple": "Apple"}.get(self.name, self.name)
        self.code, _, n = PLAN[self.name].partition("@")
        self.left = int(n or 0)

    def translate(self, src, tgt, items, before=(), after=()):
        if self.code != "ok" and self.left < 1:
            raise E.EngineError(WORDS.get(self.code, self.code), self.code)
        self.left -= 1
        return {i["id"]: "[%s] %s" % (tgt, i["t"]) for i in items}

    def close(self):
        pass


def ask(name, *_):
    code = PLAN[name.removeprefix("api:")]
    raise E.EngineError(code, "unsupported" if name == "apple" else code)


E.make, E.ask = lambda name, **kw: Engine(name), ask
if __name__ == "__main__":
    sys.exit(make_reader.main(sys.argv[1:]))
