"""level_test.py - language levels with the mock engine: --level B1 (translation at the level: the source unchanged, the
translation asked at B1, the cache keeps levels apart), --level-mode simplify (the source rewritten at the level, then
translated; a sentence the engine splits stays one sentence unit; a malformed answer keeps the source), conv, a level with
only Apple (no level, a warning), and a rebuild keeps the page's level without simplifying again.
Usage: python3 level_test.py <repo>"""
import json, os, re, shutil, subprocess, sys, tempfile
K = sys.argv[1]
n = 0


def html_in(d):
    return next((os.path.join(r, f) for r, _, fs in os.walk(d) for f in fs if f.endswith(".html")), None)


def ok(cond, what):
    global n
    if not cond:
        print("FAIL: " + what); sys.exit(1)
    n += 1


def paras(page):
    return {p["key"]: p["texts"] for p in json.loads(subprocess.run(
        [sys.executable, os.path.join(K, "retranslate.py"), "--paragraphs", page, "a0-0:0,a0-0:1"], capture_output=True, text=True).stdout)["paragraphs"]}


def info(page):
    return json.loads(re.search(r'id="buildinfo">(.*?)</script>', open(page, encoding="utf-8").read(), re.S).group(1))


T = tempfile.mkdtemp(prefix="level-test-")
try:
    base = dict(os.environ, OKUMA_CACHE=os.path.join(T, "cache.sqlite"), OKUMA_SESSIZ="1", OKUMA_UI_LANG="en")
    run = lambda *a, env=None: subprocess.run([sys.executable, os.path.join(K, "make_reader.py")] + list(a), env=env or base,
                                              capture_output=True, text=True, timeout=300)
    src = os.path.join(T, "a.txt")
    open(src, "w").write("Der erste Satz ist lang. Der zweite folgt.\n\nEin anderer Absatz.\n")
    MOCK = ["--langs", "tr", "--engine", "mock", "--fallback", "apple"]
    run(src, "--hedef", os.path.join(T, "plain"), *MOCK)
    r = run(src, "--hedef", os.path.join(T, "b1"), "--level", "B1", *MOCK)
    p = html_in(os.path.join(T, "b1"))
    got = paras(p)
    ok(got["a0-0:0"]["de"] == "Der erste Satz ist lang. Der zweite folgt.", "translate mode: the source unchanged: %r" % got)
    ok(got["a0-0:0"]["tr"].startswith("[tr:B1] Der erste"), "translation asked at B1 (not the cached plain one): %r" % got["a0-0:0"]["tr"])
    ok(info(p).get("level") == {"level": "B1", "mode": "translate"} and "apple" not in info(p).get("engines", []),
       "buildinfo level, Apple out of the chain: %r" % info(p))
    r = run(src, "--hedef", os.path.join(T, "s"), "--level", "A2", "--level-mode", "simplify", *MOCK, env=dict(base, OKUMA_MOCK_SPLIT="1"))
    p = html_in(os.path.join(T, "s"))
    got = paras(p)
    ok(got["a0-0:0"]["de"].startswith("(A2) Der erste Satz ist lang; it is short") and got["a0-0:0"]["de"].count(". ") == 1,
       "simplified source; the split sentence stays one unit: %r" % got["a0-0:0"]["de"])
    ok(got["a0-0:0"]["tr"].startswith("[tr] (A2) Der erste"), "then translated faithfully (no level in the translation): %r" % got["a0-0:0"]["tr"])
    ok(info(p).get("level") == {"level": "A2", "mode": "simplify"}, "buildinfo: simplified: %r" % info(p).get("level"))
    # a rebuild keeps the level and does not simplify again
    run(p, "--hedef", os.path.join(T, "s2"), *MOCK)
    p2 = html_in(os.path.join(T, "s2"))
    ok(info(p2).get("level") == {"level": "A2", "mode": "simplify"} and "(A2) (A2)" not in paras(p2)["a0-0:0"]["de"], "rebuild keeps it, once")
    r = run(src, "--hedef", os.path.join(T, "bad"), "--level", "B2", "--level-mode", "simplify", "--events", *MOCK, env=dict(base, OKUMA_MOCK_SPLIT="badjson"))
    pb = html_in(os.path.join(T, "bad"))
    ok(pb and paras(pb)["a0-0:0"]["de"] == "Der erste Satz ist lang. Der zweite folgt." and "simplify_failed" in r.stdout,
       "malformed answer: the source stays, a warning: %r" % r.stdout[-200:])
    run(src, "--hedef", os.path.join(T, "c"), "--level", "conv", *MOCK)
    ok(paras(html_in(os.path.join(T, "c")))["a0-0:1"]["tr"].startswith("[tr:conv]"), "conversational")
    r = run(src, "--hedef", os.path.join(T, "ap"), "--level", "B1", "--langs", "tr", "--engine", "apple", "--fallback", "none", "--events")
    ok("level_needs_ai" in r.stdout, "only Apple: no level, a warning: %r" % r.stdout[-200:])
finally:
    shutil.rmtree(T, ignore_errors=True)
print("%d checks" % n)
