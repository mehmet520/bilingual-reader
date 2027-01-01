"""recognition.py - the text recognition of macOS (Apple Vision) through the `ocr` program beside this package: pages as they are read, and the truth about
pages that were not.

macOS may prepare its recognition model for minutes and answers no program meanwhile (measured: 199, 201 and about 400 s). `ocr` tries again for as long as it is
told (wait) and then says so; that is never taken for an empty page. What this file adds: the caller hears of a long wait ("waiting"), three pages in a row without
an answer end the waiting for the rest, and when the recognition answers again the missing pages are tried once more."""
import json
import os
import queue
import subprocess
import tempfile
import threading
import time

from .errors import Damaged, NeedsPassword
from .tools import need, tool

WAIT = 540                              # seconds one page is tried at most; after a page without an answer the next ones get 60 (ocr.swift)
SLOW = 10                               # seconds without a page before "waiting" is said
SILENT = 3                              # pages in a row without an answer: the rest is not tried
LANGUAGES = ("tr-TR", "de-DE", "en-US", "es-ES", "nl-NL")      # Arabic is read by itself when it is there


AHEAD = 6                               # pages drawn before they are read


class Drawn:
    """The pages of a PDF as pictures in a folder, <number>.jpg, drawn by Poppler while `ocr` reads the ones before: 300 dpi (at 150 dpi small Arabic lines were not
    seen), JPEG (0.31 s a page, PNG 3.0 s, the lines read were the same). Poppler, not ocr itself: of 12 scans one lost a fifth of its words when macOS drew it (README, 7)"""
    def __init__(self, path, numbers):
        self.folder = tempfile.TemporaryDirectory(prefix="document-text-")
        self.path, self.numbers, self.stop, self.running = path, numbers, False, None
        self.room = threading.Semaphore(AHEAD)
        self.thread = threading.Thread(target=self.draw, daemon=True)
        self.thread.start()

    def draw(self):
        for n in self.numbers:
            self.room.acquire()
            if self.stop:
                return
            name = os.path.join(self.folder.name, "new-%d" % n)
            try:
                self.running = subprocess.Popen([tool("pdftoppm"), "-r", "300", "-f", str(n), "-l", str(n), "-singlefile", "-jpeg", "-jpegopt", "quality=92", self.path, name],
                                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL)
                self.running.wait()
                if not self.stop:                          # also an empty file, for a page that can not be drawn: ocr says so and goes on
                    os.rename(name + ".jpg", os.path.join(self.folder.name, "%d.jpg" % n)) if os.path.exists(name + ".jpg") \
                        else open(os.path.join(self.folder.name, "%d.jpg" % n), "wb").close()
            except OSError:
                return

    def read(self, n):
        try:
            os.remove(os.path.join(self.folder.name, "%d.jpg" % n))
        except OSError:
            pass
        self.room.release()

    def close(self):
        self.stop = True
        self.room.release()
        if self.running is not None and self.running.poll() is None:
            self.running.kill()
        self.thread.join(timeout=10)
        self.folder.cleanup()


class Teller:
    """progress events. "waiting" once, until a page comes quickly again: slow pages in a row do not make the line blink"""
    def __init__(self, progress=None, slow=None):
        self.progress = progress or (lambda event: None)
        self.slow = SLOW if slow is None else slow
        self.waiting = False

    def say(self, **event):
        self.progress(event)

    def wait(self):
        if not self.waiting:
            self.waiting = True
            self.say(stage="waiting")

    def came(self, quickly):
        if self.waiting and quickly:
            self.waiting = False
            self.say(stage="reading")


def recognise(path, numbers=None, teller=None, wait=WAIT, words=False, languages=None, pdf=False):
    """Yields ocr's record of each page: {"page", "width", "height", "lines": [{"t", "x", "y", "w", "h", "c", "arabic"}], "missing"} or {"page", "error"}.
    numbers: the pages (None: all); pdf: the file is a PDF and these pages are drawn by Poppler if it is there. Closing the generator ends the program."""
    teller = teller or Teller()
    command = [need("ocr"), "--stream", "--sure", str(wait), "--pages", ",".join(map(str, numbers)) if numbers else "1-999999"]
    if words:
        command.append("--words")
    if languages and tuple(languages) != LANGUAGES:
        command += ["--langs", ",".join(languages)]
    drawn = Drawn(path, numbers) if pdf and numbers and tool("pdftoppm") else None
    p = subprocess.Popen(command + [drawn.folder.name if drawn else path], stdout=subprocess.PIPE, stderr=subprocess.PIPE, stdin=subprocess.DEVNULL)
    lines, said = queue.Queue(), []

    def read_out():
        for line in p.stdout:
            lines.put(line)
        lines.put(None)
    readers = [threading.Thread(target=read_out, daemon=True), threading.Thread(target=lambda: said.append(p.stderr.read()), daemon=True)]
    for t in readers:
        t.start()
    left = list(numbers or [])
    silent = 0
    try:
        began = time.monotonic()
        while True:
            try:
                line = lines.get(timeout=max(0.05, teller.slow - (time.monotonic() - began)) if not teller.waiting else wait + 60)
            except queue.Empty:
                if teller.waiting:                     # longer than ocr itself would try: it hangs
                    break
                teller.wait()
                continue
            if line is None:
                break
            try:
                record = json.loads(line)
            except ValueError:                         # "ERR: ..."
                said.append(line)
                continue
            if "count" in record:
                left = left or list(range(1, record["count"] + 1))
                continue
            teller.came(time.monotonic() - began <= teller.slow)
            began = time.monotonic()
            if drawn:
                drawn.read(record["page"])
            if record["page"] in left:
                left.remove(record["page"])
            yield record
            silent = silent + 1 if record.get("error") else 0
            if silent >= SILENT and left:
                break
        if p.poll() is None and not left:
            p.wait(timeout=10)
        if p.returncode == 2:
            raise NeedsPassword("the PDF needs a password")
        if p.returncode == 1:
            raise Damaged("the picture or PDF can not be opened")
        for n in left:                                 # ended, killed or not tried
            yield {"page": n, "error": "no answer", "lines": []}
    finally:
        if p.poll() is None:
            p.kill()
        p.wait()
        for t in readers:
            t.join(timeout=5)
        p.stdout.close()
        p.stderr.close()
        if drawn:
            drawn.close()


def recognise_all(path, numbers=None, **options):
    """recognise(), and the pages without an answer once more at the end if others were read. -> {page number: record}"""
    found = {r["page"]: r for r in recognise(path, numbers, **options)}
    again = [n for n, r in found.items() if r.get("error")]
    if again and len(again) < len(found):
        options["wait"] = min(options.get("wait") or WAIT, 60)
        for r in recognise(path, again, **options):
            if not r.get("error"):
                found[r["page"]] = r
    return found


def sure(line):
    """A Latin line of low confidence is usually a signature or a stamp ("petunapts", 0.30)"""
    return line["arabic"] or line.get("c", 1) >= 0.5


def confidence(lines):
    """of a page: the lines' confidence by their length"""
    n = sum(len(s["t"]) for s in lines)
    return round(sum(s.get("c", 1) * len(s["t"]) for s in lines) / n, 2) if n else None


def boxes(record):
    """ocr's pixels -> parts of the page's size"""
    w, h = record.get("width") or 1, record.get("height") or 1

    def box(b):
        return {"text": b["t"], "x": b["x"] / w, "y": b["y"] / h, "w": b["w"] / w, "h": b["h"] / h}
    return [dict(box(s), confidence=round(s.get("c", 1), 2), arabic=s["arabic"], **({"words": [box(x) for x in s["words"]]} if s.get("words") else {}))
            for s in record.get("lines", [])]
