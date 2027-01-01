"""record.py - the file a page writes (<folder>/ai/<title>_corrections.json) and the maker's answers (<page folder>/src/corrections.json)"""
import datetime, json, pathlib

from whole_file import alone, write_whole                     # the page core's (its folder is put on the path by this package)

SUFFIX = "_corrections.json"


class Problem(Exception):
    """Something the user has to know; its text is the message"""


def read(where, page=None):
    """The corrections file: where is the file, or the folder it stands in (its ai/ sub-folder too); page: the page's id or file name, when the folder
    holds those of several pages. -> the file's data with sound items only, "skipped": how many were not"""
    where = pathlib.Path(where).expanduser()
    if where.is_dir():
        files = sorted(where.glob("*" + SUFFIX)) or sorted((where / "ai").glob("*" + SUFFIX))
        if not files:
            raise Problem("no *%s in %s" % (SUFFIX, where))
        found = [(f, _data(f)) for f in files]
        if page:
            found = [(f, d) for f, d in found if page in (d.get("page_id"), d.get("page_file"), d.get("page"))]
        if len(found) != 1:
            raise Problem("%s: %s" % ("no file of this page" if not found else "several pages, name one with --page",
                                      ", ".join("%s (%s)" % (f.name, _data(f).get("page_id") or _data(f).get("page_file")) for f in files)))
        return found[0][1]
    return _data(where)


def _data(f):
    try:
        d = json.loads(pathlib.Path(f).read_text(encoding="utf-8"))
    except OSError as e:
        raise Problem("%s cannot be read: %s" % (f, e.strerror))
    except ValueError as e:
        raise Problem("%s is no JSON: %s" % (f, e))
    if not isinstance(d, dict) or not isinstance(d.get("items"), list):
        raise Problem("%s is no corrections file" % f)
    text = lambda x, k: isinstance(x.get(k), str)
    ok = lambda x: (isinstance(x, dict) and text(x, "id") and text(x, "old") and x["old"].strip()
                    and (x.get("kind") == "flag" or x.get("kind") == "edit" and text(x, "new") and isinstance(x.get("changes"), list)))
    items = [x for x in d["items"] if ok(x)]
    return dict(d, items=items, skipped=len(d["items"]) - len(items))


def _file(folder):
    return pathlib.Path(folder) / "src" / "corrections.json"


def answers(folder):
    """{id: {"state": "applied" | "declined", "why", "at"}}"""
    f = _file(folder)
    if not f.exists():
        return {}
    try:
        r = json.loads(f.read_text(encoding="utf-8")).get("results")
    except (ValueError, AttributeError):
        raise Problem("%s is no answers file; nothing is written over it" % f)
    if not isinstance(r, dict):
        raise Problem("%s is no answers file; nothing is written over it" % f)
    return r


def answer(folder, ident, state, why=""):
    """Writes the maker's answer to one correction: the page shows a declined one with its reason"""
    f = _file(folder)
    f.parent.mkdir(parents=True, exist_ok=True)
    with alone(f):                                    # two answers given at once: both stay
        _answer(f, folder, ident, state, why)


def _answer(f, folder, ident, state, why):
    r = answers(folder)
    r[ident] = {"state": state, "at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")}
    if why:
        r[ident]["why"] = why
    write_whole(f, json.dumps({"v": 1, "results": r}, ensure_ascii=False, indent=1) + "\n")
