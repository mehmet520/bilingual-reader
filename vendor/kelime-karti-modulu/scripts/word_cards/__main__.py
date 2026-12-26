"""Command line of the word cards module (README.md "Command line").

  python3 -m word_cards name "TITLE"
      the card file name of a page: "<title, readably shortened>_kelime-kartlari.md"
  python3 -m word_cards write REQUEST.json [--engine "claude -p" | --engine mock]
      cards written by an AI engine (a command that reads the prompt on stdin and writes the reply); REQUEST: {"file", "title",
      "native", "items": [{"w", "lang", "k"?, "l"?, "s", "t", "m"?}]}; prints {"added", "skipped", "file", "problems", "engine"}
  python3 -m word_cards add CARDS.md --file FILE.md --title "TITLE"
      cards an agent wrote (### blocks): checked, the ones already in FILE skipped, read back with the Kelime Kartı reader,
      appended as a dated section; nothing is written when a card fails (exit 1)
  python3 -m word_cards check CARDS.md
      the checks only (exit 1 with one line per problem)

Run with the scripts folder on the path: cd ~/.agent-skills/kelime-karti-modulu/scripts && python3 -m word_cards …
"""
import argparse, json, subprocess, sys

from . import add_blocks, entries, file_name, problems, reader_check, section, write


def command_engine(cmd, timeout=900):
    def ask(name, text):
        r = subprocess.run(cmd, shell=True, input=text, capture_output=True, text=True, timeout=timeout)
        if r.returncode:
            raise RuntimeError((r.stderr or r.stdout).strip()[-300:] or "exit %d" % r.returncode)
        return r.stdout
    return ask


def main(argv=None):
    ap = argparse.ArgumentParser(prog="word_cards", description="Word cards in the Kelime Kartı format: write, add, check.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    n = sub.add_parser("name", help="the card file name of a page"); n.add_argument("title")
    w = sub.add_parser("write", help="cards written by an AI engine"); w.add_argument("request")
    w.add_argument("--engine", help='a command reading the prompt on stdin ("claude -p"), or mock (default: the request\'s engines)')
    a = sub.add_parser("add", help="cards an agent wrote, checked and appended"); a.add_argument("cards")
    a.add_argument("--file", required=True); a.add_argument("--title", required=True)
    c = sub.add_parser("check", help="the checks only"); c.add_argument("cards")
    o = ap.parse_args(argv)
    try:
        if o.cmd == "name":
            print(file_name(o.title)); return 0
        if o.cmd == "write":
            req = json.load(open(o.request, encoding="utf-8"))
            ask = None
            if o.engine and o.engine != "mock":
                ask, req["engines"] = command_engine(o.engine), ["engine"]
            elif o.engine == "mock":
                req["engines"] = ["mock"]
            res = write(req, ask)
            print(json.dumps(res, ensure_ascii=False)); return 0 if res["added"] or not res["problems"] else 1
        text = open(o.cards, encoding="utf-8").read()
        if o.cmd == "add":
            res = add_blocks(text, o.file, o.title)
            print(json.dumps(res, ensure_ascii=False)); return 1 if res["problems"] else 0
        got = entries(text)
        probs = ["%s: %s" % (w, ", ".join(p)) for w, b in got for p in [problems(b)] if p] or ([] if got else ["no cards (### headings)"])
        rc = reader_check(section("check", [b for _, b in got]).strip() + "\n") if got and not probs else []
        probs += ["reader: " + x for x in rc or []]
        print("\n".join(probs) or "ok"); return 1 if probs else 0
    except (OSError, ValueError, KeyError) as e:
        print("word_cards: %s" % e, file=sys.stderr); return 2


if __name__ == "__main__":
    sys.exit(main())
