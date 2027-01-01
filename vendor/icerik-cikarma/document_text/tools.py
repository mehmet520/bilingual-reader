"""tools.py - the programs this package runs (Poppler, pandoc, textutil, ocr), where they are, and running them.

A tool started from Finder has a short PATH, so Homebrew's folders are looked at by themselves. A program with its own copies says where they are:
configure(find=function(name) -> path or None)."""
import os
import shutil
import subprocess

from .errors import DocumentError, MissingTool

FOLDERS = ("/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin")
HERE = os.path.dirname(os.path.abspath(__file__))
_find = None


def configure(find=None):
    """find(name) -> the path of a program or None; it is asked every time and decides alone. None: the usual places again"""
    global _find
    _find = find


def tool(name):
    """The path of a program, or None. ocr: beside this package (the icerik-cikarma skill's scripts/)"""
    if _find is not None:
        path = _find(name)
        return path if path and os.access(path, os.X_OK) else None
    if name == "ocr":
        path = os.path.join(os.path.dirname(HERE), "ocr")
        return path if os.access(path, os.X_OK) else None
    for folder in FOLDERS:
        path = os.path.join(folder, name)
        if os.access(path, os.X_OK):
            return path
    return shutil.which(name)


def need(name):
    path = tool(name)
    if not path:
        raise MissingTool([name])
    return path


class Failed(DocumentError):
    """A program ended with an error. Its last line is the message; error: all it said"""
    code = "tool_failed"

    def __init__(self, name, error):
        self.error = error or ""
        lines = self.error.strip().splitlines()
        super().__init__("%s: %s" % (name, (lines[-1] if lines else "error")[:200]))


def run(command, timeout=600):
    """-> what the program printed (UTF-8; a wrong byte becomes U+FFFD)"""
    try:
        r = subprocess.run(command, capture_output=True, timeout=timeout, stdin=subprocess.DEVNULL)
    except subprocess.TimeoutExpired:
        raise Failed(os.path.basename(command[0]), "no answer within %d seconds" % timeout)
    if r.returncode != 0:
        raise Failed(os.path.basename(command[0]), (r.stderr or r.stdout).decode("utf-8", "replace"))
    return r.stdout.decode("utf-8", "replace")
