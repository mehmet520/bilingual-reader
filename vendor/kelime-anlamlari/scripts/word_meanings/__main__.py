"""Command line of the word meanings module (README.md "Command line").

  python3 -m word_meanings check DATA.json --segments SEGMENTS.json
      checks the data against every rule; exit 0 = right, 1 = violations (one line each), 2 = unreadable input
  python3 -m word_meanings fill --segments SEGMENTS.json --langs de,en --engine "claude -p" [--out DATA.json] [--have DATA.json]
      [--kinds abbr,term,word] [--level B1] [--text-type auto|technical|general] [--word-range 20-30] [--term-range 10-15]
      [--text-langs de] [--show hover|alt|dblclick] [--pos auto|below|above]
      writes the data with an AI engine: --engine is a command that reads the prompt on stdin and writes the reply ("mock": the
      test engine). Segments whose text did not change keep their entries from --have; the result is checked like an agent's

SEGMENTS.json: [{"key": "s1-p2", "text": "…", "lang": "de"}] in document order (the page's text segments).
Run with the scripts folder on the path: cd ~/.agent-skills/kelime-anlamlari/scripts && python3 -m word_meanings …
"""
import argparse, json, re, sys

from . import (KINDS, POSITIONS, TEXT_TYPES, TRIGGERS, WORD_LEVELS, command_engine, drop_invalid, format_problems, hashes,
               meanings, normalize, split_sentences, still_valid, validate)


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def rng(v):
    m = re.fullmatch(r"(\d+)-(\d+)", v or "")
    if not m:
        raise argparse.ArgumentTypeError("a range is MIN-MAX, e.g. 20-30")
    return [int(m.group(1)), int(m.group(2))]


def fill(a):
    segs = load(a.segments)
    prev = normalize(load(a.have)) if a.have else {}
    langs = [l for l in a.langs.split(",") if l]
    kinds = [k for k in a.kinds.split(",") if k in KINDS]
    text_langs = [l for l in (a.text_langs or "").split(",") if l]
    ask = None if a.engine == "mock" else command_engine(a.engine)
    names = ["mock"] if a.engine == "mock" else ["engine"]
    ranges = {"words": a.word_range, "terms": a.term_range}
    data = {"v": 2, "src": segs[0].get("lang", "") if segs else "", "langs": langs, "lang": langs[0], "kinds": kinds,
            "items": {}, "more": {}, "h": {}, "level": a.level, "type": a.text_type,
            "range": ranges, "show": a.show, "pos": a.pos}
    if text_langs:
        data["text_langs"] = text_langs
    reports = {}
    for lang in dict.fromkeys(s.get("lang") or data["src"] for s in segs):
        if text_langs and lang not in text_langs:
            continue
        blocks = [(s["key"], s["text"]) for s in segs if (s.get("lang") or data["src"]) == lang]
        group = [s for s in segs if (s.get("lang") or data["src"]) == lang]
        have_i, gone = still_valid(blocks, prev.get("items"), prev.get("h"))
        have_m = still_valid(blocks, prev.get("more"), prev.get("h"))[0]
        have = {k: have_i.get(k, []) + have_m.get(k, []) for k in set(have_i) | set(have_m)}
        have, n = drop_invalid(have, group, langs, lang)
        marked, more, rep = meanings(blocks, lang, langs, ask, names, keys=set(gone) if prev else None, level=a.level,
                                     text_type=a.text_type, ranges=ranges, have=have, kinds=kinds,
                                     exclude=set(prev.get("removed") or []),
                                     technical=prev.get("technical") if prev and a.text_type == "auto" and prev.get("type", "auto") == "auto" else None,
                                     emit=lambda e: print(json.dumps(e), file=sys.stderr) if e.get("event") == "warning" else None)
        rep["dropped_kept"] = n
        reports[lang] = rep
        data["items"].update(marked); data["more"].update(more); data["h"].update(hashes(blocks))
        data["technical"] = data.get("technical") or rep.get("technical", False)
    if prev.get("removed"):
        data["removed"] = prev["removed"]
    probs = validate(data, segs, split_sentences)
    if probs:
        print(format_problems(probs), file=sys.stderr)
        return 1
    out = json.dumps(data, ensure_ascii=False, indent=1)
    if a.out:
        with open(a.out, "w", encoding="utf-8") as f:
            f.write(out + "\n")
    else:
        print(out)
    print(json.dumps({"report": reports}, ensure_ascii=False), file=sys.stderr)
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(prog="word_meanings", description="Word meanings, terms and abbreviations: check or fill a page's data.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("check", help="check the data against every rule")
    c.add_argument("data"); c.add_argument("--segments", required=True)
    f = sub.add_parser("fill", help="write the data with an AI engine")
    f.add_argument("--segments", required=True); f.add_argument("--langs", required=True, help="explanation languages, e.g. de,en")
    f.add_argument("--engine", required=True, help='a command reading the prompt on stdin ("claude -p"), or mock')
    f.add_argument("--out"); f.add_argument("--have", help="the page's current data (kept where the text did not change)")
    f.add_argument("--kinds", default="abbr,term,word"); f.add_argument("--level", default="B1", choices=WORD_LEVELS)
    f.add_argument("--text-type", default="auto", choices=TEXT_TYPES); f.add_argument("--text-langs", help="text languages to mark")
    f.add_argument("--word-range", type=rng, default=[20, 30]); f.add_argument("--term-range", type=rng, default=[10, 15])
    f.add_argument("--show", default="hover", choices=TRIGGERS); f.add_argument("--pos", default="auto", choices=POSITIONS)
    a = ap.parse_args(argv)
    try:
        if a.cmd == "check":
            d = load(a.data)
            probs = validate(d.get("words", d) if isinstance(d, dict) and "items" not in d else d, load(a.segments), split_sentences)
            if probs:
                print(format_problems(probs, limit=1000))
                return 1
            print("ok")
            return 0
        return fill(a)
    except (OSError, ValueError) as e:
        print("word_meanings: %s" % e, file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
