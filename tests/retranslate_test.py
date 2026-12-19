"""retranslate_test.py - flagged paragraphs translated again (retranslate.py, make_reader --retranslate) with the mock
engine: only the flagged paragraph changes, another wrong paragraph stays as it was, the flags of a copy do not reach the
rebuilt page, and --paragraphs lists the flagged paragraphs in every language. Usage: python3 retranslate_test.py <repo>"""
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


T = tempfile.mkdtemp(prefix="retranslate-test-")
try:
    env = dict(os.environ, OKUMA_CACHE="off", OKUMA_SESSIZ="1")
    run = lambda *a: subprocess.run([sys.executable, os.path.join(K, "make_reader.py")] + list(a), env=env, capture_output=True, text=True, timeout=300)
    open(os.path.join(T, "a.txt"), "w").write("Erster Satz hier. Zweiter Satz.\n\nDer zweite Absatz ist da.\n\nDritter Absatz bleibt.\n")
    run(os.path.join(T, "a.txt"), "--hedef", os.path.join(T, "o"), "--langs", "tr", "--engine", "mock", "--fallback", "none")
    page = html_in(os.path.join(T, "o"))
    ok(page is not None, "first page made")
    s = open(page, encoding="utf-8").read()
    tr = re.search(r'<div class="v" data-v="tr"[^>]*>.*?</div>', s, re.S).group(0)
    bad = re.sub(r'(<p data-p="([12])"[^>]*>)(.*?)(</p>)', lambda m: m.group(1) + "FALSCH " + m.group(2) + m.group(4), tr, flags=re.S)
    s = s.replace(tr, bad)
    s = re.sub(r'(id="buildinfo">)(\{.*?)(\}</script>)', lambda m: m.group(1) + m.group(2) + ', "flags": ["a0-0:1"]' + m.group(3), s, flags=re.S)
    open(page, "w", encoding="utf-8").write(s)
    info = json.loads(subprocess.run([sys.executable, os.path.join(K, "retranslate.py"), "--paragraphs", page, "a0-0:1,a9-9:9"],
                                     capture_output=True, text=True).stdout)
    ok(info["source"] == "de" and len(info["paragraphs"]) == 1 and info["paragraphs"][0]["texts"]["tr"] == "FALSCH 1",
       "--paragraphs lists the flagged paragraph only: %r" % info)
    r = run(page, "--hedef", os.path.join(T, "r"), "--langs", "tr", "--engine", "mock", "--fallback", "none", "--retranslate", "a0-0:1")
    new = html_in(os.path.join(T, "r"))
    ok(new and os.path.isfile(new), "rebuilt page: %s" % r.stderr[-300:])
    t = open(new, encoding="utf-8").read()
    after = json.loads(subprocess.run([sys.executable, os.path.join(K, "retranslate.py"), "--paragraphs", new, "a0-0:0,a0-0:1,a0-0:2"],
                                      capture_output=True, text=True).stdout)["paragraphs"]
    got = {p["key"]: p["texts"]["tr"] for p in after}
    ok(got.get("a0-0:1") == "[tr] Der zweite Absatz ist da.", "the flagged paragraph is translated again: %r" % got)
    ok(got.get("a0-0:2") == "FALSCH 2", "an unflagged paragraph stays as it was: %r" % got)
    ok(got.get("a0-0:0", "").startswith("[tr] Erster"), "the first paragraph stays")
    bi = json.loads(re.search(r'id="buildinfo">(.*?)</script>', t, re.S).group(1))
    ok("flags" not in bi, "the rebuilt page carries no flags: %r" % bi)
    r = run(page, "--hedef", os.path.join(T, "x"), "--langs", "tr", "--engine", "mock", "--fallback", "none", "--retranslate", "a0-5:0", "--events")
    ok(not os.path.isdir(os.path.join(T, "x")) or not os.listdir(os.path.join(T, "x")), "a missing flagged paragraph is an error, no file")
    ok("error" in r.stdout, "with an error event: %r" % (r.stdout[-300:] + r.stderr[-300:]))
finally:
    shutil.rmtree(T, ignore_errors=True)
print("%d checks" % n)
