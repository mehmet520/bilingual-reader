#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""youtube_source.py - a YouTube link as the source of a reading file.

  youtube_source.py info URL     -> JSON for the window: title, duration, lang, captions (manual | auto | none), key
  fetch(url, lang=None)          -> (title, paragraphs, info dict) for make_reader.py

Both use the bilingual-reader skill: fetch_youtube.py finds or installs yt-dlp, prepare_source.py turns the VTT
captions into paragraphs. Caption choice is the skill's: captions written by the uploader in the video's language,
else the automatic captions in the original language (<lang>-orig), else the automatic captions.
"""
import json, os, re, sys, tempfile, pathlib

HOME = os.path.expanduser("~")
import app_paths  # noqa: E402
sys.path.insert(0, app_paths.READER)

LANGS = ("de", "tr", "en", "es", "nl", "ar")
URL = re.compile(r"^\s*(https?://)?(www\.|m\.|music\.)?(youtube\.com/(watch\?\S*v=|shorts/|live/|embed/)|youtu\.be/)[\w-]{6,}\S*\s*$")


def is_youtube(text):
    return bool(text) and len(text) < 400 and bool(URL.match(text))


def _(text):
    """A message in the interface language (READER_UI_LANG, set by make_reader.py); German and Turkish in messages.json"""
    try:
        m = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "messages.json"), encoding="utf-8"))
    except (OSError, ValueError):
        return text
    return (m.get(text) or {}).get((os.environ.get("READER_UI_LANG") or "en")[:2], text)


def _info(url):
    import fetch_youtube as F
    return json.loads(F.ytdlp("--skip-download", "--dump-single-json", url.strip()))


def pick(info, lang=None):
    """(lang, caption key, is_auto) or (lang, None, None) when the video has no captions in that language."""
    lang = (lang or info.get("language") or "en")[:2]
    subs, auto = info.get("subtitles") or {}, info.get("automatic_captions") or {}
    p = next(((k, False) for k in subs if k.split("-")[0] == lang and k != "live_chat"), None) \
        or next(((k, True) for k in (f"{lang}-orig", lang) if k in auto), None)
    return (lang,) + (p or (None, None))


def info(url):
    i = _info(url)
    lang, key, is_auto = pick(i)
    return {"title": i.get("title") or i.get("id"), "duration": i.get("duration_string") or "", "seconds": i.get("duration"),
            "channel": (i.get("channel") or "").strip(), "lang": lang, "supported": lang in LANGS,
            "captions": "none" if key is None else ("auto" if is_auto else "manual"), "key": key,
            "url": i.get("webpage_url") or url.strip()}


def fetch(url, lang=None):
    """Captions as paragraphs. Raises RuntimeError with a short reason."""
    import fetch_youtube as F
    from prepare_source import cues, paragraphs_from_cues
    i = _info(url)
    lang, key, is_auto = pick(i, lang)
    if key is None:
        raise RuntimeError(_("this video has no %s captions") % lang)
    with tempfile.TemporaryDirectory() as td:
        F.ytdlp("--skip-download", "--write-auto-subs" if is_auto else "--write-subs", "--sub-langs", key,
                "--sub-format", "vtt", "-o", f"{td}/sub", url.strip())
        vtt = next(pathlib.Path(td).glob("sub*.vtt")).read_text()
    paras = paragraphs_from_cues(cues(vtt))
    d = i.get("upload_date") or ""
    return {"title": i.get("title") or i.get("id"), "lang": lang, "auto": is_auto, "paras": paras,
            "url": i.get("webpage_url") or url.strip(), "channel": (i.get("channel") or "").strip(),
            "date": f"{d[6:8]}.{d[4:6]}.{d[:4]}" if len(d) == 8 else ""}


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "info":
        if not app_paths.path_of("yt-dlp"):              # the window asks for it (Components); never installed silently
            print(json.dumps({"error": "yt-dlp is missing", "missing": "yt-dlp"}))
            sys.exit(1)
        if app_paths.module_dir("yt_dlp"):
            sys.path.insert(0, app_paths.module_dir("yt_dlp"))
        try:
            print(json.dumps(info(sys.argv[2]), ensure_ascii=False))
        except BaseException as e:                        # yt-dlp exits with SystemExit on errors
            print(json.dumps({"error": str(e)[-300:] or type(e).__name__}, ensure_ascii=False))
            sys.exit(1)
    else:
        print(__doc__); sys.exit(2)
