"""output_place.py - where a reading file goes: its folder, its free name, and how the finished file gets there (whole or not at all)."""
import os, shutil, sys, tempfile

import app_paths
from worker_base import HOME, STOP, Stopped, _, trash


def slug(name):
    sys.path.insert(0, app_paths.READER)
    from prepare_source import slug as s     # the same name rule as bilingual-reader (ASCII, hyphens)
    return s(name)


def fixed_target():
    """Fixed output folder (--hedef, OKUMA_HEDEF; tests); otherwise None: every file into its own folder."""
    h = os.environ.get("OKUMA_HEDEF")
    return os.path.expanduser(h) if h else None


def fallback_folder():
    # OKUMA_YEDEK: tests only (to try an unwritable source folder without touching ~/Downloads)
    if os.environ.get("OKUMA_YEDEK"):
        return os.path.expanduser(os.environ["OKUMA_YEDEK"])
    d = os.path.join(HOME, "Downloads")
    return d if os.path.isdir(d) else os.getcwd()


def output_root(source, fixed):
    """The folder the reading file goes into: the chosen one, else the source file's folder; if that is not writable (read-only volume, no permission) ~/Downloads.
    Tried by making a folder in it, which goes at once: nothing else stands there before the reading file is whole (put_in_place)"""
    for root in ([fixed] if fixed else [os.path.dirname(source), fallback_folder()]):
        try:
            os.makedirs(root, exist_ok=True)
            os.rmdir(tempfile.mkdtemp(prefix=".bilingual-reader-", dir=root))
            return root
        except OSError:
            continue
    raise RuntimeError(_("could not create the output folder (%s)") % (fixed or os.path.dirname(source)))


def put_in_place(made, root, free):
    """A finished file or folder goes into the user's folder whole or not at all: renamed; on another disk copied there under a hidden name first, then renamed.
    free() -> its name there. -> its path"""
    def rename(a):
        dest = os.path.join(root, free())
        STOP["done"] = True                                # before the rename: a Stop during it finds the file whole
        try:
            os.rename(a, dest)
        except BaseException:
            STOP["done"] = False
            raise
        return dest
    try:
        return rename(made)
    except OSError:                                        # another disk (EXDEV), or a cloud folder that takes no rename from outside
        if STOP["seen"]:
            raise Stopped(_("stopped"))
    part = os.path.join(root, ".%s.%d.part" % (os.path.basename(made), os.getpid()))
    try:
        (shutil.copytree if os.path.isdir(made) else shutil.copy2)(made, part)
        return rename(part)
    except BaseException:
        if os.path.exists(part):
            trash(part)
        raise


def free_html(root, name):
    """name, name-2, name-3 … for which root/<name>.html does not exist yet"""
    n, a = 2, name
    while os.path.exists(os.path.join(root, a + ".html")):
        a, n = "%s-%d" % (name, n), n + 1
    return a


def free_name(root, name):
    if not os.path.exists(os.path.join(root, name)):
        return name
    n = 2
    while os.path.exists(os.path.join(root, "%s-%d" % (name, n))):
        n += 1
    return "%s-%d" % (name, n)
