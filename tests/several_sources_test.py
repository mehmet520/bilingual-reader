"""several_sources_test.py - a job with several sources: what one of them leaves behind (word lists, the second engine's check, the history, the level and
the structure of a reading file that is made again) does not reach the next one. Each second source is made twice, alone and after another one; the two
pages must be the same. Mock engine. Usage: several_sources_test.py <repo> [1/2 or 2/2: this half of the cases]  -> "N sources", or what differs (exit 1)"""
import json, os, re, subprocess, sys, tempfile

K = os.path.abspath(sys.argv[1])
PART, PARTS = map(int, (sys.argv[2] if len(sys.argv) > 2 else "1/1").split("/"))
T = os.path.realpath(tempfile.mkdtemp(prefix="several-"))
ENV = dict(os.environ, OKUMA_CACHE="off", OKUMA_SESSIZ="1", OKUMA_NO_LOG="1", OKUMA_UI_LANG="en", OKUMA_LAYOUT="folder", WORD_LEVELS_DIR=os.path.join(T, "no-lists"))
runs = 0


def source(name, text):
    with open(os.path.join(T, name), "w", encoding="utf-8") as f:
        f.write(text)
    return os.path.join(T, name)


def make(sources, *options):
    """-> the pages made, in order (None for a source that failed)"""
    global runs
    runs += 1
    out = os.path.join(T, "out%d" % runs)
    r = subprocess.run([sys.executable, os.path.join(K, "make_reader.py"), *sources, "--hedef", out, "--engine", "mock", "--fallback", "none", "--events", *options],
                       capture_output=True, text=True, timeout=300, env=ENV)
    done = {e["source"]: e["html"] for e in map(json.loads, r.stdout.splitlines()) if e["event"] == "file_done"}
    return [done.get(s) for s in sources]


def page(html):
    """the page's text without its own id and the time it was made, and its settings (buildinfo) to name what differs"""
    with open(html, encoding="utf-8") as f:
        text = f.read()
    info = json.loads(re.search(r'id="buildinfo"[^>]*>(.*?)</script>', text, re.S).group(1))
    for own in {str(info.pop(k)) for k in list(info) if k in ("page_id", "id", "made") and info[k]}:
        text = text.replace(own, "ID")
    return text, info


def part(info, k):
    return json.dumps(info.get(k), ensure_ascii=False)[:160]


LONG = source("long.md", "# Lang\n\nHeute lernen wir eine schwierige Sprache. Wir spielen gemeinsam im Garten.\n")
SHORT = source("short.md", "# Kurz\n\nIch bin da. Du bist da.\n")                                            # no word worth a meaning
TURKISH = source("turkish.md", "# Uzun\n\nBugün hava çok güzel ve parkta uzun bir yürüyüş yaptık. Akşam da birlikte kitap okuduk.\n")   # its own language is asked for
WRONG = source("wrong.md", "# Falsch\n\nErster Satz ist gut. Zweiter Satz ist WRONG hier.\n")                 # the checker corrects it
WORDS = ("--word-meanings", "--word-range", "100-150")
# a reading file as a source, made when the first case needs it: the options it is made with
MADE = {"level": ("--level", "B1"), "structure": ("--structure",), "lists": WORDS}
LEVEL, STRUCTURE, LISTS = "level", "structure", "lists"


def ready(s):
    if s in MADE and not isinstance(MADE[s], str):
        MADE[s] = make([LONG], "--langs", "tr", *MADE[s])[0]
    return MADE.get(s, s)


CASES = [
    ("no words after words", LONG, SHORT, ("--langs", "tr", *WORDS)),
    ("no translation after a checked one", WRONG, TURKISH, ("--langs", "tr", "--check-with", "mock")),
    ("a file after a page with a level", LEVEL, LONG, ("--langs", "tr")),
    ("a file after a page that shows the structure", STRUCTURE, LONG, ("--langs", "tr")),
    ("a file after a page with word lists", LISTS, SHORT, ("--langs", "tr", *WORDS)),
    ("a page with a level after one without", LISTS, LEVEL, ("--langs", "tr")),
    ("a page without a level after one with", LEVEL, LISTS, ("--langs", "tr")),
    ("a file after one that failed", source("empty.txt", "\n \n"), LONG, ("--langs", "tr")),
]
bad = []
try:
    for name, first, second, options in CASES[PART - 1::PARTS]:
        first, second = ready(first), ready(second)
        (alone,), both = make([second], *options), make([first, second], *options)
        if not alone or not both[1]:
            bad.append("%s: no page was made" % name)
            continue
        (a, info_a), (b, info_b) = page(alone), page(both[1])
        keys = [k for k in {**info_a, **info_b} if info_a.get(k) != info_b.get(k)]
        if keys:
            bad.append("%s: " % name + "; ".join("%s alone %s, after the other %s" % (k, part(info_a, k), part(info_b, k)) for k in keys))
        elif a != b:
            i = next((i for i, (x, y) in enumerate(zip(a, b)) if x != y), min(len(a), len(b)))
            bad.append("%s: alone …%s…, after the other …%s…" % (name, a[max(0, i - 40):i + 60], b[max(0, i - 40):i + 60]))
finally:
    subprocess.run(["/bin/rm", "-r", T])
print("\n".join(bad) if bad else "%d sources" % len(CASES[PART - 1::PARTS]))
sys.exit(1 if bad else 0)
