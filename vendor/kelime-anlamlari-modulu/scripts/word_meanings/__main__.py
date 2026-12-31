"""Command line of the word meanings module (README.md "Command line").

  python3 -m word_meanings check DATA.json --segments SEGMENTS.json
      checks the data against every rule; exit 0 = right, 1 = violations (one line each), 2 = unreadable input
  python3 -m word_meanings fill --segments SEGMENTS.json --langs de,en --engine "claude -p" [--out DATA.json] [--have DATA.json]
      [--kinds abbr,term,word] [--level B1 | --level de=C1,en=C2] [--text-type auto|technical|general] [--word-range 20-30] [--term-range 10-15]
      [--word-candidates 60] [--term-candidates 30]
      [--text-langs de] [--show hover|alt|dblclick] [--pos auto|below|above]
      writes the data with an AI engine: --engine is a command that reads the prompt on stdin and writes the reply ("mock": the
      test engine). --level: one word level, or one per text language (each segment judged by its language's level).
      Segments whose text did not change keep their entries from --have, unless the explanation languages, the level of their
      language, the text type, the kinds or the candidates changed (rebuild_plan); the result is checked like an agent's
  python3 -m word_meanings filter DATA.json [--level de=C1,en=C2] [--segments SEGMENTS.json] [--out OUT.json] [--json]
      after the producer: drops the words (never terms or abbreviations) that a level list puts below the word level of their
      text language (--level, else the data's "level") and puts the next candidates in their place; rewrites DATA.json (or
      writes --out) and prints what it dropped and added. --segments gives each segment's language (needed for a page with
      several text languages). Exit 0, 2 when the input is unreadable or no word level is known
  python3 -m word_meanings requests DATA.json --from "<folder>/ai" --page-file PAGE.html --segments SEGMENTS.json
      [--page-title TITLE] [--engine "claude -p"] [--out OUT.json]
      the words a reader asked a meaning for on the page (Add Meaning; the page writes them to "<page title>_word requests.json" in the
      folder's ai/): with --engine each gets its meaning and goes into DATA (or --out), one that cannot be filled stays in DATA's
      "requested" with the reason. Without --engine nothing is written: the open requests are printed as JSON with the segment
      each stands in, for an agent that writes the entries itself ("q": true) and then runs check. Exit 0, 1 when the
      result breaks a rule, 2 when the input is unreadable or no requests file belongs to the page
  python3 -m word_meanings levels status | download [ID ...] | add FILE ... | remove [ID ...]
      the level lists: status (JSON), fetching from the publishers and converting (one JSON event per line), converting
      files downloaded by hand (recognized by their content), removing the fetched lists (README.md "Level lists")

SEGMENTS.json: [{"key": "s1-p2", "text": "…", "lang": "de"}] in document order (the page's text segments).
Run with the scripts folder on the path: cd ~/.agent-skills/kelime-anlamlari-modulu/scripts && python3 -m word_meanings …
"""
import argparse, json, os, re, sys, unicodedata

from . import levels as L
from . import (KINDS, POSITIONS, TEXT_TYPES, TRIGGERS, WORD_LEVELS, cands_of, command_engine, drop_invalid, format_problems, hashes,
               level_ok, norm_ranges, rebuild_plan, renews,
               edits_kept, list_edits, meanings, normalize, own_entries, rejected, requested_meanings, check_sentences, sentences_kept, split_sentences, still_valid, translate_sentences, validate, word_changes)


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def rng(v):
    m = re.fullmatch(r"(\d+)-(\d+)", v or "")
    if not m:
        raise argparse.ArgumentTypeError("a range is MIN-MAX, e.g. 20-30")
    return [int(m.group(1)), int(m.group(2))]


def lvl(v):
    """--level: B2, or de=C1,en=C2 (one per text language; * for the others)"""
    v = (v or "").strip()
    out = dict(p.split("=", 1) for p in v.split(",")) if "=" in v else v
    if isinstance(out, dict):
        out = {k.strip().lower(): x.strip().upper() for k, x in out.items()}
    if not level_ok(out):
        raise argparse.ArgumentTypeError("a word level is one of %s, or one per language: de=C1,en=C2" % ", ".join(WORD_LEVELS))
    return out


def fill(a):
    segs = load(a.segments)
    prev = normalize(load(a.have)) if a.have else {}
    langs = [l for l in a.langs.split(",") if l]
    kinds = [k for k in a.kinds.split(",") if k in KINDS]
    text_langs = [l for l in (a.text_langs or "").split(",") if l]
    ask = None if a.engine == "mock" else command_engine(a.engine)
    names = ["mock"] if a.engine == "mock" else ["engine"]
    # no range given: the level first (never below it, fewer entries rather than easier ones); the defaults only bound the marks
    strict = a.word_range is None and a.term_range is None
    ranges = {"words": a.word_range or [20, 30], "terms": a.term_range or [10, 15]}
    candidates = {"words": a.word_candidates, "terms": a.term_candidates}
    cands = cands_of(norm_ranges(ranges), candidates)
    # what the page's entries were made with decides what is kept (the same decision as Bilingual Reader's: rebuild_plan)
    plan = rebuild_plan(prev, langs, a.level, a.text_type, kinds, cands)
    prev_tls = prev.get("text_langs") or None
    data = {"v": 2, "src": segs[0].get("lang", "") if segs else "", "langs": langs, "lang": langs[0], "kinds": kinds,
            "items": {}, "more": {}, "h": {}, "level": a.level, "type": a.text_type,
            "cands": cands, "show": a.show, "pos": a.pos}
    if not strict:
        data["range"] = ranges
    if text_langs:
        data["text_langs"] = text_langs
    if a.term_expl:
        data["term_expl_langs"] = list(langs)
    seg_keys = {s["key"] for s in segs}
    reports, removed = {}, set(prev.get("removed") or [])
    if prev.get("edits"):
        data["edits"] = prev["edits"]
    for lang in dict.fromkeys(s.get("lang") or data["src"] for s in segs):
        if text_langs and lang not in text_langs:
            continue
        blocks = [(s["key"], s["text"]) for s in segs if (s.get("lang") or data["src"]) == lang]
        group = [s for s in segs if (s.get("lang") or data["src"]) == lang]
        have_i, gone = still_valid(blocks, prev.get("items"), prev.get("h"))
        have_m = still_valid(blocks, prev.get("more"), prev.get("h"))[0]
        have = {k: have_i.get(k, []) + have_m.get(k, []) for k in set(have_i) | set(have_m)}
        renew = renews(plan, lang)                   # another level for this language only: only its segments again
        if renew:
            have = {}
        invalid = set()                              # segments whose kept entries a rule now rejects: asked again
        have, n = drop_invalid(have, group, langs, lang, split_sentences, gone=invalid, expl_langs=data.get("term_expl_langs") or ())
        if data.get("edits"):                        # a word the reader removed whose entry is not kept: never asked again
            keys_ = {s["key"] for s in group}
            mine = lambda g: {k: v for k, v in g.items() if k in keys_}
            was = {k: (prev.get("items") or {}).get(k, []) + (prev.get("more") or {}).get(k, []) for k in set(prev.get("items") or {}) | set(prev.get("more") or {})}
            here = [i for i in data["edits"].get("removed") or [] if i.split("|", 1)[0] in keys_ or i.split("|", 1)[0] not in seg_keys]
            _, lost = edits_kept({"removed": here}, was, mine(have))
            removed |= lost
        asked_before = prev and not plan["full"] and not renew and (prev_tls is None or lang in prev_tls)
        marked, more, rep = meanings(blocks, lang, langs, ask, names, keys=set(gone) | invalid if asked_before else None, level=a.level, strict_level=strict, term_expl=a.term_expl,
                                     text_type=a.text_type, ranges=ranges, have=have, kinds=kinds, candidates=candidates,
                                     exclude=removed, technical=plan["technical"],
                                     emit=lambda e: print(json.dumps(e), file=sys.stderr) if e.get("event") == "warning" else None)
        rep["dropped_kept"] = n
        reports[lang] = rep
        data["items"].update(marked); data["more"].update(more); data["h"].update(hashes(blocks))
        data["technical"] = data.get("technical") or rep.get("technical", False)
    # the words asked for at places that are no segment stay (another explanation language or level asks them again: not kept)
    if not plan["renew"]:
        for k, v in drop_invalid(own_entries(prev.get("items")), segs, langs, data["src"])[0].items():
            data["items"].setdefault(k, []).extend(e for e in v if not any(x["w"] == e["w"] for x in data["items"].get(k, [])))
    if data.get("edits"):
        now = {k: data["items"].get(k, []) + data["more"].get(k, []) for k in set(data["items"]) | set(data["more"])}
        data["edits"] = edits_kept(data["edits"], {}, now)[0]
        if not data["edits"]:
            del data["edits"]
    if removed:
        data["removed"] = sorted(removed)
    if a.sentences or prev.get("sents"):          # the translations of the listed words' sentences: only a new or changed one is asked
        data["sents"] = prev.get("sents") or {}
        reports["sentences"] = translate_sentences(data, segs, ask, names)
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


def filter_cmd(a):
    data = load(a.data)
    segs = load(a.segments) if a.segments else None
    level = a.level or data.get("level")
    if not level:
        print("word_meanings: no word level: give --level (B2, or de=C1,en=C2) or write \"level\" into the data", file=sys.stderr)
        return 2
    if segs is None and len(data.get("text_langs") or []) > 1:
        print("word_meanings: the page has several text languages (%s): give --segments" % ", ".join(data["text_langs"]), file=sys.stderr)
        return 2
    data, rep = L.filter_levels(data, level, segs)
    with open(a.out or a.data, "w", encoding="utf-8") as f:
        f.write(json.dumps(data, ensure_ascii=False, indent=1) + "\n")
    print(json.dumps(rep, ensure_ascii=False) if a.json else (L.format_report(rep) or "no words to filter"))
    return 0


def requests_file(folder, page_file, title=None):
    """(path, content, [older files of the page]) of the page's requests file in the folder or in its ai/ (the folder the reader chose, its ai/, or Downloads): by
    the page's path; a page that was moved by its file name or its title, with a warning. Of several files of the page ("… (1).json", as a browser numbers
    downloads) the one written last. ValueError when none or files of more than one page fit"""
    nfc = lambda s: unicodedata.normalize("NFC", s or "")
    want, got = nfc(os.path.abspath(page_file)), []
    for d in (folder, os.path.join(folder, "ai")):
        for n in sorted(os.listdir(d)) if os.path.isdir(d) else []:
            if not re.search(r"_word requests(?: ?\(\d+\)|[ -]\d+)?\.json$", nfc(n)):
                continue
            try:
                o = load(os.path.join(d, n))
            except (ValueError, OSError):
                continue
            if isinstance(o, dict) and isinstance(o.get("requested"), list):
                got.append((os.path.join(d, n), o))
    hit = [x for x in got if nfc(x[1].get("page_file")) == want]
    if not hit:
        hit = [x for x in got if os.path.basename(nfc(x[1].get("page_file"))) == os.path.basename(want)] or [x for x in got if title and nfc(x[1].get("page")) == nfc(title)]
        if len({nfc(x[1].get("page_file")) for x in hit}) == 1:
            print("word_meanings: warning: the requests were written for %s; the page is %s now" % (hit[0][1].get("page_file"), want), file=sys.stderr)
    if len({nfc(x[1].get("page_file")) for x in hit}) != 1:
        raise ValueError("%s for %s in %s" % ("requests files of more than one page" if hit else "no requests file", want, folder))
    hit.sort(key=lambda x: (str(x[1].get("written") or ""), os.path.getmtime(x[0])))
    old = [x[0] for x in hit[:-1]]
    if old:
        print("word_meanings: the newest requests file is used: %s; older ones of this page: %s" % (hit[-1][0], ", ".join(old)), file=sys.stderr)
    return hit[-1] + (old,)


def requests_cmd(a):
    data, segs = normalize(load(a.data)), load(a.segments)
    path, req, older = requests_file(a.folder, a.page_file, a.page_title)
    ch, edits = word_changes(req) or {}, list_edits(req)       # the file is the reader's whole state: an edit it no longer has was undone
    write = lambda d: open(a.out or a.data, "w", encoding="utf-8").write(json.dumps(d, ensure_ascii=False, indent=1) + "\n")
    dropped = set(ch.get("dropped") or [])
    rid = lambda r: "%s|%s" % (r.get("k"), r.get("w"))
    done = {"%s|%s" % (k, e["w"]) for k, v in (data.get("items") or {}).items() for e in v if isinstance(e, dict) and e.get("q") and e.get("w")}   # filled by an earlier run
    todo = [r for r in data.get("requested") or [] if rid(r) not in dropped] + [r for r in ch.get("requested") or [] if rid(r) not in done]
    src = data.get("src") or (segs[0].get("lang", "") if segs else "")
    tls = data.get("text_langs")
    marked = [s for s in segs if not tls or (s.get("lang") or src) in tls]
    # an entry a rule rejects now (its example is a sentence of a text that became a segment since) does not stop the requests: it is asked
    # again, as every rebuild does (drop_invalid). One whose segment is unknown stays: validate stops below, the segments are of another page
    lang_of, bad = {s["key"]: s.get("lang") or src for s in segs}, []
    for g in ("items", "more"):
        for k, e, p in rejected(data.get(g), segs, data["langs"], src, split_sentences, data.get("term_expl_langs") or ()):
            if isinstance(e, dict) and e.get("w") and (k in lang_of or e.get("s")):
                bad.append((g, k, e, "; ".join(p)))
    again = [dict({"k": k, "w": e["w"], "lang": e.get("sl") or lang_of.get(k, src)}, **({"s": e["s"]} if e.get("s") else {})) for _, k, e, _ in bad]
    ask = None if a.engine in (None, "mock") else command_engine(a.engine)
    names = ["mock"] if a.engine in (None, "mock") else ["engine"]
    removed = set(data.get("removed") or [])
    ids = {id(e) for _, _, e, _ in bad}
    items, more = ({k: [e for e in v if id(e) not in ids] for k, v in (data.get(g) or {}).items()} for g in ("items", "more"))
    fill_ = lambda todo, items, more: requested_meanings(todo, marked, data["langs"], ask, names, items=items, more=more, removed=removed, kinds=data.get("kinds") or KINDS, src=src,
                                                         sentences=split_sentences, term_expl=bool(data.get("term_expl_langs")), own_sentence=True)
    items, more, failed, rep = fill_(todo, items, more)
    if a.engine is None:                          # an agent writes them itself: where each stands, which cannot be done and why
        why = {rid(r): r for r in failed}
        seg = {e["w"].lower(): k for k, v in items.items() for e in v if isinstance(e, dict) and e.get("q")}
        if edits != data.get("edits"):            # the list edits need no engine
            data.pop("edits", None)
            write(data | ({"edits": edits} if edits else {}))
        print(json.dumps({"file": path, "older": older, "edits": edits or {}, "requests": [dict({k: r[k] for k in ("k", "w", "lang", "s") if r.get(k)},
              **({"why": why[rid(r)]["why"]} if rid(r) in why else {"segment": seg.get(r["w"].lower(), r["k"])}), **({"own_sentence": True} if any(e.get("s") and e["w"].lower() == r["w"].lower() for v in items.values() for e in v if isinstance(e, dict)) else {})) for r in todo],
              "rewrite": [{"k": k, "w": e["w"], "problem": p} for _, k, e, p in bad]}, ensure_ascii=False, indent=1))
        return 0
    old = {rid(r): (g, e, p) for r, (g, _, e, p) in zip(again, bad)}
    have = lambda: {"%s|%s" % (k, e.get("w")) for g in (items, more) for k, v in g.items() for e in v}
    items, more, failed2, _ = fill_([r for r in again if rid(r) not in have()], items, more)
    for r in again:                               # the new entry takes the old one's place: its list, its rank, asked for or not
        g, e0, _ = old[rid(r)]
        e = next((x for x in items.get(r["k"], []) if x["w"] == r["w"]), None)
        if e is None:
            continue
        if e0.get("r") is not None and e.get("r") is not None:
            e["r"] = e0["r"]
        if not e0.get("q") and rid(r) not in {rid(x) for x in todo}:
            e.pop("q", None)
            if g == "more":
                items[r["k"]] = [x for x in items[r["k"]] if x is not e]
                more.setdefault(r["k"], []).append(e)
    failed += [dict(r, detail=(old[rid(r)][2] + ("; " + r["detail"] if r.get("detail") else ""))[:300]) for r in failed2 if r["why"] != "listed"]   # still wanted: on the list Requested, asked again next time
    data["items"], data["more"] = {k: v for k, v in items.items() if v}, {k: v for k, v in more.items() if v}
    sent = translate_sentences(data, segs, ask, names) if data.get("sents") else None   # a page with translated sentences: the new words' too
    data.pop("requested", None); data.pop("edits", None)
    if failed:
        data["requested"] = failed
    if edits:
        data["edits"] = edits
    if "removed" in data:
        data["removed"] = sorted(removed)
    probs = validate(data, segs, split_sentences)
    if probs:
        print(format_problems(probs), file=sys.stderr)
        return 1
    write(data)
    print(json.dumps({"file": path, "older": older, "added": rep["added"], "moved": rep["moved"], "failed": rep["failed"], **({"sentences": sent} if sent else {}), "edits": edits or {},
                      "rewritten": [{"k": k, "w": e["w"], "problem": p, "ok": "%s|%s" % (k, e["w"]) in have()} for _, k, e, p in bad]}, ensure_ascii=False))
    return 0


def sentences_cmd(a):
    data, segs = normalize(load(a.data)), load(a.segments)
    if a.engine is None:                          # an agent writes them itself: what is missing, and what no longer belongs to a sentence
        keep, missing = sentences_kept(data, segs)
        now = {(x["s"], l) for v in keep.values() for x in v for l in x["t"]}
        old = [(k, x) for k, v in (data.get("sents") or {}).items() if isinstance(v, list) for x in v if isinstance(x, dict)]
        print(json.dumps({"missing": missing, "outdated": [{"k": k, "s": x.get("s"), "lang": l} for k, x in old for l in (x.get("t") or {}) if (re.sub(r"\s+", " ", str(x.get("s"))).strip(), l) not in now]},
                         ensure_ascii=False, indent=1))
        return 0
    rep = translate_sentences(data, segs, None if a.engine == "mock" else command_engine(a.engine), ["mock"] if a.engine == "mock" else ["engine"])
    probs = validate(data, segs, split_sentences)
    if probs:
        print(format_problems(probs), file=sys.stderr)
        return 1
    with open(a.out or a.data, "w", encoding="utf-8") as f:
        f.write(json.dumps(data, ensure_ascii=False, indent=1) + "\n")
    print(json.dumps(rep, ensure_ascii=False))
    return 0


def levels_cmd(a):
    emit = lambda e: print(json.dumps(e, ensure_ascii=False), flush=True)
    if a.action == "status":
        print(json.dumps(L.status(), ensure_ascii=False))
        return 0
    if a.action == "download":
        return 1 if L.download(a.args or None, emit) else 0
    if a.action == "add":
        return 1 if L.add_files(a.args, emit) else 0
    emit({"event": "removed", "paths": L.remove(a.args or None)})
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(prog="word_meanings", description="Word meanings, terms and abbreviations: check, fill or filter a page's data.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("check", help="check the data against every rule")
    c.add_argument("data"); c.add_argument("--segments", required=True)
    f = sub.add_parser("fill", help="write the data with an AI engine")
    f.add_argument("--segments", required=True); f.add_argument("--langs", required=True, help="explanation languages, e.g. de,en")
    f.add_argument("--engine", required=True, help='a command reading the prompt on stdin ("claude -p"), or mock')
    f.add_argument("--out"); f.add_argument("--have", help="the page's current data (kept where the text did not change)")
    f.add_argument("--kinds", default="abbr,term,word"); f.add_argument("--level", default="B1", type=lvl)
    f.add_argument("--text-type", default="auto", choices=TEXT_TYPES); f.add_argument("--text-langs", help="text languages to mark")
    f.add_argument("--word-range", type=rng, help="words per 1000 words, MIN-MAX (default 20-30); with a range a text short of words gets "
                   "slightly easier ones too, without one only words at the level")
    f.add_argument("--term-range", type=rng, help="technical terms per 1000 words, MIN-MAX (default 10-15)")
    f.add_argument("--word-candidates", type=int, default=0, help="ranked words prepared per 1000 words (at least the range maximum)")
    f.add_argument("--term-candidates", type=int, default=0)
    f.add_argument("--sentences", action="store_true", help="also the translations of the sentences the listed words stand in (kept and completed anyway once the data has them)")
    f.add_argument("--term-expl", action="store_true", help="a term's explanation also in every explanation language (\"d\"; written as term_expl_langs)")
    f.add_argument("--show", default="hover", choices=TRIGGERS); f.add_argument("--pos", default="auto", choices=POSITIONS)
    r = sub.add_parser("filter", help="drop the words a level list puts below the word level; the next candidates take their place")
    r.add_argument("data"); r.add_argument("--level", type=lvl, help="B2, or one per text language: de=C1,en=C2 (default: the data's)")
    r.add_argument("--segments", help="the page's segments (their languages)"); r.add_argument("--out", help="write here instead of DATA")
    r.add_argument("--json", action="store_true", help="print the report as JSON")
    q = sub.add_parser("requests", help="the words the reader asked a meaning for on the page: into the page's data")
    q.add_argument("data"); q.add_argument("--from", dest="folder", required=True, help="the folder with the page's requests file: the folder chosen on the page, its ai/, or Downloads")
    q.add_argument("--page-file", required=True, help="the page the requests belong to"); q.add_argument("--page-title", help="for a page that was moved and renamed")
    q.add_argument("--segments", required=True); q.add_argument("--engine", help='a command reading the prompt on stdin ("claude -p"), or mock; without it the requests are only printed')
    q.add_argument("--out", help="write here instead of DATA")
    n = sub.add_parser("sentences", help="the translations of the sentences the listed words stand in (the word box and the word cards show them)")
    n.add_argument("data"); n.add_argument("--segments", required=True)
    n.add_argument("--engine", help='a command reading the prompt on stdin ("claude -p"), or mock: asks the missing ones; without it they are only printed'); n.add_argument("--out", help="write here instead of DATA")
    v = sub.add_parser("levels", help="the level lists: status, download, add, remove")
    v.add_argument("action", choices=("status", "download", "add", "remove")); v.add_argument("args", nargs="*")
    a = ap.parse_args(argv)
    try:
        if a.cmd == "filter":
            return filter_cmd(a)
        if a.cmd == "requests":
            return requests_cmd(a)
        if a.cmd == "sentences":
            return sentences_cmd(a)
        if a.cmd == "levels":
            return levels_cmd(a)
        if a.cmd == "check":
            d = load(a.data)
            d, segs = d.get("words", d) if isinstance(d, dict) and "items" not in d else d, load(a.segments)
            probs = validate(d, segs, split_sentences)
            probs += [{"key": k, "w": s, "problem": p} for k, s, p in (check_sentences(d, segs, True) if isinstance(d, dict) else []) if p == "no segment has this key"]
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
