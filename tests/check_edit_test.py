"""check_edit_test.py - the second engine's check (translation_check.py, make_reader --check-with) and the page's sentence
edits (page_edits.py, make_reader --edits), with the mock engine. Check: a translation the checker reports (WRONG) is
translated again by engine 1 with the note, the others stay, buildinfo "check" holds engines, counts and the earlier
translation; a malformed or foreign-id reply changes nothing; only flagged paragraphs (--check-keys). Edits: an edited
sentence is translated, unchanged ones keep their translation, a merge joins, a split translates both parts, a deleted
paragraph goes in every language. Usage: python3 check_edit_test.py <repo>"""
import json, os, re, shutil, subprocess, sys, tempfile
K = sys.argv[1]
n = 0
sys.path.insert(0, K)


def html_in(d):
    return next((os.path.join(r, f) for r, _, fs in os.walk(d) for f in fs if f.endswith(".html")), None)


def ok(cond, what):
    global n
    if not cond:
        print("FAIL: " + what); sys.exit(1)
    n += 1


def paras(page, keys):
    return {p["key"]: p["texts"] for p in json.loads(subprocess.run(
        [sys.executable, os.path.join(K, "retranslate.py"), "--paragraphs", page, keys], capture_output=True, text=True).stdout)["paragraphs"]}


def info(page):
    return json.loads(re.search(r'id="buildinfo">(.*?)</script>', open(page, encoding="utf-8").read(), re.S).group(1))


T = tempfile.mkdtemp(prefix="check-edit-test-")
try:
    base = dict(os.environ, OKUMA_CACHE="off", OKUMA_SESSIZ="1", OKUMA_UI_LANG="en")
    run = lambda *a, env=None: subprocess.run([sys.executable, os.path.join(K, "make_reader.py")] + list(a), env=env or base,
                                              capture_output=True, text=True, timeout=300)
    MOCK = ["--langs", "tr", "--engine", "mock", "--fallback", "none"]
    src = os.path.join(T, "a.txt")
    open(src, "w").write("Erster Satz ist gut. Zweiter Satz ist WRONG hier.\n\nDer zweite Absatz ist da.\n\nDer dritte Absatz ist WRONG.\n")
    # --- check while making
    r = run(src, "--hedef", os.path.join(T, "c"), "--check-with", "mock", *MOCK)
    page = html_in(os.path.join(T, "c"))
    ok(page is not None, "page made with --check-with: %s" % r.stdout[-300:])
    got = paras(page, "a0-0:0,a0-0:1,a0-0:2")
    # the mock's "[tr] " prefix keeps the splitter from seeing two sentences: the paragraph is the unit here
    ok(got["a0-0:0"]["tr"].startswith("[tr] Erster Satz ist gut.") and got["a0-0:0"]["tr"].endswith("Zweiter Satz ist right hier."),
       "reported translation fixed: %r" % got["a0-0:0"])
    ok(got["a0-0:1"]["tr"] == "[tr] Der zweite Absatz ist da.", "an ok paragraph stays: %r" % got["a0-0:1"])
    ok(got["a0-0:2"]["tr"] == "[tr] Der dritte Absatz ist right.", "paragraph fixed: %r" % got["a0-0:2"])
    ck = info(page).get("check") or {}
    ok(ck.get("checker") == "mock" and ck.get("translator") == "mock" and ck.get("corrected") == 2 and ck.get("checked") >= 3,
       "buildinfo check counts: %r" % {k: v for k, v in ck.items() if k != "items"})
    hist = info(page).get("history") or []
    ok([h["a"] for h in hist] == ["translate", "check"] and hist[0]["engine"] == "mock" and hist[1]["corrected"] == 2 and hist[1]["main"],
       "history: the translation, then the check: %r" % hist)
    it = {x["k"]: x for x in ck.get("items", [])}
    ok("WRONG" in it.get("a0-0:0", it.get("a0-0:0.1", {})).get("before", "") and "a0-0:2" in it, "items keep the earlier translation: %r" % it)
    ok("WRONG" not in re.sub(r'<script type="application/json" id="buildinfo">.*?</script>', "",
                             re.search(r'<div class="v" data-v="tr".*?</article>', open(page, encoding="utf-8").read(), re.S).group(0), flags=re.S),
       "no WRONG left in the Turkish text")
    # --- malformed and unknown-id replies change nothing
    for fault in ("badjson", "unknown"):
        r = run(src, "--hedef", os.path.join(T, fault), "--check-with", "mock", "--events", *MOCK, env=dict(base, OKUMA_MOCK_CHECK=fault))
        p2 = html_in(os.path.join(T, fault))
        ok(p2 and "WRONG" in paras(p2, "a0-0:2")["a0-0:2"]["tr"], "%s: nothing changed" % fault)
        ok("check" not in info(p2) and "check_failed" in r.stdout, "%s: no check info, a warning: %r" % (fault, r.stdout[-200:]))
    # --- later, only flagged: a page made without the check, then checked for one paragraph
    run(src, "--hedef", os.path.join(T, "p"), *MOCK)
    p0 = html_in(os.path.join(T, "p"))
    run(p0, "--hedef", os.path.join(T, "k"), "--check-with", "mock", "--check-keys", "a0-0:2.0", *MOCK)
    pk = html_in(os.path.join(T, "k"))
    got = paras(pk, "a0-0:0,a0-0:2")
    ok("WRONG" in got["a0-0:0"]["tr"] and "right" in got["a0-0:2"]["tr"], "only the flagged paragraph was checked: %r" % got)
    ok(info(pk)["check"]["checked"] == 1, "one unit checked")
    # the check info stays when the page is rebuilt without a new check
    run(pk, "--hedef", os.path.join(T, "k2"), *MOCK)
    ok(info(html_in(os.path.join(T, "k2"))).get("check", {}).get("checked") == 1, "check info kept on rebuild")
    # --- edits on the page
    open(src, "w").write("Eins ist hier. Zwei ist da. Drei folgt.\n\nVier bleibt.\n\nFünf geht weg.\n")
    run(src, "--hedef", os.path.join(T, "e0"), *MOCK)
    pe = html_in(os.path.join(T, "e0"))
    edits = [{"k": "a0-0:0", "old": ["Eins ist hier.", "Zwei ist da.", "Drei folgt."],
              "new": [{"t": "Eins ist neu.", "from": [0], "changed": True}, {"t": "Zwei ist da. Drei folgt.", "from": [1, 2]}]},
             {"k": "a0-0:1", "old": ["Vier bleibt."], "new": [{"t": "Vier", "from": [0], "changed": True}, {"t": "bleibt hier.", "from": [0], "changed": True}]},
             {"k": "a0-0:2", "old": ["Fünf geht weg."], "new": []}]
    ef = os.path.join(T, "edits.json"); open(ef, "w").write(json.dumps(edits))
    r = run(pe, "--hedef", os.path.join(T, "e1"), "--edits", ef, *MOCK)
    pn = html_in(os.path.join(T, "e1"))
    ok(pn is not None, "page rebuilt with edits: %s" % (r.stdout + r.stderr)[-300:])
    got = paras(pn, "a0-0:0,a0-0:1,a0-0:2")
    ok(got["a0-0:0"]["de"] == "Eins ist neu. Zwei ist da. Drei folgt." and got["a0-0:0"]["tr"] == "[tr] Eins ist neu. [tr] Zwei ist da. [tr] Drei folgt.",
       "edited sentence translated, merged ones joined: %r" % got.get("a0-0:0"))
    ok(got["a0-0:1"]["tr"] == "[tr] Vier [tr] bleibt hier.", "split: both parts translated: %r" % got.get("a0-0:1"))
    ok("a0-0:2" not in got, "deleted paragraph gone: %r" % got.get("a0-0:2"))
    ok([h["a"] for h in info(pn).get("history", [])] == ["translate", "edit"], "history: translation, then the edit: %r" % info(pn).get("history"))
    # edits and a retranslation in one job (the page sends both), then a check of only what they changed
    r = run(pe, "--hedef", os.path.join(T, "e3"), "--edits", ef, "--retranslate", "a0-0:1", "--check-with", "mock", *MOCK)
    p3 = html_in(os.path.join(T, "e3"))
    h3 = info(p3).get("history", []) if p3 else []
    ok([h["a"] for h in h3] == ["translate", "retranslate", "edit", "check"] and h3[-1]["main"] is False,
       "one job: retranslate, edit, check (not the main translation's): %r" % (h3 or (r.stdout + r.stderr)[-300:]))
    ok(h3[-1]["checked"] <= 3, "the check covered only the changed paragraphs: %r" % h3[-1].get("checked"))
    # a translation corrected by hand and a check of it in one job: the text stays, the suggestion is on the page's list (Codex 6)
    byhand = lambda k, old, new: {"k": k, "lang": "tr", "old": old, "new": new}
    def rebuilt(name, sent, *more, page=pe):
        f = os.path.join(T, name + ".json"); open(f, "w").write(json.dumps(sent))
        r = run(page, "--hedef", os.path.join(T, name), "--edits", f, "--events", *more, *MOCK)
        return html_in(os.path.join(T, name)), r.stdout
    ph, said = rebuilt("h1", {"edits": [], "translations": [byhand("a0-0:1", "[tr] Vier bleibt.", "Dört WRONG kalır.")]}, "--check-with", "mock")
    ok(ph and paras(ph, "a0-0:1")["a0-0:1"]["tr"] == "Dört WRONG kalır.", "the translation by hand is as the reader wrote it: %s" % said[-300:])
    hc = info(ph).get("check") or {}
    ok([(x["k"], x["suggestion"], x["after"]) for x in hc.get("items", [])] == [("a0-0:1", "Dört right kalır.", "")] and hc["checked"] == 1, "only it was checked, the suggestion is noted: %r" % hc)
    # flags set on an older page of the file: found where the paragraph stands now, its note goes along; gone: an error, no file (Codex 5)
    stamp = json.loads(subprocess.run([sys.executable, os.path.join(K, "reading_stamps.py"), pe], capture_output=True, text=True).stdout)
    ok(sorted(stamp) == ["a0-0:0", "a0-0:1", "a0-0:2"] and len(set(stamp.values())) == 3, "a stamp for every paragraph: %r" % stamp)
    newer, text = os.path.join(T, "newer.html"), open(pe, encoding="utf-8").read()
    for l, t in (("de", "Null."), ("tr", "Sıfır.")):                 # the file was made again with a paragraph more at the front
        a = text.index('<div class="v" data-v="%s"' % l); b = text.find('<div class="v"', a + 1); b = b if b > 0 else text.index("</article>", a)
        part = re.sub(r'data-p="(\d+)"', lambda m: 'data-p="%d"' % (int(m.group(1)) + 1), text[a:b])
        i = part.index("<p"); text = text[:a] + part[:i] + '<p data-p="0">%s</p>' % t + part[i:] + text[b:]
    open(newer, "w", encoding="utf-8").write(text.replace("[tr] Vier bleibt.", "FALSCH."))
    stamp2 = json.loads(subprocess.run([sys.executable, os.path.join(K, "reading_stamps.py"), newer], capture_output=True, text=True).stdout)
    ok(stamp2["a0-0:1"] == stamp["a0-0:0"] and stamp2["a0-0:3"] == stamp["a0-0:2"], "the same paragraphs have the same stamps, one further on")
    pf, said = rebuilt("f1", {"edits": [], "flags": {"a0-0:2": stamp["a0-0:2"], "a0-0:1": stamp["a0-0:1"]}, "notes": {"a0-0:2": "too short"}}, "--retranslate", "a0-0:2,a0-0:1", page=newer)
    got = paras(pf, "a0-0:0,a0-0:1,a0-0:2,a0-0:3") if pf else {}
    ok(got and got["a0-0:2"]["tr"] == "FALSCH." and got["a0-0:3"]["tr"] == "[tr] Fünf geht weg.", "the one that changed since is not touched: %r %s" % (got, said[-300:]))
    ok("flags_not_found" in said, "and that is said")
    pf, said = rebuilt("f2", {"edits": [], "flags": {"a0-0:1": stamp["a0-0:1"]}}, "--retranslate", "a0-0:1", page=newer)
    ok(pf is None and "flag them again" in said, "none of them there: an error, no file: %r" % said[-300:])
    pf, said = rebuilt("f3", {"edits": [], "flags": {"a0-0:1": stamp["a0-0:1"]}}, "--check-with", "mock", "--check-keys", "a0-0:1", page=newer)
    ok(pf is None and "flag them again" in said, "the same for a check: %r" % said[-300:])
    bad = os.path.join(T, "bad.json"); open(bad, "w").write('[{"k": "x", "old": [], "new": []}]')
    r = run(pe, "--hedef", os.path.join(T, "e2"), "--edits", bad, "--events", *MOCK)
    ok(html_in(os.path.join(T, "e2")) is None and "error" in r.stdout, "malformed edits: an error, no file")
finally:
    shutil.rmtree(T, ignore_errors=True)
print("%d checks" % n)
