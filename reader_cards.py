# reader_cards.py - words picked on a reading page (Add to Word Cards in Bilingual Reader: bilingual-reader://cards) become word cards
# in the page's card file beside the reading file ("<title>_kelime-kartlari.md", the Kelime Kartı format): the shared module
# word_cards (the kelime-karti-modulu skill; beside the bilingual-reader skill in ~/.agent-skills, vendor/ and the app) writes them
# with this app's engines. The module holds the format, the request, the checks and the file; this file only connects them.
#   python3 reader_cards.py <request.json>  -> JSON {"added": [...], "skipped": [...], "file": path, "problems": [...], "engine"}
#   request: {"page": reading file, "title": page title, "native": {lang: language} or one, "engines": [...], "claude_host",
#             "items": [{"w", "lang", "s", "t", "tl"?, "l"?, "m"?, "k"?}]}
import json, os, sys

import app_paths

sys.path.insert(0, os.path.normpath(os.path.join(app_paths.READER, "..", "..", "kelime-karti-modulu", "scripts")))
import word_cards as C                                             # noqa: E402

from translate_engines import ask as _ask                          # noqa: E402


def card_file(page, title):
    """The page's card file: beside the reading file, named after its title"""
    page = os.path.abspath(os.path.expanduser(page))
    if not (page.lower().endswith((".html", ".htm")) and os.path.isfile(page)):     # the address of the request can be written by any page
        raise ValueError("not a reading file: %s" % page)
    return os.path.join(os.path.dirname(page), C.file_name(title))


def add(req, emit=lambda e: None):
    req = dict(req, file=req.get("file") or card_file(req["page"], req.get("title") or os.path.splitext(os.path.basename(req["page"]))[0]))
    return C.write(req, lambda name, p: _ask(name, p, req.get("claude_host")), emit)


if __name__ == "__main__":
    print(json.dumps(add(json.load(open(sys.argv[1], encoding="utf-8"))), ensure_ascii=False))
