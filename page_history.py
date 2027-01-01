"""page_history.py - what made a page, step by step (buildinfo "history"): its translation, checks, retranslations and edits."""
import datetime, os


def _engine_names(es):
    import translate_engines
    return {e: translate_engines.label(e) for e in es if e}


def history_of(settings):
    """The page's history (buildinfo "history"); a page made before it had one: its first engine and its last check"""
    h = settings.get("history")
    if isinstance(h, list):
        return h
    out = []
    ck = settings.get("check") or {}
    first = ck.get("translator") or (settings.get("engines") or [None])[0]
    if first:
        out.append({"a": "translate", "engine": first, "names": _engine_names([first])})
    if ck:
        out.append({"a": "check", "engine": ck.get("checker"), "translator": ck.get("translator"), "date": ck.get("date"),
                    "checked": ck.get("checked", 0), "corrected": ck.get("corrected", 0), "names": ck.get("names") or {},
                    "main": True})
    return out


def previous_files(page, old, langs):
    """buildinfo "previous": the files this one is made from, the latest first: the reading file at `page` and those that one was made from (old: its settings; langs: its languages). The page looks
    in its browser for what the reader made in them (bilingual-reader assets/page/earlier-file.js). at: numbers of its path, not the path itself, which names the user"""
    import unicodedata
    from reading_stamps import stamp
    at = list(dict.fromkeys(stamp(unicodedata.normalize("NFC", p)) for p in (os.path.abspath(page), os.path.realpath(page))))
    before = [x for x in old.get("previous") or [] if isinstance(x, dict) and isinstance(x.get("file"), str)] if isinstance(old.get("previous"), list) else []
    return ([{"file": os.path.basename(page), "at": at, "langs": langs}] + before)[:8]


def history_add(tl, report, new_langs, engines):
    """buildinfo "history": what made the page, oldest first: its translation (engine, date, languages), then each later
    step (a second engine's check, retranslated paragraphs, edits) with its engines, date and counts. The page shows it on request."""
    today = datetime.date.today().isoformat()
    h = list(tl.get("history_prev") or [])
    used = engines[0] if engines else None
    if report and new_langs:                       # the engine that translated most sentences
        counts = {}
        for l in new_langs:
            for e, n in ((report.get("langs") or {}).get(l, {}).get("engines") or {}).items():
                if e != "kept":
                    counts[e] = counts.get(e, 0) + n
        used = max(counts, key=counts.get) if counts else used
        h.append({"a": "translate", "engine": used, "date": today, "langs": new_langs, "names": _engine_names([used])})
    if tl.get("done_retranslate"):
        h.append({"a": "retranslate", "engine": used, "date": today, "paragraphs": tl["done_retranslate"]["paragraphs"],
                  "names": _engine_names([used])})
    if tl.get("done_edits"):
        r = tl["done_edits"]
        h.append({"a": "edit", "engine": used if r.get("translated") else None, "date": today, "paragraphs": r.get("paragraphs", 0),
                  "removed": r.get("removed", 0), "translated": r.get("translated", 0), "names": _engine_names([used])})
    ci = tl.get("check_info")
    main = bool(report and new_langs)              # this job translated the page: its check is part of the main translation
    if ci and tl.get("check_with"):                # a check of this job (a carried one is in the history already)
        h.append({"a": "check", "engine": ci.get("checker"), "translator": ci.get("translator"), "date": ci.get("date"),
                  "checked": ci.get("checked", 0), "corrected": ci.get("corrected", 0), "names": ci.get("names") or {},
                  "main": main})
        if not main and tl.get("check_prev"):      # a later, smaller check: the page keeps showing the main one
            tl["check_info"] = tl["check_prev"]
    return h
