"""whole_files_test.py - files of the app that stand for longer than a job stay as they were when the new one can not be written to its end: the user's Codex
login (only the user may read it), the models an automatic choice remembers, the Arabic font in use. Usage: python3 whole_files_test.py <repo>"""
import os, shutil, stat, sys, tempfile

T = os.path.realpath(tempfile.mkdtemp(prefix="whole-files-"))
os.environ.update(OKUMA_REAL_CODEX_HOME=T + "/codex", OKUMA_CODEX_HOME=T + "/ours", OKUMA_FONTS=T + "/fonts")
os.environ.setdefault("OKUMA_READER", os.path.join(os.path.abspath(sys.argv[1]), "vendor/bilingual-reader/scripts"))
sys.path.insert(0, sys.argv[1]); sys.dont_write_bytecode = True
import components as C  # noqa: E402
import translate_engines as E  # noqa: E402

n, bad = 0, []


def check(what, ok, info=""):
    global n
    n += 1
    if not ok:
        bad.append("%s: %s" % (what, info))


def text(f):
    with open(f) as x:
        return x.read()


def put(f, s):
    with open(f, "w") as x:
        x.write(s)


def breaks_off(src, dest, **k):
    """a copy that ends in the middle, as on a full disk"""
    put(dest, "half")
    raise OSError(28, "No space left on device")


def with_broken_copy(job):
    was = shutil.copyfile, shutil.copy2
    shutil.copyfile = shutil.copy2 = breaks_off
    try:
        job()
    except OSError:
        return True
    finally:
        shutil.copyfile, shutil.copy2 = was


codex_home = lambda: E.engine("codex").home()
rights = lambda f: stat.S_IMODE(os.stat(f).st_mode)
try:
    # Codex put a new login into the app's own folder: it goes back to the user's
    for d in ("codex", "ours", "fonts"):
        os.mkdir(T + "/" + d)
    real, ours = T + "/codex/auth.json", T + "/ours/auth.json"
    put(real, "old login"); os.chmod(real, 0o600); os.utime(real, (1, 1)); put(ours, "new login")
    failed = with_broken_copy(codex_home)
    check("a login that can not be copied", failed and text(real) == "old login" and text(ours) == "new login" and os.listdir(T + "/codex") == ["auth.json"],
          (failed, text(real), os.listdir(T + "/codex")))
    codex_home()
    check("the new login", text(real) == "new login" and rights(real) == 0o600 and os.path.islink(ours), (text(real), oct(rights(real))))
    os.remove(ours); os.remove(real); put(ours, "first login")
    codex_home()
    check("a login where there was none: only the user may read it", text(real) == "first login" and rights(real) == 0o600, oct(rights(real)))

    # the models of an automatic choice
    f = T + "/auto.json"
    os.environ.update(OKUMA_AUTO_CACHE=f, OKUMA_API_KEY="none")
    E.forget(); e = E.engine("api:gemini"); auto = sys.modules["ai_engines.auto"]
    e.chain = ["m1"]; e.remember()
    was, dumps = text(f), auto.json.dumps
    auto.json.dumps = lambda d, **k: dumps(d) + "\ud800"          # a text that can not be written to its end
    try:
        e.chain = ["m2"]; e.remember()
    except UnicodeError:
        pass
    finally:
        auto.json.dumps = dumps
    check("the remembered models", text(f) == was and '"m1"' in was and not [x for x in os.listdir(T) if x.startswith((".auto", "auto.json."))], os.listdir(T))

    # the font in use; what would go to the Trash is only noted here
    trashed = []
    C.subprocess = type("Programs", (), {"run": staticmethod(lambda a, **k: (trashed.append(os.path.basename(a[1])), os.remove(a[1])))})
    C.font_check = lambda path: {"format": "ttf", "arabic": 28, "family": "New", "license": ""}
    C.say = lambda *a, **k: None
    put(T + "/fonts/old.ttf", "old font"); put(T + "/new.ttf", "new font")
    failed = with_broken_copy(lambda: C.add_font(T + "/new.ttf", True))
    check("a font that can not be copied", failed and os.listdir(T + "/fonts") == ["old.ttf"] and not trashed, (failed, os.listdir(T + "/fonts"), trashed))
    C.add_font(T + "/new.ttf", True)
    check("the new font", os.listdir(T + "/fonts") == ["new.ttf"] and text(T + "/fonts/new.ttf") == "new font" and rights(T + "/fonts/new.ttf") == 0o644
          and trashed == ["old.ttf"], (os.listdir(T + "/fonts"), trashed))
finally:
    shutil.rmtree(T, ignore_errors=True)
print("\n".join(bad) if bad else "%d checks" % n)
sys.exit(1 if bad or not n else 0)
