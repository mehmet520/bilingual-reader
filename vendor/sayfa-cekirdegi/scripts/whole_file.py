"""whole_file.py - an output file is written whole or not at all: a build that fails, meets a full disk or is stopped leaves the file of the last run as it was.
  write_whole(path, text)           the text takes the place of the file in one step
  with whole(path) as tmp: ...      for a file another program writes (a PDF printed by Chrome, a copy): it writes to `tmp`, which takes the place of `path` at the end
  with alone(path): ...             one program at a time: what is read from the file, changed and written back in the block loses nothing of another one that does the same
  stoppable()                       once at the start of a script: SIGTERM and SIGHUP end it the way an error does, so that nothing stays beside the file
No module or tool of its own is needed: sys.path.insert(0, "<skills>/sayfa-cekirdegi/scripts"); from whole_file import write_whole"""
import contextlib
import ctypes
import fcntl
import os
import signal
import sys
import tempfile


def _as_before(path, tmp):
    """The new file is the user's old one: it has its rights and, on a Mac, Finder's tags and comment, the access list and the date it was created"""
    s = os.stat(path)
    if sys.platform == "darwin":
        ctypes.CDLL(None).copyfile(os.fsencode(path), os.fsencode(tmp), None, 1 | 4)  # COPYFILE_ACL | COPYFILE_XATTR; a disk without them has none to keep
        os.utime(tmp, (s.st_birthtime, s.st_birthtime))  # a file changed before it was created gets the earlier date as the one of its creation
        os.utime(tmp)
    os.chmod(tmp, s.st_mode & 0o7777)


@contextlib.contextmanager
def whole(path):
    """Gives the name of an empty temporary file beside `path`; when the block ends, that file takes the place of `path` in one step. After an error, a full disk or
    a stop (Ctrl-C; SIGTERM with stoppable()) `path` is as it was and the temporary file is gone. A symbolic link stays one; the file keeps its rights
    and what Finder knows about it (_as_before)."""
    path, tmp = os.path.realpath(path), None
    try:
        fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path), prefix=".", suffix=".part")
        os.close(fd)
        yield tmp
        fd = os.open(tmp, os.O_RDONLY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
        if os.path.exists(path):
            _as_before(path, tmp)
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


@contextlib.contextmanager
def alone(path):
    """Waits until no other program is in a block alone() of a file in this folder. The lock is on the folder: the file itself is replaced by write_whole, and no lock
    file is left behind. An editor does not ask for it: read the file again before you write"""
    fd = os.open(os.path.dirname(os.path.realpath(path)), os.O_RDONLY)
    try:
        with contextlib.suppress(OSError):  # a disk without locks (some network ones): as before
            fcntl.flock(fd, fcntl.LOCK_EX)
        yield
    finally:
        os.close(fd)


def stoppable():
    """SIGTERM and SIGHUP end the script the way an error does: whole() removes its file, a finally block runs"""
    for s in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(s, lambda n, frame: sys.exit(128 + n))
