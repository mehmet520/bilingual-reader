"""reading_file.py - one source becomes one reading file (make_reading_file): read, language, paragraph breaks and level, translation, word lists, the page
(build_reader.py of the bilingual-reader skill, called unchanged), and the finished file goes to its place."""
import json, os, re, shutil, subprocess, sys

import app_paths
from document_source import OCR_GAPS, UNREAD, document_md, docx_md, image_md, left_out_note, pdf_md, tell_gaps
from output_place import fallback_folder, free_html, free_name, output_root, put_in_place, slug
from page_history import history_add
from source_language import block_langs, detect_language
from text_source import normalize_md, read_text, txt_md, word_count, yt_transcript
from worker_base import LANGS, OPTIONS, MissingComponent, _, log, notify, own_folder, remove_own, trash, ui_lang

PY = sys.executable                               # the python that runs this script: the app's own or the development one
KINDS = {".md": "md", ".markdown": "md", ".txt": "txt", ".text": "txt", ".docx": "docx", ".pdf": "pdf",
         ".epub": "document", ".pptx": "document", ".odt": "document", ".rtf": "document",
         ".png": "image", ".jpg": "image", ".jpeg": "image", ".heic": "image", ".heif": "image", ".tif": "image",
         ".tiff": "image", ".webp": "image"}


class Source:
    """What is known about the source once it is read: md, title, name (of the reading file), lang and how it was found (method), ocr_pages, gaps (what the
    text recognition left out), left_out (a book's cover, contents, index …), and for a language file of an earlier reading file its meta.json (parent) and the translations kept from it (kept)."""


def write(folder, name, text):
    with open(os.path.join(folder, name), "w", encoding="utf-8") as f:
        f.write(text)


# ---------------------------------------------------------------------------------------------------------------------
# Reading the source

def earlier_page(source, stem):
    """The meta.json beside a language file of an earlier reading file (en.md; from_html.py: rebuild, Edit Text…): name and
    title come from that reading file; otherwise the new file was called "en" (en/en.html, title "en")"""
    if stem.lower() in LANGS:
        try:
            with open(os.path.join(os.path.dirname(source), "meta.json"), encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            pass
    return None


def read_markdown(source, kind, parent):
    """-> (Markdown, the document's title or None, pages read by text recognition)"""
    if kind == "md" and parent is not None:
        # already in the reading file's form (# section, ## text): taken as it is, only the line ends; normalize_md would
        # shift the headings and split numbered lists, and the kept translations would no longer match
        return read_text(source).replace("\r\n", "\n").replace("\r", "\n"), None, 0
    if kind == "md":
        return *normalize_md(yt_transcript(read_text(source))), 0
    if kind == "txt":
        return *txt_md(source), 0
    if kind == "docx":
        return *docx_md(source), 0
    if kind == "image":
        return *image_md(source), 1
    return pdf_md(source)


def read_source(source, tl, emit):
    ext = os.path.splitext(source)[1].lower()
    kind = KINDS.get(ext)
    if not kind:
        raise RuntimeError(_("this file type is not supported (%s); .docx .odt .rtf .epub .pptx .pdf .md .txt .png .jpg .heic .tiff .webp") % (ext or _("no extension")))
    if not os.path.isfile(os.path.join(app_paths.READER, "build_reader.py")):
        raise RuntimeError(_("the bilingual-reader skill was not found (%s)") % app_paths.READER)
    emit({"event": "progress", "stage": "read"})
    s, stem = Source(), os.path.splitext(os.path.basename(source))[0]
    s.parent = earlier_page(source, stem)
    s.left_out = []
    if kind == "document":
        s.md, title, s.left_out = document_md(source)
        s.ocr_pages = 0
    else:
        s.md, title, s.ocr_pages = read_markdown(source, kind, s.parent)
    s.gaps = {k: list(v) for k, v in OCR_GAPS.items() if v}
    if word_count(s.md) == 0:
        raise RuntimeError(_(UNREAD) if s.gaps.get("pages") else _("no text to read in the file"))
    tell_gaps(os.path.basename(source), emit)
    s.name = slug(stem)
    if s.parent is not None:
        title = title or s.parent.get("title")
        s.name = s.parent.get("name") or s.name          # the reading file's own name stays (not made ASCII again)
    s.title = (title or stem).strip()
    emit({"event": "progress", "stage": "language"})
    s.lang, s.method = detect_language(s.md)
    if tl.get("source_lang"):
        s.lang, s.method = tl["source_lang"], _("chosen by hand")
    return s


def kept_languages(source, s, targets, tl):
    """An earlier reading file's languages (<lang>.md next to its meta.json, e.g. one rebuilt from its .html): the chosen ones
    are taken as they are (not translated again), the others are left out: the settings decide, as for a new file"""
    kept = {}
    if s.parent is not None and not tl.get("fresh_langs"):   # another structure or level: all translated anew
        for l in targets:
            p = os.path.join(os.path.dirname(source), l + ".md")
            if os.path.isfile(p):
                with open(p, encoding="utf-8") as f:
                    kept[l] = f.read()
    return kept


def join_broken_paragraphs(s, tl, emit):
    """Paragraph breaks inside a sentence (a PDF's line ends; --check-breaks): the engines decide, the text itself does not change. A
    rebuilt reading file's kept languages get the same joins (their blocks match the source's one to one)."""
    import boundaries
    new_md, joined, report = boundaries.check(s.md, s.lang, tl.get("engines") or OPTIONS["engines"] or [], emit, tl.get("claude_host"))
    log("breaks", json.dumps(report, ensure_ascii=False))
    if joined:
        n = len(boundaries.blocks(s.md))
        if all(len(boundaries.blocks(t)) == n for t in s.kept.values()):
            s.md, s.kept = new_md, {l: boundaries.join(t, joined) for l, t in s.kept.items()}
        else:
            emit({"event": "warning", "code": "breaks_not_applied", "detail": "the kept languages have other paragraphs"})


def simplify_source(s, tl, emit):
    """Level (--level, --level-mode simplify): the source is rewritten at the level before it is translated (level_source.py)"""
    import level_source
    s.md, report = level_source.simplify_markdown(s.md, s.lang, tl["level"], tl.get("engines") or OPTIONS["engines"] or [], emit, tl.get("claude_host"))
    log("simplify", json.dumps(report, ensure_ascii=False))


# ---------------------------------------------------------------------------------------------------------------------
# The page's folder (temporary): meta.json and <lang>.md

def page_meta(s, source, footer, tl, source_at):
    """meta.json without the build settings (page_settings). Source details (Settings > General, --source-info): none (no line names the source), top (under the
    title, build_reader.py "source_at") or end. A file: its name; YouTube and web pages: their footer; selected text and the clipboard: nothing.
    source_at: a rebuilt page keeps its own placement."""
    where = source_at or tl.get("source_info") or "end"
    if where == "none" or (footer or "").startswith(("Source: selected text", "Source: clipboard")):
        note = ""
    else:
        note = footer if footer is not None else _("Source file: %s") % os.path.basename(source) + left_out_note(s.left_out)
    meta = {"title": s.title, "name": s.name, "source_lang": s.lang, "origin": "file", "footer": note}
    if (s.parent or {}).get("page_id"):              # the page's lasting id: made again, translated again or edited, it stays the same page
        meta["page_id"] = s.parent["page_id"]
    if where == "top" and note:
        meta["source_at"] = "top"
    try:
        marks = block_langs(s.md, s.lang)
    except Exception as e:                          # marks only; without them the page is built as before
        log("block_langs", repr(e)); marks = {}
    if marks:
        meta["block_langs"] = marks
    return meta


def write_meta(folder, meta):
    write(folder, "meta.json", json.dumps(meta, ensure_ascii=False, indent=1) + "\n")


def builder_env():
    """READER_UI_LANG: the skill's messages (passed on as errors) in the same language as ours"""
    return dict(os.environ, PATH=app_paths.env_path(), READER_UI_LANG=ui_lang(),
                READER_APPLE_TEXT=app_paths.APPLE_TEXT,   # the skill reads voice genders with it
                READER_BROWSER=app_paths.browser() or "",
                PYTHONPATH=os.pathsep.join(d for d in (app_paths.module_dir("edge_tts"), os.environ.get("PYTHONPATH")) if d))


# ---------------------------------------------------------------------------------------------------------------------
# Translation

class Translation:
    """The translations of the page's folder: translate_doc.py writes <lang>.md with the same structure; build_reader --check is required (otherwise a
    mismatching language silently drops out of the page). new: the languages translated by this job; report: the engines' report."""

    def __init__(self, folder, s, targets, tl, env, emit):
        self.folder, self.s, self.targets, self.tl, self.env, self.emit = folder, s, targets, tl, env, emit
        self.engines = (tl.get("engines") or OPTIONS["engines"]) if targets else []   # a fixed text without new languages still has the chosen engine
        self.new, self.report = [], None

    def translate(self, langs):
        import translate_doc
        host = self.tl.get("claude_host")
        return translate_doc.translate_markdown(self.s.md, self.s.lang, langs, self.engines, self.emit, claude={"host": host} if host is not None else {})

    def check(self):
        ck = subprocess.run([PY, os.path.join(app_paths.READER, "build_reader.py"), self.folder, "--check"], capture_output=True, text=True, timeout=600,
                            env=self.env)
        return ck.returncode, [s for s in ck.stdout.splitlines() if s.startswith("MISMATCH")]

    def check_or_fail(self):
        rc, mismatch = self.check()
        if rc != 0:
            raise RuntimeError(_("the translation's structure does not match the source: %s") % "; ".join(mismatch[:3]))

    def make(self, strict):
        md, kept = self.s.md, self.s.kept
        self.new = [l for l in self.targets if l not in kept]
        mds, self.report = self.translate(self.new) if self.new else ({}, None)
        mds.update(kept)
        import translate_engines as E
        if E.structure():                         # "(natural)" that repeats the words before it is noise
            source = md.split("\n\n")             # blocks (boundaries.blocks): the translation's match the source's
            for l, m in mds.items():
                blocks = m.split("\n\n")
                mds[l] = "\n\n".join(E.prune_twins(t, source[i] if len(blocks) == len(source) else md) for i, t in enumerate(blocks))
        for l, m in mds.items():
            write(self.folder, l + ".md", m)
        self.emit({"event": "progress", "stage": "check"})
        self.repair_kept(strict)
        if self.tl.get("check_with") and self.engines:
            self.second_engine()

    def repair_kept(self, strict):
        """the source text was changed (fixed before rebuilding): a kept language that no longer matches is translated again"""
        rc, mismatch = self.check()
        stale = [l for l in self.s.kept if any(s.startswith("MISMATCH %s:" % l) for s in mismatch)]
        if rc != 0 and stale and strict:              # the text was not fixed: a mismatch is a fault, nothing is re-translated
            raise RuntimeError(_("the reading file's languages do not match each other (%s); nothing was translated again")
                               % "; ".join(mismatch[:3]))
        if rc != 0 and stale and self.engines:
            self.emit({"event": "warning", "code": "retranslated", "langs": stale,
                       "detail": _("The source text changed; translated again: %s") % ", ".join(stale)})
            again, report = self.translate(stale)
            for l, m in again.items():
                write(self.folder, l + ".md", m)
            self.report = self.report or report
            rc, mismatch = self.check()
        if rc != 0:
            raise RuntimeError(_("the translation's structure does not match the source: %s") % "; ".join(mismatch[:3]))

    def second_engine(self):
        """a second engine checks the translations (--check-with; translation_check.py): engine 1 fixes what it reports"""
        import translation_check
        tl = self.tl
        try:
            info = translation_check.check(self.folder, self.s.lang, self.targets, self.engines, tl["check_with"], tl.get("check_keys"), self.emit,
                                           tl.get("claude_host"), tl.get("hand"))
        except (OSError, ValueError, RuntimeError) as e:
            log("check", repr(e)); info = None
            self.emit({"event": "warning", "code": "check_failed", "detail": str(e)[:300]})
        if info:
            log("check", json.dumps({k: v for k, v in info.items() if k != "items"}, ensure_ascii=False))
            tl["check_info"] = info
            self.check_or_fail()


# ---------------------------------------------------------------------------------------------------------------------
# The page

def audio_kind(tl):
    """the recorded audio this Mac can make: none, mac, microsoft"""
    audio = tl.get("audio", "none")
    if audio in ("mac", "microsoft"):
        need = ["node", "browser"] + (["edge-tts"] if audio == "microsoft" else [])
        missing = [c for c in need if not app_paths.path_of(c)]
        if missing and OPTIONS["window"]:
            raise MissingComponent(missing)            # the window asks, then runs the job again
        if missing:                                    # no window: the reading file is made anyway, with less audio
            notify(str(MissingComponent(missing)))
            audio = "none" if {"node", "browser"} & set(missing) else "mac"
    return audio


def build_command(folder, out, name, langs, tl, old_audio):
    """build_reader.py writes only the HTML with --out-dir; the sources (meta.json, <lang>.md) are copied beside it later (layout "folder").
    Term equivalents only on request and when German is present (--terms). -> (command, recorded audio: none, mac, microsoft)"""
    cmd = [PY, os.path.join(app_paths.READER, "build_reader.py"), folder, "--out-dir", out, "--name", name]
    if not (tl.get("terms") and "de" in langs):
        cmd.append("--no-glossary")
    audio = audio_kind(tl)
    if audio not in ("mac", "microsoft"):
        return cmd, "none"
    cmd += ["--audio"] + (["local"] if audio == "mac" else [])
    for v in tl.get("voices", []):
        cmd += ["--voice", v]
    if tl.get("audio_langs"):                          # recorded audio only for the chosen languages
        cmd += ["--audio-langs", ",".join(tl["audio_langs"])]
    if old_audio:
        cmd += ["--old-audio", old_audio]
    return cmd, audio


def page_settings(langs, tl, tr, cmd, audio):
    """the build settings: build_reader.py writes them into the page (buildinfo), the window shows them when it is given again"""
    settings = {"langs": langs, "engines": tl.get("engines", []), "audio": audio,
                "voices": dict(v.split("=", 1) for v in tl.get("voices", []) if "=" in v),
                "audio_langs": tl.get("audio_langs") or (langs if audio != "none" else []),
                "terms": "--no-glossary" not in cmd, "report": tr.report}
    if tl.get("words_info"):                       # word meanings for the page's word window (word_lists.py)
        settings["words"] = tl["words_info"]
    # the history (data; the page shows only the main translation and its check), then the main check's details
    history = history_add(tl, tr.report, tr.new, tr.engines)
    if history:
        settings["history"] = history
    if tl.get("check_info"):                       # the second engine's check: on the page only on request (Corrections)
        settings["check"] = tl["check_info"]
    if tl.get("structure"):                        # Show the original's structure: How This Page Works names it; a rebuild keeps it
        settings["structure"] = True
    if tl.get("layout"):                           # what the page opens with (build_reader.py "layout"); a rebuild keeps it
        settings["layout"] = tl["layout"]
    if tl.get("previous"):                         # the files it is made from: the page goes on with what the reader made there
        settings["previous"] = tl["previous"]
    if tl.get("level"):                            # the language level: How This Page Works names it; a rebuild keeps it
        settings["level"] = {"level": tl["level"], "mode": tl.get("level_mode") or "translate"}
    return settings


def build_page(cmd, html_path, env, source, emit):
    emit({"event": "progress", "stage": "audio" if "--audio" in cmd else "page"})   # build_reader records the audio first
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=3600, env=env)
    report = next((json.loads(l[13:]) for l in (r.stdout or "").splitlines() if l.startswith("AUDIO_REPORT ")), None)
    if report and report.get("kept"):
        log("audio_kept", source, ",".join(report["kept"]))    # recordings taken over unchanged from the rebuilt page
    if report and report.get("skipped"):           # recorded audio asked for but not made for these languages
        emit({"event": "warning", "code": "audio_skipped", "langs": report["skipped"], "recorded": report.get("recorded", []),
              "detail": _("No recorded audio for: %s (the page reads them with the browser's voice).") % ", ".join(report["skipped"])})
    if r.returncode != 0 or not os.path.isfile(html_path):
        lines = (r.stderr or r.stdout or _("error")).strip().splitlines()
        raise RuntimeError("build_reader.py: " + (lines[-1] if lines else _("error"))[:200])


def deliver(folder, out, name, langs, target):
    """the finished page goes to its place -> (the .html, its folder)"""
    html_name = name + ".html"
    if OPTIONS["layout"] == "file":
        return put_in_place(os.path.join(out, html_name), target, lambda: free_html(target, name) + ".html"), target
    for f in ["meta.json"] + [l + ".md" for l in langs]:
        shutil.copy2(os.path.join(folder, f), os.path.join(out, f))
    out = put_in_place(out, target, lambda: free_name(target, name))
    return os.path.join(out, html_name), out


def make_reading_file(source, target, footer=None, translation=None, emit=lambda e: None, strict=False, old_audio=None, source_at=None):
    """strict (rebuild of a reading file whose text was not fixed by hand): kept languages that no longer match the source
    are an error, not translated again. old_audio: the reading file being rebuilt; its recorded audio is reused where the
    sentence and the voice are unchanged (only new or changed sentences are recorded)"""
    tl = dict(translation or {})                    # this source's own: what its steps write into it (check_info, words_…) is not the next source's
    s = read_source(source, tl, emit)
    targets = [l for l in tl.get("langs", []) if l != s.lang]
    langs = [s.lang] + targets
    s.kept = kept_languages(source, s, targets, tl)
    if tl.get("check_breaks"):
        join_broken_paragraphs(s, tl, emit)
    if tl.get("level") and tl.get("level_mode") == "simplify" and not tl.get("level_done"):   # level_done: a rebuilt page that was simplified already
        simplify_source(s, tl, emit)
    # Built in a temporary folder; only the finished file (layout "folder": the folder with its Markdown and settings) goes into the user's folder, at the end
    target = output_root(source, target or (fallback_folder() if footer else None))
    s.name = (free_html if OPTIONS["layout"] == "file" else free_name)(target, s.name)
    work = own_folder("okuma-out-")
    out = os.path.join(work, s.name)
    os.makedirs(out)
    tmp = own_folder("okuma-")
    try:
        meta = page_meta(s, source, footer, tl, source_at)
        write_meta(tmp, meta)
        write(tmp, s.lang + ".md", s.md)
        env = builder_env()
        tr = Translation(tmp, s, targets, tl, env, emit)
        if targets:
            tr.make(strict)
        if targets and (tl.get("word_meanings") or tl.get("words_prev")):
            from word_lists import WordLists
            WordLists(tmp, s.lang, targets, tl, emit).make()
        cmd, audio = build_command(tmp, out, s.name, langs, tl, old_audio)
        meta["settings"] = page_settings(langs, tl, tr, cmd, audio)
        write_meta(tmp, meta)
        build_page(cmd, os.path.join(out, s.name + ".html"), env, source, emit)
        html_path, folder = deliver(tmp, out, s.name, langs, target)
    except BaseException:                            # also Stop
        if any(files for _path, _folders, files in os.walk(work)):
            trash(work)                              # the page may be finished in it
        else:
            remove_own(work)
        raise
    else:
        remove_own(work)
    finally:
        remove_own(tmp)
    blocks = len([p for p in re.split(r"\n\s*\n", s.md) if p.strip()])
    # result keys are the --json output read by tests and callers
    return {"kaynak": source, "html": html_path, "klasor": folder, "dil": s.lang, "dil_yontemi": s.method, "baslik": s.title,
            "blok": blocks, "kelime": word_count(s.md), "ocr_sayfa": s.ocr_pages, "diller": langs,
            "ceviri": tr.report, **({"ocr_gaps": s.gaps} if s.gaps else {})}
