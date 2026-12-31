"""Command line of the AI bridge (run from the skill's scripts/ folder: python3 -m ai_bridge ...):
  latest [--minutes 720] [--root DIR ...]   the newest ai-question.md (exit 1: none)
  show FILE [--id ID]                       the newest record of FILE (or the one with ID) as JSON: header, question, style, quote, context
  check FILE                                the problems of every record in FILE (exit 1 when there is one)
  answer --record FILE --body ANSWER [--id ID] [--again]   adds the answer (HTML part or Markdown) to the record's answer file
  preamble [--lang en|tr|de]                the preamble that starts the question files
  check-sets [NAME | FILE.json]             the question sets checked, or one of them, or a draft that is not in the module yet (exit 1 on a problem)"""
import argparse
import json
import pathlib
import sys

from . import question_sets
from . import record as R


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python3 -m ai_bridge", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("latest"); a.add_argument("--minutes", type=int, default=720); a.add_argument("--root", action="append")
    a = sub.add_parser("show"); a.add_argument("file"); a.add_argument("--id")
    a = sub.add_parser("check"); a.add_argument("file")
    a = sub.add_parser("answer"); a.add_argument("--record", required=True); a.add_argument("--body", required=True); a.add_argument("--id"); a.add_argument("--again", action="store_true")
    a = sub.add_parser("preamble"); a.add_argument("--lang", default="en")
    a = sub.add_parser("check-sets"); a.add_argument("set", nargs="?")
    o = ap.parse_args(argv)
    if o.cmd == "latest":
        p = R.latest(o.root, o.minutes)
        if not p:
            print("no ai-question.md in the last %d minutes" % o.minutes, file=sys.stderr); return 1
        print(p); return 0
    if o.cmd == "show":
        es = R.entries(pathlib.Path(o.file).read_text(encoding="utf-8"))
        if o.id:
            es = [e for e in es if "\nid: " + o.id + "\n" in "\n" + e]
        if not es:
            print("no record", file=sys.stderr); return 1
        r = R.parse_record(es[-1]); r.pop("raw_head", None)
        print(json.dumps(r, ensure_ascii=False, indent=1)); return 0
    if o.cmd == "check":
        es, bad = R.entries(pathlib.Path(o.file).read_text(encoding="utf-8")), 0
        for e in es:
            for p in R.record_problems(e):
                bad += 1; print("%s: %s" % ((R.parse_record(e).get("id") if "---" in e else "?"), p))
        if not es:
            print("no record in the file"); return 1
        print("%d records, %d problems" % (len(es), bad)); return 1 if bad else 0
    if o.cmd == "answer":
        try:
            print(R.add_answer(o.record, pathlib.Path(o.body).read_text(encoding="utf-8"), o.id, o.again)); return 0
        except ValueError as e:
            print(str(e), file=sys.stderr); return 1
    if o.cmd == "preamble":
        sys.stdout.write(R.preamble(o.lang)); return 0
    if o.cmd == "check-sets":
        try:
            r = question_sets.check(o.set)
        except (ValueError, OSError) as e:
            print(str(e), file=sys.stderr); return 1
        for n, ps in r:
            for p in ps:
                print("%s: %s" % (n, p))
        bad = sum(len(ps) for n, ps in r)
        print("%s: %d checked, %d problems" % (", ".join(n for n, ps in r), len(r), bad)); return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
