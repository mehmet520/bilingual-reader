"""stop_test.py - Stop (SIGTERM to the process group, then to the process, as Worker.stop sends it) after each of the first
progress events: every time a "stopped" event, exit 143 and no output left. Usage: python3 stop_test.py <make_reader.py>"""
import json, os, signal, subprocess, sys, tempfile, time
script = sys.argv[1]
T = tempfile.mkdtemp()
open(T + "/a.md", "w").write("Erster Satz hier ist lang genug. Zweiter Satz ist auch lang genug.\n")
env = dict(os.environ, OKUMA_MOCK_DELAY="1.5", OKUMA_CACHE="off", OKUMA_SETTINGS=T + "/s.json", OKUMA_SESSIZ="1")
bad = []
for n in range(4):                                  # read, language, split, split done
    out = T + "/o%d" % n
    p = subprocess.Popen([sys.executable, script, T + "/a.md", "--hedef", out, "--langs", "tr", "--engine", "mock",
                          "--fallback", "none", "--events"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=env, text=True)
    seen, stage = 0, ""
    for line in p.stdout:
        e = json.loads(line)
        if e.get("event") == "progress":
            seen += 1; stage = e.get("stage")
            if seen > n:
                os.kill(-p.pid, signal.SIGTERM); p.terminate(); break
    rest = p.stdout.read(); p.wait()
    left = [f for _, _, fs in os.walk(out) for f in fs]
    if p.returncode != 143 or '"stopped"' not in rest or left:
        bad.append("%s: exit %s, left %s" % (stage, p.returncode, left))
print("stopped at 4 steps" if not bad else "; ".join(bad))
sys.exit(1 if bad else 0)
