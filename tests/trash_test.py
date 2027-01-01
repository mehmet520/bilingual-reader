"""trash_test.py - what a run of test_all.sh put into the user's Trash. The Trash notes for each thing the folder it came from (.DS_Store, "ptbL"); only things
from this run's folder are looked at, so what other programs throw away at the same time does not count. Nothing in the Trash is opened or changed.
Usage: trash_test.py <folder of the run> <pieces that ran>  -> what was allowed; exit 1: what was not; exit 77: the Trash can't be read or notes nothing here"""
import collections, os, re, struct, sys

ROOT = os.path.realpath(sys.argv[1]).strip("/") + "/"
PIECES = sys.argv[2].split(",")
# What may go there: the folder of a job that failed or was stopped with its page in it, a half copy in the output folder, the handed file of a failed job
# (formats.sh: selected text without a word in it), the level lists that Settings > Components > Level Lists > Remove takes away (formats.sh, online only). The Trash adds the time to a name it has already
ALLOWED = re.compile(r"okuma-out-|okuma-empty\.txt|(?:oxford|goethe)\b.*\.tsv|.*\.part\b")


def skip(why):
    print("skipped: " + why); sys.exit(77)


def origins(data):
    """(name, folder it came from) of each thing. A record: length and name, "ptbL", "ustr", length and text, all text in UTF-16.
    What has no length before its name is the rest of a record the file no longer uses"""
    for m in re.finditer(b"ptbLustr", data):
        at = m.end()
        n = struct.unpack(">I", data[at:at + 4])[0]
        came = data[at + 4:at + 4 + 2 * n].decode("utf-16-be", "replace")
        name = next((data[m.start() - 2 * k:m.start()].decode("utf-16-be", "replace") for k in range(1, 256)
                     if data[m.start() - 2 * k - 4:m.start() - 2 * k] == struct.pack(">I", k)), None)
        if name:
            yield name, came


try:
    with open(os.path.expanduser("~/.Trash/.DS_Store"), "rb") as f:
        data = f.read()
except OSError as e:
    skip("the Trash can't be read here (%s)" % e.strerror)
mine = sorted({(n, c) for n, c in origins(data) if (c.strip("/") + "/").startswith(ROOT)})
bad = [(n, c) for n, c in mine if not ALLOWED.match(n)]
if bad:
    kinds = collections.Counter(re.sub(r"[\w]{8}$|\d+", "…", n) for n, _ in bad)
    print("%d things: %s; e.g. %s" % (len(bad), ", ".join("%s (%d)" % k for k in kinds.most_common(12)), "; ".join("%s from %s" % (n, c[len(ROOT) - 1:]) for n, c in bad[:5])))
    sys.exit(1)
if not mine and "stop" in PIECES:                  # stop_test.py stops jobs with a page in them: without them in the notes this check sees nothing
    skip("the Trash does not note where things came from")
print("%d things of those" % len(mine))
