"""stop_test.py - Stop (SIGTERM to the process group, then to the process, as Worker.stop sends it) after each of the first
progress events: every time a "stopped" event, exit 143 and no output left. Then the second signal at 0 to 40 ms after the first, also while
Python ends (a slow machine). Usage: python3 stop_test.py <make_reader.py>"""
import json, os, signal, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
script = sys.argv[1]
T = tempfile.mkdtemp()
open(T + "/a.md", "w").write("Erster Satz hier ist lang genug. Zweiter Satz ist auch lang genug.\n")
env = dict(os.environ, OKUMA_MOCK_DELAY="1.5", OKUMA_CACHE="off", OKUMA_SETTINGS=T + "/s.json", OKUMA_SESSIZ="1")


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
    left = [f for _, _, fs in os.walk(out) for f in fs]
    if p.returncode != 143 or '"stopped"' not in rest or left:
        return "%s, second signal after %d ms: exit %s, left %s" % (stage, wait * 1000, p.returncode, left)
    return ""


bad = [stop_at(n) for n in range(4)]                # read, language, split, split done
with ThreadPoolExecutor(4) as pool:                 # 48 stops, about 2 s
    bad += pool.map(lambda i: stop_at(0, i % 16 * 0.0025, "-%d" % i), range(48))
bad = [b for b in bad if b]
print("stopped at 4 steps and with 48 late second signals" if not bad else "; ".join(bad))
sys.exit(1 if bad else 0)
