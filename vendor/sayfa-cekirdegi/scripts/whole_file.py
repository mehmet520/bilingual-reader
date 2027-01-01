"""whole_file.py - an output file is written whole or not at all: a build that fails, meets a full disk or is stopped leaves the file of the last run as it was.
  write_whole(path, text)           the text takes the place of the file in one step
  with whole(path) as tmp: ...      for a file another program writes (a PDF printed by Chrome, a copy): it writes to `tmp`, which takes the place of `path` at the end
  stoppable()                       once at the start of a script: SIGTERM and SIGHUP end it the way an error does, so that nothing stays beside the file
No module or tool of its own is needed: sys.path.insert(0, "<skills>/sayfa-cekirdegi/scripts"); from whole_file import write_whole"""
import contextlib
import os
import signal
import sys
import tempfile


@contextlib.contextmanager
def whole(path):
    """Gives the name of an empty temporary file beside `path`; when the block ends, that file takes the place of `path` in one step. After an error, a full disk or
    a stop (Ctrl-C; SIGTERM with stoppable()) `path` is as it was and the temporary file is gone. A symbolic link stays one, and the file keeps its rights."""
    path, tmp = os.path.realpath(path), None
    try:
        fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path), prefix=".", suffix=".part")
        os.close(fd)
        yield tmp
        fd = os.open(tmp, os.O_RDONLY)
        os.fsync(fd)
        os.close(fd)
        if os.path.exists(path):
            os.chmod(tmp, os.stat(path).st_mode & 0o7777)
        else:  # mkstemp makes a file only its owner can read: a new file gets the rights any new file has
            mask = os.umask(0)
            os.umask(mask)
            os.chmod(tmp, 0o666 & ~mask)
        os.replace(tmp, path)
    except BaseException:
        if tmp and os.path.exists(tmp):
            os.unlink(tmp)
        raise


def write_whole(path, text):
    """Writes the text (UTF-8) into `path`, whole or not at all"""
    with whole(path) as tmp:
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(text)


def stoppable():
    """SIGTERM and SIGHUP end the script the way an error does: whole() removes its file, a finally block runs"""
    for s in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(s, lambda n, frame: sys.exit(128 + n))
