"""pieces_test.py - test_all.sh itself: a piece that checks nothing, a misspelt command and a failed preparation are failures; a skip and a preparation without a
check are not. A small list of pieces is run with the real tests/run_pieces.py and tests/groups/piece.sh. Usage: pieces_test.py <repo>  -> the number of checks"""
import os, re, shutil, subprocess, sys, tempfile

K = sys.argv[1]
GROUP = """
good() { pass "one"; }
left_out() { skip "no such thing" "another"; }
nothing() { [ 1 = 2 ]; }
misspelt_inside() { pass "before it"; pas "never counted"; pass "after it"; }
make_ready() { : > "$MADE/ready"; }
make_broken() { false; }
many() { page_test "the page" x echo '{"ok":true,"failed":[],"leftOut":["a tap"],"passed":["a"]}'; }
group x "x) pieces"
piece x good 1 - good
piece x left_out 1 - left_out
piece x nothing 1 - nothing
piece x misspelt 1 - there_is_no_such_check
piece x misspelt_inside 1 - misspelt_inside
piece x make_ready 1 - make_ready
piece x make_broken 1 - make_broken
piece x many 1 - many
"""
WANT = {"good": (1, 0, 0), "left_out": (0, 0, 1), "nothing": (0, 1, 0), "misspelt": (0, 2, 0), "misspelt_inside": (2, 1, 0), "make_ready": (0, 0, 0),
        "make_broken": (0, 1, 0), "many": (1, 0, 0)}
SAID = ("nothing made no check", "calls what is not there: there_is_no_such_check", 'calls what is not there: pas "never counted"',
        "make_broken could not prepare", 'left out in this browser: "a tap"')
T = os.path.realpath(tempfile.mkdtemp())
try:
    repo, run = os.path.join(T, "repo"), os.path.join(T, "run")
    for f in ("tests/run_pieces.py", "tests/groups/piece.sh", "tests/groups/common.sh", "scripts/sdk.sh"):
        os.makedirs(os.path.dirname(os.path.join(repo, f)), exist_ok=True); shutil.copy(os.path.join(K, f), os.path.join(repo, f))
    with open(os.path.join(repo, "tests/groups/x.sh"), "w") as f:
        f.write(GROUP)
    os.makedirs(os.path.join(run, "made"))
    rows = re.findall(r"^piece (\S+) (\S+) (\S+) (\S+)", GROUP, re.M)
    with open(os.path.join(run, "list"), "w") as f:
        f.write("group\tx\tx) pieces\n" + "".join("piece\t%d\t%s\n" % (i, "\t".join(r)) for i, r in enumerate(rows, 1)))
    env = {k: v for k, v in os.environ.items() if k not in ("GITHUB_ACTIONS", "TEST_TIMES")}
    env.update(K=repo, PY=sys.executable, TROOT=run, MADE=os.path.join(run, "made"), OFFLINE="1", NCPU="2", GROUP_ORDER="x")
    r = subprocess.run([sys.executable, os.path.join(repo, "tests/run_pieces.py"), repo, run, os.path.join(run, "list"), "-j", "2"], env=env, capture_output=True, text=True, timeout=120)
    got = {n: tuple(int(x) for x in open(os.path.join(run, str(i), "counts")).read().split()) for i, (_, n, *_2) in enumerate(rows, 1)}
    bad = ["%s: %s, expected %s" % (n, got.get(n), WANT[n]) for n in WANT if got.get(n) != WANT[n]] + ["not said: " + s for s in SAID if s not in r.stdout]
    print("\n".join(bad + [r.stdout, r.stderr]) if bad else "%d checks" % (len(WANT) + len(SAID))); code = 1 if bad else 0
finally:
    shutil.rmtree(T, ignore_errors=True)
sys.exit(code)
