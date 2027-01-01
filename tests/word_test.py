"""word_test.py - what the tests of word meanings share: a folder of their own, a job with the mock engine, the words in a page, the texts, and the checks. A
test is a script: it imports the names it needs, checks with ok(), and ends with done(); the first check that fails ends it. Usage: python3 <test>.py <repo>"""
import atexit, json, os, re, shutil, subprocess, sys, tempfile

K = sys.argv[1]
T = tempfile.mkdtemp(prefix="words-test-")
atexit.register(shutil.rmtree, T, ignore_errors=True)
sys.path.insert(0, K)
import reader_words as wm                          # the worker's link to the module word_meanings
import translate_engines as TE

checks = 0


def ok(cond, what):
    global checks
    if not cond:
        print("FAIL: " + what); sys.exit(1)
    checks += 1


def done():
    print("%d checks" % checks)


# no level list of this Mac's own (Settings > Components fetches them): one would leave out the easy words the checks ask for
base = dict(os.environ, OKUMA_CACHE="off", OKUMA_SESSIZ="1", OKUMA_UI_LANG="en", WORD_LEVELS_DIR=os.path.join(T, "no-lists"))
many = dict(base, OKUMA_CANDIDATES="1000")        # as many ranked candidates as the tiny text has
MOCK = ["--langs", "tr,en", "--engine", "mock", "--fallback", "none"]


def run(*a, env=None):
    return subprocess.run([sys.executable, os.path.join(K, "make_reader.py")] + list(a), env=env or base, capture_output=True, text=True, timeout=300)


def report(r):
    """a job's words_report event"""
    return next((json.loads(l) for l in r.stdout.splitlines() if l.startswith("{") and '"words_report"' in l), {})


def html_in(d):
    return next((os.path.join(r, f) for r, _, fs in os.walk(d) for f in fs if f.endswith(".html")), None)


def buildinfo(page):
    return json.loads(re.search(r'id="buildinfo">(.*?)</script>', open(page, encoding="utf-8").read(), re.S).group(1))


def words(page):
    return buildinfo(page).get("words")


def flat(w):
    return [x for v in ((w or {}).get("items") or {}).values() for x in v]


def text(name, content):
    with open(os.path.join(T, name), "w", encoding="utf-8") as f:
        f.write(content)
    return f.name


# the texts: everyday (two paragraphs), long words of an unlike worth, technical, one sentence for the word level
EVERYDAY = text("a.txt", "Heute lernen wir eine schwierige Sprache. Ausdauer brauchen wirklich unbedingt Menschen.\n\n"
                         "Wir spielen gemeinsam im Garten hinter dem Krankenhaus.\n")
LONG = text("r.txt", "Die Bundesregierung beschloss gestern weitreichende Massnahmen. Die Energieverschwendung steigt jedes Jahr deutlich an. Viele Unternehmen "
                     "investieren inzwischen erhebliche Summen. Klimaschutzprogramme kosten Steuerzahler enorme Betraege.\n")
TECHNICAL = text("q.txt", "Quantenverschraenkung verbindet Teilchen miteinander. Die Wellenfunktion beschreibt Zustaende.\n")
SENTENCE = text("h.txt", "Die Bundesregierung beschloss gestern weitreichende Massnahmen gegen Energieverschwendung.\n")
