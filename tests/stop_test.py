"""stop_test.py - Stop (SIGTERM to the process group, then to the process, as Worker.stop sends it). Usage: python3 stop_test.py <make_reader.py>
1. After each of the first progress events: a "stopped" event, exit 143, no output. Then the second signal at 0 to 40 ms after the first, also while Python ends
   (a slow machine).
2. While the page is built, while its audio is recorded, while the finished file is copied to another disk, and right after it was put in its place, in both
   layouts. The step says that it is there (a file) and waits, so the signal comes in it on every machine: a job stopped before the file is in its place leaves
   nothing, one stopped after it is done, whole and reported. A failed build leaves nothing either."""
import json, os, re, signal, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
script = os.path.abspath(sys.argv[1])
K = os.path.dirname(script)
T = os.path.realpath(tempfile.mkdtemp())
open(T + "/a.md", "w").write("Erster Satz hier ist lang genug. Zweiter Satz ist auch lang genug.\n")
env = dict(os.environ, OKUMA_MOCK_DELAY="1.5", OKUMA_CACHE="off", OKUMA_SETTINGS=T + "/s.json", OKUMA_SESSIZ="1", OKUMA_NO_LOG="1")


def files(d):
    return sorted(os.path.relpath(os.path.join(p, f), d) for p, _, fs in os.walk(d) for f in fs)


def stop_at(n, wait=0.0, name=""):
    """Stop at progress event n, the second signal `wait` seconds after the first -> what is wrong, or an empty text"""
    out = T + "/o%d%s" % (n, name)
    p = subprocess.Popen([sys.executable, script, T + "/a.md", "--hedef", out, "--langs", "tr", "--engine", "mock",
                          "--fallback", "none", "--events"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=env, text=True)
    seen, stage = 0, ""
    for line in p.stdout:
        e = json.loads(line)
        if e.get("event") == "progress":
            seen += 1; stage = e.get("stage")
            if seen > n:
                os.kill(-p.pid, signal.SIGTERM); time.sleep(wait); p.terminate(); break
    rest = p.stdout.read(); p.wait()
    left = files(out)
    if p.returncode != 143 or '"stopped"' not in rest or left:
        return "%s, second signal after %d ms: exit %s, left %s" % (stage, wait * 1000, p.returncode, left)
    return ""


# The page builder with a stop in it: a folder like the skill's, its build_reader.py a stand-in that builds the page with the real one, says so and waits
READER = os.path.realpath(os.environ.get("OKUMA_READER") or os.path.join(K, "vendor/bilingual-reader/scripts"))
FAKE = T + "/skills/bilingual-reader/scripts"
os.makedirs(FAKE)
for d in os.listdir(os.path.dirname(os.path.dirname(READER))):
    if d != "bilingual-reader":
        os.symlink(os.path.join(os.path.dirname(os.path.dirname(READER)), d), os.path.join(T, "skills", d))
for f in os.listdir(READER):
    if f != "build_reader.py":
        os.symlink(os.path.join(READER, f), os.path.join(FAKE, f))
open(FAKE + "/build_reader.py", "w").write('''import os, runpy, subprocess, sys, time
REAL = %r
def main(a, at):
    at = at if "--out-dir" in a else None       # not the check of the structure before it
    if at in ("page", "audio", "fail"):         # the page first, as the real one writes it before the audio
        for name, value in (("--audio", 0), ("local", 0), ("--voice", 1), ("--audio-langs", 1), ("--old-audio", 1)):
            while name in a:
                i = a.index(name); del a[i:i + 1 + value]
    r = subprocess.run([sys.executable, REAL] + a)
    if at in ("page", "audio"):
        open(os.environ["STOP_FLAG"], "w").close(); time.sleep(60)
    return 3 if at == "fail" else r.returncode
if __name__ == "__main__":
    sys.exit(main(sys.argv[1:], os.environ.get("STOP_IN")))
globals().update(runpy.run_path(REAL))          # imported by make_reader.py: the real one's functions
''' % os.path.join(READER, "build_reader.py"))
# make_reader.py with a wait where the finished file goes to its place. copy: another disk (no rename from the temporary folder), the copy is there but not in
# its place; placed: right after the file has its name
open(T + "/run.py", "w").write('''import errno, os, sys, time
sys.path.insert(0, %r)
import make_reader as M
at, rename, copytree, copy2, OUT = os.environ.get("STOP_IN"), os.rename, M.shutil.copytree, M.shutil.copy2, os.environ["STOP_OUT"]
def wait():
    open(os.environ["STOP_FLAG"], "w").close(); time.sleep(60 if at == "copy" else 1.5)
def moved(a, b, *x, **y):
    into = str(b).startswith(OUT)
    if at in ("copy", "disk") and into and not str(a).startswith(OUT):
        raise OSError(errno.EXDEV, "another disk")
    rename(a, b, *x, **y)
    if at == "placed" and into: wait()
def slow(f):
    def g(a, b, *x, **y):
        r = f(a, b, *x, **y)
        if at == "copy" and str(b).startswith(OUT) and not getattr(g, "busy", False): wait()
        return r
    return g
os.rename = moved
M.shutil.copytree, M.shutil.copy2 = slow(copytree), slow(copy2)
sys.exit(M.main(sys.argv[1:]))
''' % K)


def stop_in(step, layout, audio="none"):
    """-> what is wrong, or an empty text. step: page, audio, copy, placed (Stop comes there); fail (the builder fails), disk (another disk, no Stop)"""
    name = "%s-%s" % (step, layout)
    out, tmp, flag = T + "/out-" + name, T + "/tmp-" + name, T + "/flag-" + name
    os.makedirs(out); os.makedirs(tmp)
    p = subprocess.Popen([sys.executable, T + "/run.py", T + "/a.md", "--hedef", out, "--langs", "tr", "--engine", "mock", "--fallback", "none", "--layout", layout,
                          "--audio", audio, "--events"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                         env=dict(env, OKUMA_MOCK_DELAY="0", OKUMA_READER=FAKE, STOP_IN=step, STOP_FLAG=flag, STOP_OUT=out, TMPDIR=tmp))
    stop = step in ("page", "audio", "copy", "placed")
    if stop:
        end = time.time() + 120
        while not os.path.exists(flag) and p.poll() is None and time.time() < end:
            time.sleep(0.02)
        if not os.path.exists(flag):
            p.kill()
            return "%s: the step never came: %s" % (name, (p.communicate()[0] or "")[-300:])
        os.kill(-p.pid, signal.SIGTERM); p.terminate()
    rest, err = p.communicate(timeout=120)
    got, ev = files(out), [json.loads(x) for x in rest.splitlines() if x.startswith("{")]
    kinds = [e["event"] for e in ev]
    whole = ["a.html"] if layout == "file" else ["a/a.html", "a/de.md", "a/meta.json", "a/tr.md"]
    left = [x for x in os.listdir(tmp) if x.startswith("okuma-")]            # its own temporary folders
    if step in ("placed", "disk"):
        ok = p.returncode == 0 and got == whole and "file_done" in kinds and "stopped" not in kinds and kinds[-1] == "finished"
        ok = ok and [e["html"] for e in ev if e["event"] == "file_done"] == [os.path.join(out, whole[0])]
    elif step == "fail":
        ok = p.returncode == 1 and not got and not os.listdir(out) and "file_error" in kinds
    else:
        ok = p.returncode == 143 and not got and not os.listdir(out) and "stopped" in kinds and "file_done" not in kinds
    if ok and not left:
        return ""
    return "Stop in %s: exit %s, in the user's folder %s, temporary folders %s, events %s %s" % (name, p.returncode, got or os.listdir(out), left, kinds[-3:], err[-200:] if not ok else "")


bad = [stop_at(n) for n in range(4)]                # read, language, split, split done
with ThreadPoolExecutor(2) as pool:                 # 48 stops, about 4 s
    bad += pool.map(lambda i: stop_at(0, i % 16 * 0.0025, "-%d" % i), range(48))
    steps = [(s, l) for s in ("page", "audio", "copy", "placed", "fail", "disk") for l in ("file", "folder")]
    bad += pool.map(lambda x: stop_in(x[0], x[1], "mac" if x[0] == "audio" else "none"), steps)
bad = [b for b in bad if b]
subprocess.run(["/bin/rm", "-r", T])
print("stopped at 4 steps, with 48 late second signals and in %d places of the build" % len(steps) if not bad else "; ".join(bad))
sys.exit(1 if bad else 0)
