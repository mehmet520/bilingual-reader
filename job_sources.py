"""job_sources.py - sources that are no file of the user: selected text, a picture from the clipboard, a YouTube link, a web page. Each is written into a
temporary file with the name of its title and built like any other source (reading_file.make_reading_file)."""
import contextlib, os, re, sys, time

import app_paths
from image_source import image_paragraphs
from reading_file import make_reading_file
from text_source import read_text
from worker_base import LANGS, OPTIONS, MissingComponent, Stopped, _, log, own_folder, remove_handed, remove_own, trash


@contextlib.contextmanager
def work_folder(prefix, handed=None):
    """A temporary folder for the source's file. handed: the temporary file the app wrote for this job; it is deleted with the folder after a job that succeeded,
    after one that failed it goes to the Trash (the text may be nowhere else)"""
    folder = own_folder(prefix)
    try:
        yield folder
    except BaseException:
        if handed and os.path.exists(handed):
            trash(handed)
        raise
    else:
        if handed:
            remove_handed(handed)
    finally:
        remove_own(folder)


def text_name(text):
    """Name of a selected text: the first non-empty line, at most 60 characters, not cut inside a word; characters that
    cannot be in a file name are dropped."""
    first = next((s.strip() for s in text.splitlines() if s.strip()), "")
    first = re.sub(r"[/\\:*?\"<>|\x00-\x1f]+", " ", first).strip(" .-#")
    if len(first) > 60:
        first = first[:60].rsplit(" ", 1)[0] if " " in first[:60] else first[:60]
    return re.sub(r"\s+", " ", first).strip() or _("Selected text")


def selected_text(temp, target, translation=None, emit=lambda e: None, punctuation=True):
    """Turns the selected text in the Quick Action's temporary file into a reading file as <first line>.txt; the temporary
    file never stays (work_folder)."""
    with work_folder("okuma-metin-", handed=temp) as tmp:
        text = read_text(temp) if os.path.isfile(temp) else ""
        if not text.strip():
            raise RuntimeError(_("the selected text is empty"))
        import youtube_source
        if youtube_source.is_youtube(text):                 # a selected or copied YouTube link
            return from_youtube(text.strip(), target, translation, emit, punctuation)
        import web_source
        if web_source.is_web(text):                         # a selected or copied link to a web page
            return from_web(web_source.is_web(text), target, translation, emit)
        source = os.path.join(tmp, text_name(text) + ".txt")
        with open(source, "w", encoding="utf-8") as f:
            f.write(text)
        return make_reading_file(source, target, footer="Source: selected text, %s" % time.strftime("%d.%m.%Y"),
                                 translation=translation, emit=emit)


def clipboard_image(temp, target, translation=None, emit=lambda e: None):
    """Image from the clipboard (the window passes a temporary PNG): its text is read, the name comes from the first
    line; the temporary file never stays (work_folder)."""
    with work_folder("okuma-pano-", handed=temp) as tmp:
        paras = image_paragraphs(temp) if os.path.isfile(temp) else []
        if not paras:
            raise RuntimeError(_("no text to read in the clipboard image"))
        source = os.path.join(tmp, text_name(paras[0]) + ".txt")
        with open(source, "w", encoding="utf-8") as f:
            f.write("\n\n".join(paras) + "\n")
        return make_reading_file(source, target, footer="Source: clipboard image, %s" % time.strftime("%d.%m.%Y"),
                                 translation=translation, emit=emit)


def provider_name(engine):
    """ "api:gemini" -> "Gemini" (the provider's name in api_presets.json)"""
    import translate_engines
    return translate_engines.PRESETS.get(engine[4:], {}).get("name", engine) if engine.startswith("api:") else engine


def from_youtube(url, target, translation=None, emit=lambda e: None, punctuation=True):
    """YouTube link: captions come from youtube_source.py; for automatic captions with punctuation on, punctuate.py
    first fixes the punctuation (words do not change), then the reading file is built as usual. Output
    ~/Downloads/<title>/ (or --hedef)."""
    import youtube_source as Y
    import punctuate as P
    emit({"event": "progress", "stage": "captions"})
    if not app_paths.path_of("yt-dlp"):
        raise MissingComponent(["yt-dlp"])
    app_paths.use_ytdlp()
    try:
        v = Y.fetch(url, (translation or {}).get("source_lang"))
    except Stopped:
        raise
    except BaseException as e:                              # fetch_youtube/yt-dlp can also leave with sys.exit
        raise RuntimeError("YouTube: %s" % (str(e).strip()[-300:] or type(e).__name__))
    if v["lang"] not in LANGS:
        raise RuntimeError(_("the video's language is %s; reading files work with %s") % (v["lang"], " ".join(LANGS)))
    paras, punct = v["paras"], None
    if v["auto"]:                                           # marks in automatic captions: [müzik], [Musik], [Applause]
        paras = [q for q in (re.sub(r"\s*\[[^\]\n]{1,30}\]\s*", " ", x).strip() for x in paras) if q]
    if v["auto"] and punctuation:
        paras, punct = P.punctuate(paras, v["lang"], (translation or {}).get("engine", "apple"), emit,
                                   claude_host=(translation or {}).get("claude_host"))
        if not punct["engine"] and punct["failed"]:
            emit({"event": "warning", "code": "punctuation_skipped", "detail": "; ".join(punct["failed"])})
    with work_folder("okuma-yt-") as tmp:
        source = os.path.join(tmp, text_name(v["title"]) + ".md")
        with open(source, "w", encoding="utf-8") as f:
            f.write("# %s\n\n%s\n" % (v["title"].replace("#", "").strip(), "\n\n".join(paras)))
        kind = "automatic subtitles" if v["auto"] else "subtitles by the uploader"
        if punct and punct["engine"]:
            n = punct["engine"]
            kind += ", punctuation: %s" % ({"apple": "Apple Intelligence", "claude": "Claude", "groq": "Groq", "openai": "API"}.get(n)
                                           or provider_name(n))
        footer = "YouTube: %s · %s" % (", ".join(x for x in (v["channel"], v["date"], v["url"]) if x), kind)
        cv = dict(translation) if translation else None
        if cv is not None and not cv.get("source_lang"):
            cv["source_lang"] = v["lang"]
        r = make_reading_file(source, target, footer=footer, translation=cv, emit=emit)
        r["noktalama"] = punct
        return r


def web_tab(W, url):
    """--tabs: the link's page from an open tab of a running browser (browser_page.find: every window and tab of Safari,
    Edge and Chrome; no browser is started, no tab is switched): the user's session, the page as JavaScript built it.
    None when no tab shows the page or its text is too short (the reason goes to the log): the caller downloads it."""
    import browser_page
    tmp = own_folder("okuma-tab-")
    try:
        f = browser_page.find(url, os.path.join(tmp, "page.html"))
        if not f.get("file"):
            log("web tab", "not found", url, "; ".join(f.get("reasons", [])))
            return None
        with open(f["file"], "rb") as h:
            v = W.extract(h.read(), url)
        log("web tab", f["browser"], url)
        return v
    except W.TooShort as e:
        log("web tab", "too short (%d words)" % e.args[0], url)
        return None
    finally:
        remove_own(tmp)


def web_clean(W, v, url, translation, emit):
    """What the cleaning removed goes to the log and to the window (progress "read" with "removed": crumbs, "containers":
    banner and dialog containers, "ai_removed": paragraphs a language model removed). --clean-web: the engines are asked
    which paragraphs are not the article (web_source.ai_clean); a failure changes nothing (warning web_clean_failed)."""
    crumbs, boxes, ai = v.get("dropped") or [], v.get("containers") or [], []
    if boxes:
        log("web cleaned", url, "containers: " + " | ".join(boxes)[:2000])
    if crumbs:
        log("web cleaned", url, "crumbs: " + " | ".join(x.replace("\n", " / ")[:80] for x in crumbs)[:2000])
    if OPTIONS.get("clean_web"):
        v["markdown"], ai, rep = W.ai_clean(v["markdown"], v["title"], (translation or {}).get("engines") or OPTIONS["engines"] or [], emit,
                                            (translation or {}).get("claude_host") or OPTIONS.get("claude_host"))
        log("web cleaned (AI)", url, rep["engine"] or "none", "%d paragraphs" % len(ai),
            " | ".join(x.replace("\n", " / ")[:80] for x in ai)[:2000], "; ".join(rep["failed"])[:500])
        v["words"] = W.count(v["markdown"])
    if crumbs or boxes or ai:
        emit({"event": "progress", "stage": "read", "removed": len(crumbs), "containers": len(boxes), "ai_removed": len(ai)})


def from_web(url, target, translation=None, emit=lambda e: None, html_file=None):
    """A web page: its main text (web_source.py, trafilatura) with title and headings; author, date, site and URL are its
    source details (make_reading_file: none, at the top or at the end).
    Output ~/Downloads/<title>.html (or --hedef). html_file: the page as the browser shows it (browser_page.py, the
    user's session; --page-html), else the app downloads it without a session. Too little text: an error that says what
    to do (a downloaded page: open it in the browser and press the shortcut there; the browser's page: select the text)."""
    import web_source as W
    emit({"event": "progress", "stage": "read"})
    d = app_paths.module_dir("trafilatura")
    if d is None:
        raise MissingComponent(["trafilatura"])
    if d and d not in sys.path:
        sys.path.insert(0, d)
    try:
        v = None
        try:
            v = W.msn(url)                                     # MSN: the browser's page has no text either (JavaScript)
        except (OSError, ValueError) as e:
            log("msn", repr(e))
        if v is None and html_file:
            with open(html_file, "rb") as f:
                v = W.extract(f.read(), url)
        elif v is None:
            v = web_tab(W, url) if OPTIONS.get("tabs") else None
            if v is None:
                v = W.fetch(url)
    except W.TooShort as e:
        if html_file:
            raise RuntimeError(_("the page in the browser has only %d words of main text. Select the text you want in the browser and press ⌃ ⌥ ⇧ T.") % e.args[0])
        raise RuntimeError(_("the web page gave only %d words: the site shows apps and readers without a subscription only a teaser, or builds its text with JavaScript. Open the page in Safari, Edge or Chrome, where your tab has your login and the whole text, and press ⌃ ⌥ ⇧ T there with nothing selected.") % e.args[0])
    except W.Refused as e:
        if e.args[0] == 429:                               # a rate limit: the site answers again later
            raise RuntimeError(_("the site is not answering for now because it got too many requests in a short time (HTTP 429). Try again in a few minutes, or open the page in the browser and press ⌃ ⌥ ⇧ T."))
        raise RuntimeError(_("the website refuses apps and lets only browsers in (HTTP %d). Open the page in Safari, Edge or Chrome, where your tab is let in and has your login, and press ⌃ ⌥ ⇧ T there with nothing selected.") % e.args[0])
    except (OSError, ValueError) as e:
        raise RuntimeError(_("the web page could not be read: %s") % str(e)[-200:])
    web_clean(W, v, url, translation, emit)
    title = v["title"] or urllib_host(url)
    body = v["markdown"]
    first = re.match(r"#+\s+(.*)\n", body)
    if first and first.group(1).strip() == title:              # the page's own heading repeats the title
        body = body[first.end():].lstrip()
    with work_folder("okuma-web-", handed=html_file) as tmp:
        source = os.path.join(tmp, text_name(title) + ".md")
        with open(source, "w", encoding="utf-8") as f:
            f.write("# %s\n\n%s\n" % (title.replace("#", "").strip(), body))
        footer = "Web: %s" % ", ".join(x for x in (v["author"], v["date"], v["site"] if v["site"] != v["author"] else "", url) if x)
        return make_reading_file(source, target, footer=footer, translation=translation, emit=emit)


def urllib_host(url):
    import urllib.parse
    return urllib.parse.urlparse(url).netloc or url
