#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""make_reader.py - turns a file chosen in Finder (.docx .odt .rtf .epub .pptx .pdf .md .txt, a picture) into a reading file (HTML), without an agent.
The Make Reading File service (shortcut Control Option Shift R) and the Bilingual Reader window call it.

  .md / .markdown  text as is; heading levels are fitted to the reading file's structure (table -> list line,
                   numbered list -> separate paragraph, images dropped)
  .txt             paragraphs separated by blank lines; without any blank line every line is a paragraph
  .docx            pandoc to Markdown (headings, lists, tables), then like .md
  .epub .pptx .odt .rtf   document_text, then like .md: a book's chapters by its contents, without cover, contents and index; slides with
                   their titles, lists, tables and speaker notes (document_source.py)
  .pdf             document_text (icerik-cikarma skill): each page's own text; a page without usable text through the text recognition
                   of macOS; lines are joined into paragraphs (a paragraph gap in the layout or a short line after a sentence end
                   ends one, a lone short line = subheading)
  .png .jpg .heic  the same text recognition

The language is detected (macOS NaturalLanguage). The source folder (meta.json + <lang>.md) is prepared in a temporary
directory; build_reader.py of the bilingual-reader skill builds the reading file (called unchanged). With --langs the
text is translated first (translate_doc.py).
Output: <folder of the source file>/<name>/<name>.html + meta.json + <lang>.md; if that folder
is not writable, ~/Downloads/<name>/. An existing folder is never overwritten: <name>-2, <name>-3 ...

Usage:  make_reader.py FILE... [--hedef FOLDER] [--json]
        make_reader.py --metin TEMP_FILE [--hedef FOLDER] [--json]
Selected text: the Make Reading File from Selection service (shortcut Control Option Shift T) writes the selected text
to a temporary file and passes it with --metin; the script reads and deletes it. Name and title come from the first
line; output ~/Downloads/<name>/. PDF: "Save as PDF" on the page.
Messages: in the interface language (--ui-lang de|tr|en; otherwise OKUMA_UI_LANG, then the Bilingual Reader app's own
language setting, then the macOS language); English text in the code, German and Turkish in messages.json.
Environment: OKUMA_SESSIZ=1 (no notification, Finder does not open: the app reports), OKUMA_NO_LOG=1 (no log line; tests), OKUMA_HEDEF=<folder> (like
--hedef), OKUMA_YEDEK=<folder> (tests only: used instead of ~/Downloads when the source folder is not writable),
OKUMA_UI_LANG=de|tr|en (message language when --ui-lang is not given; tests)."""
import base64, json, os, signal, subprocess, sys, time
T_IMPORT = time.time()                             # the log's step times start here (and at OKUMA_T0, the app's start)

import app_paths                                                   # noqa: E402
from document_source import OCR_GAPS, OCR_LINE                     # noqa: E402
from job_options import parse                                      # noqa: E402
from job_sources import clipboard_image, from_web, from_youtube, selected_text   # noqa: E402
from reading_file import make_reading_file                         # noqa: E402
from rebuild_file import is_reading_page, reading_page_in, rebuild   # noqa: E402
from worker_base import LANGS, OPTIONS, QUIET, STOP, Stopped, _, lang_name, log, notify, ui_lang   # noqa: E402


class Events:
    """The job's events: written as NDJSON lines for the window (--events), and the stages' times for the log line"""

    def __init__(self, on):
        self.on, self.marks = on, []                  # marks: (stage, time): the log line says where a job's time went

    def emit(self, e):
        # A Stop that came while Python ran a __del__ (a subprocess.Popen's, during language detection) is printed as
        # "Exception ignored" and lost; the job then made its file anyway (measured). The next step stops it.
        if STOP["seen"] and not STOP["done"] and e.get("event") == "progress":
            raise Stopped(_("stopped"))
        if e.get("event") == "progress" and (not self.marks or self.marks[-1][0] != e.get("stage")):
            self.marks.append((e.get("stage"), time.time()))
        if self.on:
            print(json.dumps(e, ensure_ascii=False), flush=True)

    def steps(self):
        """'start 0.3 · read 0.1 · page 1.2': the app's start of the worker to Python ready, then each stage"""
        t0 = float(os.environ.get("OKUMA_T0") or T_IMPORT)
        out = ["start %.1f" % (T_IMPORT - t0)] if os.environ.get("OKUMA_T0") else []
        points = [("python", T_IMPORT)] + self.marks + [("end", time.time())]
        out += ["%s %.1f" % (a[0], b[1] - a[1]) for a, b in zip(points, points[1:]) if a[0] != "python" or b[1] - a[1] >= 0.05]
        return "steps: " + " · ".join(out)


def stop_on_signal():
    """The window stops the process group (kill -TERM -pgid): child processes (claude, ssh, build_reader) stop too"""
    os.setpgrp()

    def stop(*args):                        # not *_: _ is the message function
        if STOP["seen"]:                    # the second SIGTERM (the group, then the process) must not break the cleanup
            return
        STOP["seen"] = True
        if not STOP["done"]:
            raise Stopped(_("stopped"))
    signal.signal(signal.SIGTERM, stop)


def choose_engines(job):
    """the engines in their order, and the level they work at"""
    tl = job.tl
    tl["engines"] = [tl["engine"]] + [e for e in tl["fallback"].split(",") if e and e != "none" and e != tl["engine"]]
    if tl.get("level"):
        # a level needs an AI engine: Apple translates without one, so it leaves the chain (and with it alone, no level)
        ai = [e for e in tl["engines"] if e != "apple"]
        if ai:
            tl["engines"] = ai
        else:
            tl["level"] = None
            if job.events:
                print(json.dumps({"event": "warning", "code": "level_needs_ai", "detail": "the level needs an AI engine; translated without it"}), flush=True)
        tl.setdefault("level_mode", "translate")
        if tl.get("level") and tl["level_mode"] == "translate":
            os.environ["OKUMA_LEVEL"] = tl["level"]
    if tl.get("structure"):                                 # Show the original's structure (translate_engines.structure_note)
        os.environ["OKUMA_STRUCTURE"] = "1"


def prepare(job, emit):
    """the settings and the environment every source of the job is made with"""
    OPTIONS.update(engines=job.tl["engines"], layout=job.layout, claude_host=job.tl["claude_host"])
    os.environ["PATH"] = app_paths.env_path() + ":" + os.environ.get("PATH", "")   # the skill finds yt-dlp, node too
    os.environ["READER_UI_LANG"] = ui_lang()
    if app_paths.arabic_font():                   # the reading page embeds it instead of Amiri (reader_page.arabic_fonts)
        os.environ["READER_ARABIC_FONT"] = app_paths.arabic_font()
    import translate_engines
    translate_engines.NOTIFY = emit               # a provider's limit (429): the window shows the wait
    OCR_LINE["emit"] = emit                       # text recognition that takes long: the same line


# ---------------------------------------------------------------------------------------------------------------------
# One source of the command line

def kind_of(given, text_mode):
    """-> (kind, the source itself, its name in results, messages and the log). kind: youtube, web, picture (--pano-resim), text (--metin), file"""
    import web_source
    import youtube_source
    if youtube_source.is_youtube(given):
        return "youtube", given.strip(), given.strip()
    web = None if os.path.exists(given) else web_source.is_web(given)
    if web:
        return "web", web, given.strip()
    path = os.path.abspath(given)
    return "picture" if text_mode == "image" else "text" if text_mode else "file", path, path


def page_of_folder(folder):
    """a reading file's folder (folder layout) stands for its reading file"""
    page = reading_page_in(folder)
    if not page:
        raise RuntimeError(_("%s is a folder; choose a file in it, or a reading file (.html)") % os.path.basename(folder))
    return page


def make(kind, source, job, translation, emit):
    """-> the result of its reading file"""
    if kind == "youtube":
        return from_youtube(source, job.target, translation, emit, job.punctuation)
    if kind == "web":
        return from_web(source, job.target, translation, emit, html_file=job.page_html)
    if kind == "picture":
        return clipboard_image(source, job.target, translation, emit)
    if kind == "text":
        return selected_text(source, job.target, translation, emit, job.punctuation)
    if not os.path.exists(source):
        raise RuntimeError(_("file not found: it was moved or deleted; choose it again"))
    if source.lower().endswith((".html", ".htm")) and is_reading_page(source):
        return rebuild(source, job.target, translation, emit)
    return make_reading_file(source, job.target, translation=translation, emit=emit)


def tell_done(r, job, ev):
    log("done", r["source"], r["html"], r["dil"], "%s blocks" % r["blok"], "%s OCR pages" % r["ocr_sayfa"], "%.1f s" % r["sure"], ev.steps())
    if job.events:
        ev.emit({"event": "file_done", "source": r["source"], "html": r["html"], "folder": r["klasor"], "langs": r["diller"],
                 "punctuation": r.get("noktalama"), "seconds": r["sure"], "report": r["ceviri"]})
    elif job.as_json:
        print(json.dumps(r, ensure_ascii=False))
    else:
        print(_("%s  lang=%s (%s) blocks=%d ocr_pages=%d langs=%s") % (
            r["html"], r["dil"], r["dil_yontemi"], r["blok"], r["ocr_sayfa"], ",".join(r["diller"])))


def error_code(error):
    """An engine's error has a code (ai_engines errors.py, engine_messages.py): the window then shows the button to the engines' settings"""
    from translate_engines import EngineError
    return error.code if isinstance(error, EngineError) else ""


def tell_failed(name, error, job, ev):
    log("error", name, " ".join(str(error).split("\n")), ev.steps())
    code = error_code(error)
    for c in getattr(error, "components", []):
        ev.emit({"event": "missing", "component": c})
    if job.events:
        ev.emit({"event": "file_error", "source": name, "detail": str(error), **({"code": code} if code else {})})
    elif job.as_json:
        print(json.dumps({"kaynak": name, "hata": str(error)}, ensure_ascii=False))
    else:
        print(_("ERROR %s: %s") % (name, error))


# ---------------------------------------------------------------------------------------------------------------------
# The job

def run_job(job, translation, ev):
    """every source one after another -> (the results, [(source, error)]); None when the job was stopped"""
    done, failed = [], []
    for given in job.files:
        kind, source, name = kind_of(given, job.text_mode)
        t0 = time.time()
        for left_out in OCR_GAPS.values():
            left_out.clear()
        try:
            STOP["done"] = False
            if STOP["seen"]:                        # it came when the source before was done
                raise Stopped(_("stopped"))
            if kind == "file" and os.path.isdir(source) and not source.lower().endswith(".epub"):      # a book may be a folder (Apple Books)
                source = name = page_of_folder(source)
            r = make(kind, source, job, translation, ev.emit)
            r["sure"] = round(time.time() - t0, 1)
            r["source"] = name = {"picture": _("clipboard image"), "text": _("selected text")}.get(kind, name)
            done.append(r)
            tell_done(r, job, ev)
        except Stopped:
            # the cleanup is done; a second SIGTERM that comes while Python ends would find no handler and change the exit code to -15
            signal.signal(signal.SIGTERM, signal.SIG_IGN)
            log("stopped", name)
            ev.emit({"event": "stopped", "source": name})
            return None
        except Exception as e:
            failed.append((name, e))
            tell_failed(name, e, job, ev)
    return done, failed


def notify_end(done, failed):
    """no app to hand the results to (an agent's Mac with the skill only): a notification; nothing opens by itself"""
    if failed:
        notify("; ".join("%s: %s" % (os.path.basename(k), e) for k, e in failed)[:200], _("%s: failed") % _("Make reading file"))
    if done:
        notify(_("%d reading files ready%s.") % (len(done), _(", %d errors") % len(failed) if failed else "")
               if len(done) > 1 else _("%s is ready (%s).") % (os.path.basename(done[0]["html"]), lang_name(done[0]["dil"])))


def main(argv):
    """Exit code: 0 all made, 1 at least one failed, 2 nothing to do (no file, an unknown language), 143 stopped"""
    job = parse(argv)
    if job.help or not job.files:
        print(__doc__)
        return 0 if job.help else 2
    if job.target:
        os.makedirs(job.target, exist_ok=True)
    tl = job.tl
    unknown = [l for l in tl["langs"] if l not in LANGS]
    if unknown:
        print(_("ERROR unknown language: %s (%s)") % (",".join(unknown), " ".join(LANGS)))
        return 2
    choose_engines(job)
    # a chosen source language counts also without translation (the window always sends it)
    translation = tl if tl["langs"] or tl["audio"] != "none" or tl["terms"] or any(tl.get(k) for k in ("source_lang", "source_info", "level")) else None
    STOP.update(seen=False, done=False)
    ev = Events(job.events)
    prepare(job, ev.emit)
    if job.events:
        stop_on_signal()
    ended = run_job(job, translation, ev)
    if ended is None:
        return 143
    done, failed = ended
    STOP["done"] = True                             # every source has ended: a Stop has nothing left to stop
    if job.events:
        signal.signal(signal.SIGTERM, signal.SIG_IGN)   # nor does it change the exit code while Python ends
    # the job's one end: the app takes its final state from this (or from the exit code), not from a file's event
    ev.emit({"event": "finished", "ok": len(done), "failed": len(failed)})
    if (done or failed) and not QUIET and not hand_to_app(done, failed):
        notify_end(done, failed)
    return 1 if failed else 0


def hand_to_app(done, failed):
    """A job run from the command line (~/.local/bin, agents) ends like a job of the app: the result goes to the app's job
    list (Ready with Open and Show in Finder, or Failed with Open Log; Close), the user chooses; nothing opens by itself.
    open -g bilingual-reader://finished?d=… starts or reaches the app in the background without taking the focus.
    False if no app takes the URL (not installed): the caller notifies instead."""
    d = {"results": [{"source": r["source"], "html": r["html"], "folder": r["klasor"], "langs": ",".join(r["diller"])} for r in done],
         "errors": [{"source": k, "detail": str(e)[:500], "code": error_code(e)} for k, e in failed]}
    url = "bilingual-reader://finished?d=" + base64.urlsafe_b64encode(json.dumps(d, ensure_ascii=False).encode()).decode()
    if os.environ.get("OKUMA_HANDOFF_FILE"):          # tests: the URL is written, no app is reached
        with open(os.environ["OKUMA_HANDOFF_FILE"], "w") as f:
            f.write(url)
        return True
    return subprocess.run(["/usr/bin/open", "-g", url], capture_output=True).returncode == 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
