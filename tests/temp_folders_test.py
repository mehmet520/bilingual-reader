"""temp_folders_test.py - what a job leaves behind: its own temporary folders are deleted, the Trash gets only what somebody may want back (the page of a job
that failed after it was made, a file the app handed over to a job that failed). Nothing goes into the real Trash: every call of /usr/bin/trash is caught and
moves the file into a folder of this test. Mock engine. Usage: temp_folders_test.py <repo>  -> "N checks", or what is wrong (exit 1)"""
import json, os, subprocess, sys, tempfile

K = os.path.abspath(sys.argv[1])
T = os.path.realpath(tempfile.mkdtemp(prefix="temp-folders-"))
bad, checks = [], 0
# make_reader.py with a Trash of its own, and a page builder that can fail before or after the page is made
with open(os.path.join(T, "run.py"), "w") as f:
    f.write('''import os, subprocess, sys
sys.path.insert(0, %r)
real = subprocess.run
def run(cmd, *a, **k):
    if isinstance(cmd, (list, tuple)) and cmd[0] == "/usr/bin/trash":
        for p in cmd[1:]:
            os.rename(p, os.path.join(os.environ["TRASH_TO"], os.path.basename(p)))
        return subprocess.CompletedProcess(cmd, 0, "", "")
    return real(cmd, *a, **k)
subprocess.run = run
import make_reader, reading_file
build, fail = reading_file.build_page, os.environ.get("FAIL")
def build_page(*a, **k):
    if fail != "before": build(*a, **k)
    if fail: raise RuntimeError("the builder failed")
reading_file.build_page = build_page
sys.exit(make_reader.main(sys.argv[1:]))
''' % K)


def write(path, text):
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    return path


def expect(name, got, want):
    global checks
    checks += 1
    if got != want:
        bad.append("%s: %s, expected %s" % (name, got, want))


def job(name, args, fail="", handed=None):
    """-> (a page was made, what went into the Trash by kind, what is left in the temporary folder, the pages)"""
    tmp, trash = os.path.join(T, name, "tmp"), os.path.join(T, name, "trash")
    os.makedirs(tmp); os.makedirs(trash)
    if handed:
        args = [args[0], write(os.path.join(tmp, "okuma-handed.txt"), handed)] + args[1:]
    r = subprocess.run([sys.executable, os.path.join(T, "run.py"), *args, "--hedef", os.path.join(T, name, "out"), "--langs", "tr", "--engine", "mock",
                        "--fallback", "none", "--events"], capture_output=True, text=True, timeout=300,
                       env=dict(os.environ, TMPDIR=tmp, TRASH_TO=trash, FAIL=fail, OKUMA_CACHE="off", OKUMA_SESSIZ="1", OKUMA_NO_LOG="1", OKUMA_LAYOUT="folder"))
    pages = [e["html"] for e in map(json.loads, r.stdout.splitlines()) if e["event"] == "file_done"]
    kinds = sorted("okuma-out-" if x.startswith("okuma-out-") else x for x in os.listdir(trash))
    left = sorted(x for x in os.listdir(tmp) if x.startswith("okuma-"))
    return bool(pages), kinds, left, pages


TEXT = "Erster Satz hier ist lang genug. Zweiter Satz ist auch lang genug.\n"
try:
    file = write(os.path.join(T, "a.md"), TEXT)
    made = job("file", [file])
    expect("a file", made[:3], (True, [], []))
    expect("selected text", job("text", ["--metin"], handed=TEXT)[:3], (True, [], []))
    if made[3]:
        expect("a reading file made again", job("again", made[3])[:3], (True, [], []))
    expect("a job that fails after its page was made", job("after", [file], fail="after")[:3], (False, ["okuma-out-"], []))
    expect("a job that fails before its page was made", job("before", [file], fail="before")[:3], (False, [], []))
    expect("selected text, the job fails", job("text-fails", ["--metin"], fail="before", handed=TEXT)[:3], (False, ["okuma-handed.txt"], []))

    # the function that deletes: only a folder it opened itself, and only inside the temporary folder
    sys.path.insert(0, K)
    os.environ["OKUMA_NO_LOG"] = "1"
    tempfile.tempdir = os.path.join(T, "unit"); os.makedirs(tempfile.tempdir)
    import worker_base as W
    if not hasattr(W, "remove_own"):
        bad.append("worker_base.py has no remove_own")
    else:
        users = os.path.join(T, "users"); os.makedirs(users); write(os.path.join(users, "book.md"), TEXT)
        there = lambda: os.path.isfile(os.path.join(users, "book.md"))
        d = W.own_folder("okuma-"); os.symlink(users, os.path.join(d, "link")); W.remove_own(d)
        expect("a folder with a link in it: gone, the link not followed", (os.path.exists(d), there()), (False, True))
        other = tempfile.mkdtemp(prefix="okuma-"); W.remove_own(other)
        expect("a folder somebody else opened stays", os.path.isdir(other), True)
        d = W.own_folder("okuma-"); os.rmdir(d); os.symlink(users, d); W.remove_own(d)
        expect("a link in the place of the folder: nothing deleted", (os.path.islink(d), there()), (True, True))
        d = W.own_folder("okuma-"); os.rename(d, d + "-moved"); os.rename(users, d); W.remove_own(d)
        expect("another folder in the place of the one opened stays", os.path.isfile(os.path.join(d, "book.md")), True)
        os.rename(d, users)
        d = W.own_folder("okuma-"); tempfile.tempdir = os.path.join(T, "elsewhere"); os.makedirs(tempfile.tempdir); W.remove_own(d)
        expect("a folder outside the temporary folder stays", os.path.isdir(d), True)
        gone = []; W.trash = lambda *p: gone.extend(p)
        W.remove_handed(os.path.join(users, "book.md"))
        expect("a handed file outside the temporary folder goes to the Trash", (gone, there()), ([os.path.join(users, "book.md")], True))
finally:
    subprocess.run(["/bin/rm", "-r", T])
print("\n".join(bad) if bad else "%d checks" % checks)
sys.exit(1 if bad else 0)
