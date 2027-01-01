#!/usr/bin/env python3
"""ocr_wait_test.py - a picture that takes long to read (macOS prepares its text recognition). Usage: python3 ocr_wait_test.py <repo>
The job says so once ("waiting", reason "ocr") when one picture takes longer than the limit (10 s; here OKUMA_OCR_SLOW), a later quick one takes the line away
("progress"), slow pages in a row do not make it blink; Stop while it waits ends the job and the reading program at once, also while the pictures of a page with
text are read. A stand-in for `ocr` takes the time told for each page, no text recognition is needed. Last line "N checks"; FAIL lines and exit 1 else."""
import json
import os
import signal
import subprocess
import sys
import tempfile
import time

K = os.path.abspath(sys.argv[1])
T = tempfile.mkdtemp(prefix="ocr-wait-")
failed, n = [], 0


def check(name, ok, seen):
    global n
    n += 1
    if not ok:
        failed.append("FAIL %s: %s" % (name, str(seen)[:500]))


# FAKE_OCR="0,3": the first page at once, the second after 3 s; the program's process id goes into <T>/pids. It speaks as `ocr --stream` does: the number of pages,
# then a line for each page as it is read
fake = os.path.join(T, "ocr")
with open(fake, "w") as f:
    f.write('''#!%s
import json, os, sys, time
open(%r + "/pids", "a").write("%%d\\n" %% os.getpid())
s, pages = os.environ["FAKE_OCR"].split(","), [int(x) for x in sys.argv[sys.argv.index("--pages") + 1].split(",")]
print(json.dumps({"count": len(pages), "total": len(pages)}), flush=True)
for i, n in enumerate(pages):
    time.sleep(float(s[min(i, len(s) - 1)]))
    print(json.dumps({"page": n, "width": 2000, "height": 3000, "lines": [{"t": "Heute lernen wir eine neue Sprache und lesen den Text auf Seite %%d." %% n, "x": 100, "y": 200, "w": 1500, "h": 50, "c": 1, "arabic": False}]}), flush=True)
''' % (sys.executable, T))
os.chmod(fake, 0o755)
run_with_fake = os.path.join(T, "run.py")
with open(run_with_fake, "w") as f:
    f.write("import sys\nsys.path.insert(0, %r)\nimport app_paths\napp_paths.OCR = %r\nimport make_reader\nsys.exit(make_reader.main(sys.argv[1:]))\n" % (K, fake))


def pdf(name, pages, text=""):
    """empty pages (a scan without a text layer), or pages with a line of text and a picture"""
    objs, kids = [], []
    for i in range(pages):
        a = 3 + i * 3
        kids.append("%d 0 R" % a)
        body = ("BT /F1 12 Tf 60 760 Td (%s) Tj ET q 300 0 0 300 60 300 cm /I Do Q" % text).encode() if text else b""
        objs.append(b"%d 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents %d 0 R/Resources<</Font<</F1<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>>>/XObject<</I %d 0 R>>>>>>endobj\n" % (a, a + 1, a + 2))
        objs.append(b"%d 0 obj<</Length %d>>stream\n%s\nendstream endobj\n" % (a + 1, len(body), body))
        objs.append(b"%d 0 obj<</Type/XObject/Subtype/Image/Width 200/Height 200/ColorSpace/DeviceGray/BitsPerComponent 8/Length 40000>>stream\n%s\nendstream endobj\n" % (a + 2, b"\xf0" * 40000))
    p = os.path.join(T, name)
    with open(p, "wb") as f:
        f.write(b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n" + ("2 0 obj<</Type/Pages/Kids[%s]/Count %d>>endobj\n" % (" ".join(kids), pages)).encode() + b"".join(objs) + b"trailer<</Root 1 0 R>>\n")
    return p


def start(source, times, slow="1"):
    if os.path.exists(T + "/pids"):
        os.remove(T + "/pids")
    out = tempfile.mkdtemp(dir=T)
    env = dict(os.environ, FAKE_OCR=times, OKUMA_OCR_SLOW=slow, OKUMA_LAYOUT="folder", OKUMA_SESSIZ="1", OKUMA_NO_LOG="1", OKUMA_UI_LANG="en")
    return out, subprocess.Popen([sys.executable, run_with_fake, source, "--hedef", out, "--langs", "", "--events"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, env=env)


def line(source, times, slow="1"):
    """the events that show the line and take it away, up to the language step: "read waiting read language" """
    _, p = start(source, times, slow)
    ev = [json.loads(x) for x in p.communicate(timeout=120)[0].splitlines() if x.startswith("{")]
    names = ["waiting" if e["event"] == "waiting" and e.get("reason") == "ocr" else e.get("stage") if e["event"] == "progress" else e["event"] for e in ev]
    return " ".join(names[:names.index("language") + 1] if "language" in names else names), ev


def alive(pid):
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False


def stop(source, times):
    """Stop as the window sends it, 1.5 s after the reading began -> (seconds to the end, exit code, a "stopped" event, reading programs left, files left, readings begun)"""
    out, p = start(source, times)
    end = time.time() + 60
    while not os.path.exists(T + "/pids") and time.time() < end:
        time.sleep(0.05)
    time.sleep(1.5)
    t = time.time()
    os.kill(-p.pid, signal.SIGTERM); p.terminate()
    try:
        rest = p.communicate(timeout=20)[0]
    except subprocess.TimeoutExpired:
        os.kill(-p.pid, signal.SIGKILL); rest = p.communicate()[0]
    took = time.time() - t
    time.sleep(0.3)
    pids = [int(x) for x in open(T + "/pids").read().split()]
    return took, p.returncode, '"stopped"' in rest, [x for x in pids if alive(x)], [f for _, _, fs in os.walk(out) for f in fs], len(pids)


scan2, scan4 = pdf("scan2.pdf", 2), pdf("scan4.pdf", 4)
got, _ = line(scan2, "0.2")
check("quick pages: no line", got == "read language", got)
got, _ = line(scan2, "1.5", slow="")
check("1.5 s is not long with the usual limit of 10 s", got == "read language", got)
got, ev = line(scan4, "0,2.5,2.5,0")
check("two slow pages in a row: one line, gone with the next quick page", got == "read waiting read language", got)
got, _ = line(scan2, "2.5")
check("slow to the last page: gone with the next step", got == "read waiting language", got)
for name, source in (("a scan", scan4), ("the pictures of pages with text", pdf("pictures.pdf", 4, "Dies ist eine Seite mit eigenem Text und einem Bild darunter."))):
    took, code, said, left, files, begun = stop(source, "30")
    check("Stop while the reading of %s waits: the job and the reading program end at once" % name, took < 5 and code == 143 and said and not left and not files and begun == 1,
          "%.1f s, exit %s, stopped event %s, programs left %s, files left %s, readings begun %d" % (took, code, said, left, files, begun))
# the real program without an answer (OCR_TEST=hang asks no text recognition): Stop ends it and its own reading process
sys.path.insert(0, K)
import app_paths
if os.access(app_paths.OCR, os.X_OK):
    env = dict(os.environ, OCR_TEST="hang")
    p = subprocess.Popen([app_paths.OCR, "--json", scan2], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=env)
    time.sleep(1.5)
    both = subprocess.run(["/usr/bin/pgrep", "-f", scan2], capture_output=True, text=True).stdout.split()
    p.kill(); p.wait(); time.sleep(2.5)
    left = subprocess.run(["/usr/bin/pgrep", "-f", scan2], capture_output=True, text=True).stdout.split()
    check("the reading program ended: its reading process ends too", len(both) == 2 and not left, (both, left))

subprocess.run(["/bin/rm", "-r", T])
print("\n".join(failed + ["%d checks" % n]))
sys.exit(1 if failed else 0)
