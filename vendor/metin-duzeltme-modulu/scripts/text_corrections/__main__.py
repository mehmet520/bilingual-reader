"""python3 -m text_corrections - a reader's corrections and flags for a page that is made from files.

  list    PAGE-FOLDER --from FOLDER [--page ID]            every one with its places in PAGE-FOLDER/src; changes nothing
  apply   PAGE-FOLDER --from FOLDER [--page ID] ID …       writes a correction that stands in exactly one place, only the changed words
  done    PAGE-FOLDER ID …                                 written by hand: the answer alone
  decline PAGE-FOLDER ID "why"                             not applied: the page shows the reason to the reader

FOLDER is the folder the reader chose on the page (or its ai/ sub-folder, or the file). The answers stand in PAGE-FOLDER/src/corrections.json and go into the page when it is
built. Check each correction before you apply it: the reader may be wrong. Exit code 1: something could not be done; the text says what."""
import pathlib, sys

from . import answer, answers, apply, locate, read
from .record import Problem
from .sources import load


def show(item, places, root, out=print):
    out("%s  %s%s" % (item["id"], "correction" if item["kind"] == "edit" else "flag", " · " + item["place"] if item.get("place") else ""))
    if item.get("state") not in (None, "waiting"):
        out("  the text has changed since on the page")
    if item["kind"] == "edit":
        for c in item["changes"]:
            out("  %s[%s → %s]%s" % (c.get("prefix", ""), c["exact"], c["replace"], c.get("suffix", "")))
        if not item["new"]:
            out("  the reader deleted the text: %s" % item["old"])
    else:
        out("  %s" % (item.get("quote") or item["old"]))
    for k in ("reason", "note"):
        if item.get(k):
            out("  %s: %s" % (k, item[k]))
    for k, v in (item.get("extra") or {}).items():
        out("  %s: %s" % (k, v))
    for p in places:
        out("  %s:%d%s" % (pathlib.Path(p["file"]).relative_to(root), p["line"], "" if p["how"] == "text" else "  (the words only)"))
    if not places:
        out("  not found in the sources")


def main(argv=None):
    a = list(sys.argv[1:] if argv is None else argv)
    if len(a) < 2 or a[0] not in ("list", "apply", "done", "decline"):
        print(__doc__); return 2
    opt = {}
    for name in ("--from", "--page"):
        if name in a:
            i = a.index(name)
            if i + 1 >= len(a):
                print("%s needs a value" % name); return 2
            opt[name] = a[i + 1]; del a[i:i + 2]
    what, folder, rest = a[0], pathlib.Path(a[1]).expanduser().resolve(), a[2:]
    try:
        if what in ("done", "decline"):
            if not rest or what == "decline" and len(rest) != 2:
                print(__doc__); return 2
            for i in rest if what == "done" else rest[:1]:
                answer(folder, i, "applied" if what == "done" else "declined", rest[1] if what == "decline" else "")
                print("%s: %s" % (i, "applied" if what == "done" else "declined"))
            return 0
        if "--from" not in opt:
            print("--from FOLDER is missing"); return 2
        data = read(opt["--from"], opt.get("--page"))
        root = folder / "src" if (folder / "src").is_dir() else folder
        known, sources = answers(folder), load(folder)
        if data["skipped"]:
            print("%d broken entries are left out" % data["skipped"])
        if what == "list":
            lost = 0
            for x in data["items"]:
                places = locate(x, sources); lost += not places
                show(x, places, root)
                if x["id"] in known:
                    print("  answered: %s" % known[x["id"]]["state"])
            print("%d corrections and flags, %d not found in the sources" % (len(data["items"]), lost))
            return 0
        if not rest:
            print("name the corrections to apply"); return 2
        by, bad = {x["id"]: x for x in data["items"]}, 0
        for i in rest:
            try:
                if i not in by:
                    raise Problem("there is no such correction in the file")
                h = apply(by[i], sources)
                answer(folder, i, "applied")
                print("%s: written into %s:%d" % (i, pathlib.Path(h["file"]).relative_to(root), h["line"]))
                sources = load(folder)                # the places behind it have moved
            except Problem as e:
                bad += 1
                print("%s: not applied: %s" % (i, e))
        return 1 if bad else 0
    except Problem as e:
        print(e); return 1


if __name__ == "__main__":
    sys.exit(main())
