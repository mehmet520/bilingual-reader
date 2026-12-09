"""slow_engine_test.py - a translation part that takes longer than SLOW (90 s in the app; OKUMA_SLOW_S here) hands the
remaining parts to the next engine in the user's fallback order; the report names both. Usage: python3 slow_engine_test.py <project>"""
import os, sys, time
os.environ["OKUMA_SLOW_S"] = "0.2"
sys.path.insert(0, sys.argv[1])
import translate_doc as T


class Eng:
    batch = 1

    def __init__(self, name, delay):
        self.name, self.delay, self.calls = name, delay, 0

    def translate(self, src, tgt, items, before=(), after=()):
        self.calls += 1; time.sleep(self.delay)
        return {it["id"]: "[%s] %s" % (self.name, it["t"]) for it in items}


class NoCache:
    def get(self, k): return None
    def put(self, *a): pass


slow, fast = Eng("slow", 0.3), Eng("fast", 0)
items = [{"id": "u1s%d" % i, "t": "Das ist der Satz Nummer %d." % i} for i in range(1, 6)]
warn = []
done, by, missing = T.translate_items(items, "de", "tr", [slow, fast], NoCache(), lambda e: warn.append(e) if e.get("code") == "engine_slow" else None, "tr")
ok = slow.calls == 1 and fast.calls == 4 and not missing and list(by.values()).count("fast") == 4 and warn
print("slow part: 1 by the slow engine, 4 by the next one" if ok else "FAIL %s %s %s %s" % (slow.calls, fast.calls, by, warn))
sys.exit(0 if ok else 1)
