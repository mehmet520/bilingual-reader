"""word_lists.py - the word lists of a reading file (--word-meanings): the words, technical terms and abbreviations worth teaching in each text with
their meaning (reader_words.py, the shared module word_meanings). One WordLists per job: it decides what the page's earlier lists keep, asks the engines for
the rest, applies the reader's own changes and gives the data of the page (buildinfo "words").

A rebuilt page keeps its lists: paragraphs whose text changed are asked again; another range adds to a text (a larger one) or removes its least worth
teaching (a smaller one). Every text language chosen under Mark words in (--word-text-langs; default the source) gets its own lists.
An entry is found by "<paragraph key>|<word>" in the reader's changes (page_edits.py)."""
import json, os

import reader_words as WM
from worker_base import OPTIONS, _, log



def lemma(e):
    return (e.get("l") or e["w"]).lower()


class WordLists:
    """folder: the job's <lang>.md files; lang: the source's language; targets: the translations; tl: the job's translation options (its words_… entries are written)"""

    def __init__(self, folder, lang, targets, tl, emit):
        self.folder, self.lang, self.targets, self.tl, self.emit = folder, lang, targets, tl, emit
        self.asked = bool(tl.get("word_meanings"))                 # False: a rebuild that only keeps or changes the lists
        self.engines = tl.get("engines") or OPTIONS["engines"] or []
        self.prev = WM.normalize(dict(tl.get("words_prev") or {}))
        self.choose_languages()
        self.choose_kinds()
        self.edits = tl.get("word_edits") or {}
        self.removed = set(self.prev.get("removed") or [])         # lemmas the reader removed: never shown, never asked again
        self.plan_rebuild()
        self.keep, self.more, self.segments, self.report = {}, {}, [], {}

    def choose_languages(self):
        tl, prev, all_langs = self.tl, self.prev, [self.lang] + self.targets
        self.prev_text_langs = prev.get("text_langs") or ([self.lang] if prev else [])
        chosen = tl.get("word_text_langs") or self.prev_text_langs or [self.lang]
        self.text_langs = [l for l in dict.fromkeys(self.lang if l == "src" else l for l in chosen) if l in all_langs] or [self.lang]
        # the explanation language: Explanation language (--word-lang), else the page's own, else the first translation
        # language; a page whose lists are in another language than the one asked gets them all new
        want = tl.get("word_lang")
        if want and prev and WM.langs_of(prev) != want and self.asked:
            self.prev = prev = {}
        own = WM.langs_of(prev)
        self.langs = want or (own if own and own[0] in self.targets else [self.targets[0]])

    def choose_kinds(self):
        """the kinds asked and shown (--word-kinds; --abbreviations / --no-abbreviations switch one); else the page's own"""
        tl = self.tl
        kinds = list(tl["word_kinds"]) if "word_kinds" in tl else (WM.kinds_on(self.prev) if self.prev else ["term", "word"])
        if "abbr" in tl:
            kinds = [k for k in WM.KINDS if (k in kinds and k != "abbr") or (k == "abbr" and tl["abbr"])]
        self.kinds = kinds

    def plan_rebuild(self):
        """what the page's candidates were chosen with decides what a rebuild keeps (the module's rebuild_plan, the same decision as fill's): another word
        level makes them all new; another text type (except General, which only drops the terms), a kind switched on or more candidates than the page asked
        for asks every paragraph again"""
        tl, prev = self.tl, self.prev
        self.ranges = tl.get("word_ranges") or prev.get("range")
        self.text_type = tl.get("text_type") or "auto"
        plan = WM.rebuild_plan(prev, None, tl.get("word_level"), self.text_type, self.kinds,
                               WM.cands_of(WM.norm_ranges(self.ranges), tl.get("word_cands"))) if self.asked else {}
        self.renew, self.full = plan.get("renew", False), plan.get("full", False)
        self.technical = WM.rebuild_plan(prev, None, None, self.text_type)["technical"]   # None: the engine decides again
        # a term's explanation in every explanation language too ("d") when the engine is asked; a rebuild with only
        # the reader's list edits keeps the page's own choice (its terms are not asked again)
        self.term_expl = list(self.langs) if self.asked else list(prev.get("term_expl_langs") or [])

    # -- one text language

    def markdown(self, lang):
        with open(os.path.join(self.folder, lang + ".md"), encoding="utf-8") as f:
            return f.read()

    def add_text(self, lang):
        """the lists of one text language: what the page keeps, and what the engine adds"""
        md, prev = self.markdown(lang), self.prev
        self.segments += WM.segments(md, lang, self.lang)
        keep, gone = WM.still_valid(md, prev.get("items"), prev.get("h"), lang, self.lang)   # marked, paragraph unchanged
        more = WM.still_valid(md, prev.get("more"), prev.get("h"), lang, self.lang)[0]       # the other ranked candidates
        if self.renew:
            keep, more = {}, {}
        if self.asked or self.edits:
            keep, more = self.ask(lang, keep, more, gone)
        self.keep.update(keep)
        self.more.update(more)

    def paragraphs_to_ask(self, lang, gone):
        """their keys; None: all of them"""
        if not self.asked:                                      # only the reader's changes to the lists: no engine
            return []
        if self.prev and "more" in self.prev and lang in self.prev_text_langs and not self.full:
            return set(gone)                                    # changed and new paragraphs (the page's hashes)
        return None                                             # a new page or text language, or a page made before the candidates

    def ask(self, lang, keep, more, gone):
        tl = self.tl
        keys = self.paragraphs_to_ask(lang, gone)
        have = {k: keep.get(k, []) + more.get(k, []) for k in set(keep) | set(more)}
        if self.edits:
            self.apply_ranking(have)
        have = {k: [e for e in v if lemma(e) not in self.removed] for k, v in have.items()}
        invalid = set()                                         # paragraphs whose kept entries a rule now rejects (an older rule)
        # a term without "d" in a page made before is a rule failure now: its paragraph is asked again
        have, dropped = WM.drop_invalid(have, [s for s in self.segments if s["lang"] == lang], self.langs, lang, WM.sentences, gone=invalid,
                                        expl_langs=self.term_expl)
        if isinstance(keys, set) and self.asked:
            keys |= invalid                                     # asked again, so that they get complete entries
        keep, more, report = WM.meanings(self.folder, lang, self.langs, self.engines, keys, self.emit, tl.get("claude_host"),
                                         tl.get("word_level") or self.prev.get("level"), self.text_type, self.ranges, have, self.technical,
                                         self.removed, tl.get("word_cands"), self.kinds, src=self.lang, term_expl=bool(self.term_expl))
        report["text_lang"], report["dropped_kept"] = lang, dropped
        log("words", json.dumps(report))
        self.emit({"event": "words_report"} | report)           # for a measurement (the window ignores it)
        if lang == self.lang or not self.report:
            self.report = report
        if self.technical is None:                              # one text, one decision: the other languages take the source's
            self.technical = report.get("technical", False)
        return keep, more

    # -- the reader's changes on the page (Edit: the transfer lists, Add Meaning)

    def apply_ranking(self, have):
        """the page's edited ranking: the reader's order before the engine's"""
        gone = set(self.edits.get("removed") or [])
        self.removed |= {lemma(e) for k, v in have.items() for e in v if f"{k}|{e['w']}" in gone}
        for kind, ids in (self.edits.get("order") or {}).items():
            place = {i: n for n, i in enumerate(ids)}
            for k, v in have.items():
                for e in v:
                    if WM.kind_of(e) == kind and f"{k}|{e['w']}" in place:
                        e["r"] = 100 + len(ids) - place[f"{k}|{e['w']}"]

    def apply_counts(self):
        """the reader moved entries between a list and its off-list: exactly the first "count" of the edited order are marked"""
        for kind, n in (self.edits.get("count") or {}).items():
            place = {i: p for p, i in enumerate((self.edits.get("order") or {}).get(kind) or [])}
            rows = sorted(((k, e) for g in (self.keep, self.more) for k, v in g.items() for e in v if WM.kind_of(e) == kind),
                          key=lambda x: (place.get(f"{x[0]}|{x[1]['w']}", 1e9), -(x[1].get("r") or 0)))
            marked = {id(e) for _k, e in rows[:max(0, n)]}
            keep, more = {}, {}
            for g in (self.keep, self.more):
                for k, v in g.items():
                    for e in v:
                        on = (self.keep is g) if WM.kind_of(e) != kind else id(e) in marked
                        (keep if on else more).setdefault(k, []).append(e)
            self.keep, self.more = keep, more

    def answer_requests(self):
        """the words the reader asked a meaning for on the page (Add Meaning, sent with the list edits): written by an AI engine
        and filed by their kind (the module's requested_meanings, the same checks); the file's open requests are asked again
        unless the reader took them off. -> the ones that cannot get a meaning: they stay on the page's Requested list with the reason"""
        dropped = set(self.edits.get("dropped") or [])
        reqs = [r for r in (self.prev.get("requested") or []) if isinstance(r, dict) and f"{r.get('k')}|{r.get('w')}" not in dropped]
        reqs += self.edits.get("requested") or []
        if not reqs:
            return []
        self.keep, self.more, failed, report = WM.requested(reqs, self.segments, self.langs, self.engines, self.keep, self.more, self.removed, self.kinds,
                                                            self.lang, self.emit, self.tl.get("claude_host"), bool(self.term_expl))
        log("words_requested", json.dumps(report, ensure_ascii=False))
        self.emit({"event": "words_requested"} | report)        # for a measurement (the window ignores it)
        return failed

    # -- the page's data

    def data(self, failed):
        tl, prev = self.tl, self.prev
        info = {"v": 2, "src": self.lang, "langs": self.langs, "lang": self.langs[0], "kinds": self.kinds, "text_langs": self.text_langs,
                "items": self.keep, "more": self.more, "h": {}}
        if self.removed:
            info["removed"] = sorted(self.removed)
        if failed:
            info["requested"] = failed
        if self.term_expl:
            info["term_expl_langs"] = self.term_expl
        info["technical"] = tl.get("words_technical", prev.get("technical", False))
        for lang in self.text_langs:
            info["h"].update(WM.hashes(self.markdown(lang), lang, self.lang))
        for k, v in (("level", tl.get("words_level") or prev.get("level")),      # the word level and the range
                     ("range", tl.get("words_range") or prev.get("range")),      # the lists were chosen with;
                     ("show", tl.get("word_show") or prev.get("show")),          # how the page shows a meaning
                     ("pos", tl.get("word_pos") or prev.get("pos")),             # where its box opens,
                     ("type", self.text_type if self.asked else prev.get("type")),   # the text type
                     ("cands", tl.get("words_cands") or prev.get("cands"))):     # the candidates asked for
            if v:
                info[k] = v
        return self.checked(self.filtered(info))

    def filtered(self, info):
        """the level lists (the module's filter, after the engine): a word that a list puts below the word level of its
        text language is dropped and the next candidate takes its place; terms and abbreviations stay. The lists: the
        module's own (CEFR-J) and the ones fetched in Settings > Components > Level Lists"""
        if info.get("level"):
            info, report = WM.filter_levels(info, info["level"], self.segments)
            if report["langs"] or report["no_list"]:
                log("words_filter", json.dumps(report, ensure_ascii=False))
                self.emit({"event": "words_filter"} | report)   # for a measurement (the window ignores it)
        return info

    def checked(self, info):
        """the same checks as a page written by hand (the module's validate): a violation here is a fault of this build"""
        problems = WM.validate(info, self.segments, WM.sentences)
        if problems:
            raise RuntimeError(_("the word meanings break the module's rules: %s") % WM.format_problems(problems, 5))
        return info

    def make(self):
        """writes the page's lists into tl["words_info"] (nothing when there is no entry at all)"""
        for lang in self.text_langs:
            self.add_text(lang)
        if self.report:
            self.tl["words_technical"] = self.report.get("technical", False)
            self.tl["words_level"] = self.report.get("level")
            self.tl["words_range"] = self.report.get("ranges")
            self.tl["words_cands"] = self.report.get("asked_candidates")
        self.apply_counts()
        failed = self.answer_requests()
        if self.keep or self.more or failed:                    # a page whose ranges are 0–0 still keeps its candidates
            self.tl["words_info"] = self.data(failed)
