"""image_source.py - the text of a picture: `ocr` of the icerik-cikarma skill (Apple Vision), its lines and paragraphs, and what it could not
read (OCR_GAPS, told at the end of the reading step)."""
import json, os, re, subprocess, sys

import app_paths
from worker_base import _, log, notify

OCR = app_paths.OCR                               # shared reader: line reading, Arabic when needed, --json


class Unread(RuntimeError):
    """macOS's text recognition gave no answer for a picture. It happens while macOS prepares its recognition model, for minutes and in every
    program at once (measured 31.12.2026); `ocr` tries again for as long as it is told, then ends with code 3."""


OCR_WAIT = 540                                              # seconds `ocr` tries one picture (measured: up to 400 s until it answered)
UNREAD = "macOS text recognition gave no answer for this file. Try again in a few minutes."
# what the text recognition left out of the file being read (page numbers; 0: an image): pages, incomplete pages, pictures on pages with text
OCR_GAPS = {"pages": [], "partial": [], "pictures": []}
GAP_TEXTS = {"pages": "Missing from the reading file: page %s. macOS text recognition gave no answer; make the file again in a few minutes.",
             "partial": "Some lines may be missing (page %s). Compare the reading file with the original.",
             "pictures": "The text in the pictures of page %s could not be read; the page's own text is complete."}


def tell_gaps(name, emit):
    """what is missing is told: to the app (a warning of the job), on the command line and as a notification"""
    for kind, pages in OCR_GAPS.items():
        if pages:
            emit({"event": "warning", "code": "ocr_" + kind, "pages": [p for p in pages if p]})
            text = name + ": " + (_(GAP_TEXTS[kind]) % ", ".join(str(p or 1) for p in pages))
            print(text, file=sys.stderr)
            if "--events" not in sys.argv:
                notify(text)


OCR_SLOW = float(os.environ.get("OKUMA_OCR_SLOW") or 10)    # seconds one picture may take before the window says why it takes long
OCR_LINE = {"emit": None, "shown": False}                   # the event writer (make_reader.py) and whether the window shows that line now


def read_picture(path, wait):
    """`ocr --json` on one picture -> (exit code, stdout, stderr). Longer than OCR_SLOW: a "waiting" event, once; the next picture that is read quickly takes the
    line away (a "progress" event), so it stays through slow pages in a row, and every later step does. Stop ends the program."""
    p = subprocess.Popen([OCR, "--json", "--sure", str(wait), path], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    emit = OCR_LINE["emit"] or (lambda e: None)
    try:
        try:
            out, err = p.communicate(timeout=OCR_SLOW)
        except subprocess.TimeoutExpired:
            if not OCR_LINE["shown"]:
                OCR_LINE["shown"] = True
                emit({"event": "waiting", "reason": "ocr"})
            out, err = p.communicate(timeout=wait + 60 - OCR_SLOW)
        else:
            if OCR_LINE["shown"]:
                OCR_LINE["shown"] = False
                emit({"event": "progress", "stage": "read"})
    finally:
        if p.poll() is None:                               # Stop, or no answer in time
            p.kill()
            p.wait()
    return p.returncode, out, err


def image_ocr(path, page=0):
    """Lines of an image (icerik-cikarma `ocr --json`): {"t","x","y","w","h","c","arabic"}, boxes in pixels, top left.
    Unread when the text recognition gave no answer; after one such picture the next ones wait a minute at most."""
    if not os.access(OCR, os.X_OK):
        raise RuntimeError(_("image reader not found (%s)") % OCR)
    wait = 60 if (OCR_GAPS["pages"] or OCR_GAPS["pictures"]) and "OCR_TEST" not in os.environ else OCR_WAIT
    try:
        code, out, err = read_picture(path, wait)
    except subprocess.TimeoutExpired:
        raise Unread(_(UNREAD))
    if code == 3:
        log("ocr", os.path.basename(path), err.strip()[-200:])
        raise Unread(_(UNREAD))
    try:
        d = json.loads(out)
    except ValueError:
        raise RuntimeError(_("the image could not be read: %s") % (err or out)[-200:])
    one = (d.get("pages") or [{}])[0]
    if one.get("missing") and page is not None:
        OCR_GAPS["partial"].append(page)
    return one.get("lines", [])


def image_lines(path, page=0):
    """Lines of a scanned page, top to bottom (a low-confidence Latin line is dropped: signature, stamp)."""
    return [s["t"].strip() for s in image_ocr(path, page) if s["arabic"] or s.get("c", 1) >= 0.5]


def image_paragraphs(path):
    """Text in an image (`ocr`: Apple Vision, Latin languages and Arabic in separate passes). Lines top to bottom; a new
    paragraph starts when the gap is larger than 0.9 line heights, when the size changes clearly (heading) or when the
    script (Arabic/Latin) changes. Hyphenation at line end (Ver- / wendung) is joined."""
    lines = image_ocr(path)
    if not lines:
        return []
    height = sorted(s["h"] for s in lines)[len(lines) // 2]
    paras, cur, prev = [], "", None
    for s in lines:
        m = s["t"].strip()
        new = (prev is None or s["arabic"] != prev["arabic"] or s["y"] - (prev["y"] + prev["h"]) > 0.9 * height
               or s["y"] < prev["y"] - 0.5 * height                                # jumped up: new column or block
               or (s["h"] > 1.35 * height) != (prev["h"] > 1.35 * height))         # a heading (larger than median) starts or ends
        if new:
            if cur:
                paras.append(cur)
            cur = m
        elif re.search(r"\w-$", cur) and m[:1].islower():
            cur = cur[:-1] + m
        else:
            cur += " " + m
        prev = s
    if cur:
        paras.append(cur)
    return paras


def image_md(path):
    paras = image_paragraphs(path)
    # # and ``` in plain text are not markup (as in txt_md)
    out = ["​" + q if re.match(r"^(#{1,6}\s|```)", q) else q for q in paras]
    return "\n\n".join(out) + "\n", None


def is_arabic(s):
    h = [c for c in s if c.isalpha()]
    return bool(h) and sum(1 for c in h if "؀" <= c <= "ۿ" or "ﭐ" <= c <= "﻿") * 2 > len(h)
