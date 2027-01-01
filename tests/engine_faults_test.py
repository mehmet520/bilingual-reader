"""engine_faults_test.py - what once went wrong with the engines, one check each: no request leaves this
computer, no key is read. Prints "ok <what>" or "FAIL <what>: <detail>". Usage: engine_faults_test.py <repo>"""
import email.utils, http.server, json, os, sys, tempfile, threading, time

K = os.path.abspath(sys.argv[1])
T = tempfile.mkdtemp(prefix="engine-faults-")
os.environ.update(OKUMA_API_KEY="good-key", OKUMA_AUTO_CACHE=os.path.join(T, "auto.json"), AI_ENGINES_TEST="1", TMPDIR=os.path.join(T, "tmp"),
                  OKUMA_CODEX_HOME=os.path.join(T, "codex-home"), OKUMA_REAL_CODEX_HOME=os.path.join(T, "dot-codex"))
os.makedirs(os.environ["TMPDIR"]); tempfile.tempdir = None
sys.path.insert(0, K)
import translate_engines as E, translate_doc as TD, translation_check as TC, punctuate as P  # noqa: E402

asked, answer = [], [None]                             # the requests; what the server answers: a function (body) -> (status, object, headers)
ITEMS = [{"id": "1", "t": "Hallo Welt."}, {"id": "2", "t": "Guten Tag."}, {"id": "3", "t": "Auf Wiedersehen."}, {"id": "4", "t": "Bis morgen."}]


class Server(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        asked.append({"path": self.path, "body": body})
        status, obj, more = (answer[0] and answer[0](body)) or (200, reply(body), {})
        b = json.dumps(obj).encode()
        self.send_response(status)
        for k, v in more.items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)


def reply(body, cut=False):
    t = json.dumps({"s": [{"id": i["id"], "t": "[x] " + i["t"]} for i in json.loads(body["messages"][-1]["content"])["items"]]})
    t = t[:len(t) // 2] if cut else t
    return {"message": {"content": t}, "choices": [{"finish_reason": "length" if cut else "stop", "message": {"content": t}}]}


srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Server)
threading.Thread(target=srv.serve_forever, daemon=True).start()
ROOT = "http://127.0.0.1:%d" % srv.server_port
os.environ["OKUMA_API_CONFIG"] = json.dumps({"groq": {"url": ROOT + "/v1", "model": "m1"}, "gemini": {"url": ROOT + "/v1", "model": "m1"}, "ollama": {"url": ROOT + "/v1", "model": "gemma4:12b"}})


def check(what, cond, detail=""):
    print(("ok " if cond else "FAIL ") + what + ("" if cond else ": " + " ".join(str(detail).split())[:300]), flush=True)


class TooLong(BaseException):
    """a wait that would last: told by its event, not waited out"""


def waits(most):
    told = []

    def notify(e):
        told.append(e["seconds"])
        if e["seconds"] > most:
            raise TooLong(e["seconds"])
    E.NOTIFY = notify
    return told


def translate(name, items=ITEMS[:2]):
    """-> (result or the error, requests)"""
    getattr(E, "forget", lambda: None)(); asked.clear()
    try:
        r = E.make(name).translate("de", "tr", items)
    except (Exception, TooLong) as x:
        r = x
    return r, len(asked)


def once(status, obj, more=None):
    left = [1]
    return lambda body: (status, obj, more or {}) if left and left.pop() else None


def fake(name, script):
    f = os.path.join(T, name)
    with open(f, "w") as x:
        x.write("#!/bin/sh\n" + script)
    os.chmod(f, 0o755)
    return f


good = {"1": "[x] Hallo Welt.", "2": "[x] Guten Tag."}

# limits
told = waits(5); answer[0] = once(429, [{"error": {"code": 429, "message": "Quota exceeded. Please retry in 0.3s.", "details": [{"retryDelay": "0.3s"}]}}])
r, n = translate("api:gemini")
check("a limit: Gemini's own waiting time, in the answer's text, is waited for (not 10 s)", r == good and told == [0.3], (r, told))
told = waits(5); answer[0] = once(429, {"error": {"message": "limit"}}, {"retry-after": email.utils.formatdate(time.time() + 2, usegmt=True)})
r, n = translate("api:groq")
check("a limit: a waiting time given as a date", r == good and len(told) == 1 and told[0] <= 2, (repr(r), told))
told = waits(61); answer[0] = lambda b: (429, {"error": {"message": "Rate limit reached: requests per day"}}, {"retry-after": "3000"})
t0 = time.monotonic(); E.NOTIFY = lambda e: told.append(e["seconds"]) or (_ for _ in ()).throw(TooLong(e["seconds"]))
ev = []; getattr(E, "forget", lambda: None)(); asked.clear()
try:
    done, by, missing = TD.translate_items(ITEMS, "de", "tr", [E.make("api:groq"), E.make("mock")], TD.Cache("off"), ev.append, "tr")
except TooLong as x:
    done, by, missing = {}, {"waited": str(x)}, []
check("a used up day quota (50 minutes): no waiting, the next engine translates", len(done) == 4 and set(by.values()) == {"mock"} and not told and len(asked) == 1, (by, told))
E.NOTIFY = None

# passing errors, cut answers
answer[0] = once(502, {"error": {"message": "bad gateway"}})
r, n = translate("api:groq")
check("a server error that passes (502) is asked again", r == good and n == 2, (repr(r), n))
cut = [1]; answer[0] = lambda b: (200, reply(b, True), {}) if cut and cut.pop() else None
ev = []; getattr(E, "forget", lambda: None)(); asked.clear()
E.make("api:groq")
e = E.make("api:groq"); seen = []
try:
    e.translate("de", "tr", ITEMS[:2])
except Exception as x:
    seen = [getattr(x, "code", type(x).__name__)]
check("an answer cut off at its output limit is told as that, not as bad JSON", seen == ["truncated"], seen)
answer[0] = None

# what is no text is no translation: it was written into the file and the cache as "None", "False", "{'error': 'quota'}"
def wrong(values, more=None):
    """the first answer has these in the place of the texts"""
    left = [1]
    return lambda b: (200, {"choices": [{"finish_reason": "stop", "message": {"content": json.dumps({"s": more or [{"id": str(n + 1), "t": v} for n, v in enumerate(values)]})}}]}, {}) if left and left.pop() else None


short = [{"id": str(n), "t": t} for n, t in enumerate(("Hallo.", "Danke.", "Ja.", "Nein."), 1)]
want = {str(n): "[x] " + t for n, t in enumerate(("Hallo.", "Danke.", "Ja.", "Nein."), 1)}
cache = TD.Cache(os.path.join(T, "cache.sqlite")); getattr(E, "forget", lambda: None)(); asked.clear()
answer[0] = wrong([None, False, {"error": "quota"}, ["wrong"]])
done, by, missing = TD.translate_items(short, "de", "tr", [E.make("api:groq")], cache, lambda e: None, "tr")
kept = sorted(x[0] for x in cache.db.execute("select v from t"))
check("an answer with null, false, an error object or a list in the place of a text: asked again, nothing of it kept", done == want and kept == sorted(want.values()) and len(asked) == 2, (done, kept, len(asked)))
def p(s, ids=("1", "2", "3")):
    try:
        return E.parse_reply(json.dumps({"s": s}), ids)
    except KeyError as x:                            # the whole answer was thrown away for one bad entry
        return repr(x)


got = [p([{"id": "1", "t": "a"}, {"id": "1", "t": "b"}, {"id": 2, "t": "c"}]), p([{"id": "9", "t": "a"}, {"id": "2", "t": "b"}, {"t": "c"}, {"id": None, "t": "d"}]),
       p([{"id": "1", "t": "a"}, "b", {"id": "3", "t": "c"}]), p([{"id": "3", "t": "a"}, "b", {"id": "1", "t": "c"}])]
check("ids: one that comes twice, was not asked for or is missing is asked again; a plain string counts only among entries at their own place",
      got == [{"2": "c"}, {"2": "b"}, {"1": "a", "2": "b", "3": "c"}, {"3": "a", "1": "c"}], got)
answer[0] = None

# Ollama
r, n = translate("api:ollama")
b = asked[-1]["body"] if asked else {}
check("Ollama is asked with a context size of its own (Ollama's default: 4,096 tokens)", r == good and b.get("options", {}).get("num_ctx", 0) >= 8192,
      (repr(r), {k: v for k, v in b.items() if k != "messages"}))

# Claude Code
log = os.path.join(T, "claude-log")
os.environ["OKUMA_CLAUDE_PATH"] = fake("claude-out", f'echo x >> {log}\nread x\necho \'{{"type":"result","is_error":true,"result":"Not logged in · Please run /login"}}\'\n')
codes = []; getattr(E, "forget", lambda: None)()
for _ in range(3):
    try:
        TC._ask("claude", "a question", "")
    except E.EngineError as x:
        codes.append(x.code)
starts = len(open(log).read().split())
check("Claude not signed in: the reason is told (login)", codes == ["login"] * 3, codes)
check("an engine that cannot work is asked once in a job, not for every part", starts == 1, "%d starts for 3 parts" % starts)
check("Claude's temporary folder goes", not [d for d in os.listdir(os.environ["TMPDIR"]) if "claude" in d], os.listdir(os.environ["TMPDIR"]))
args = os.path.join(T, "args")
os.environ["OKUMA_CLAUDE_PATH"] = fake("claude-in", f'echo "$*" > {args}\nread x\necho \'{{"type":"result","is_error":false,"result":"{{\\"s\\": [{{\\"id\\": \\"1\\", \\"t\\": \\"OAuth ve not logged in\\"}}]}}"}}\'\n')
getattr(E, "forget", lambda: None)()
try:
    e = E.make("claude", host=""); r = e.translate("de", "tr", ITEMS[:1]); e.close()
except Exception as x:
    r = x
check("a text about OAuth or signing in is a translation, not Claude's error", r == {"1": "OAuth ve not logged in"}, repr(r))
a = open(args).read()
check("Claude works without the user's own rules, skills and hooks (--safe-mode, a short system prompt)", "--safe-mode" in a and "--system-prompt" in a, a)

# Codex and punctuation
os.environ["OKUMA_CODEX_PATH"] = fake("codex", '''cat > /dev/null
echo '{"type":"thread.started","thread_id":"t-1"}'
echo '{"type":"item.completed","item":{"type":"agent_message","text":"Merhaba arkadaşlar, önce Git nedir, ona bakalım."}}'
echo '{"type":"turn.completed","usage":{}}'
''')
getattr(E, "forget", lambda: None)()
r, rep = P.punctuate(["merhaba arkadaşlar önce git nedir ona bakalım"], "tr", "codex")
check("captions: Codex, when it is the chosen engine, fixes the punctuation", rep["engine"] == "codex" and r == ["Merhaba arkadaşlar, önce Git nedir, ona bakalım."], (r, rep))

# The window kills a worker that does not stop (SIGKILL to it and its process group, Worker.swift): the engine's program and what that started end too
import signal, subprocess  # noqa: E402
open(os.path.join(T, "a.md"), "w").write("Erster Satz hier ist lang genug. Zweiter Satz ist auch lang genug.\n")
live = {}
for name in ("codex", "claude"):
    pids = os.path.join(T, name + ".pids")
    os.environ["OKUMA_%s_PATH" % name.upper()] = fake(name + "-child", f"sleep 60 & echo $! > {pids}.part; echo $$ >> {pids}.part; mv {pids}.part {pids}\nwait\n")
    p = subprocess.Popen([sys.executable, "-B", os.path.join(K, "make_reader.py"), os.path.join(T, "a.md"), "--hedef", os.path.join(T, "o"), "--langs", "tr", "--engine", name, "--fallback", "none", "--events"],
                         env=dict(os.environ, OKUMA_CACHE="off", OKUMA_SESSIZ="1", OKUMA_NO_LOG="1", OKUMA_SETTINGS=os.path.join(T, "s.json")), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    end = time.time() + 60
    while not os.path.exists(pids) and p.poll() is None and time.time() < end:
        time.sleep(0.05)
    for kill, n in ((os.killpg, signal.SIGKILL), (os.kill, signal.SIGKILL)):
        try:
            kill(p.pid, n)
        except ProcessLookupError:
            pass
    p.wait()
    for who, n in zip(("its child", "the program"), open(pids).read().split() if os.path.exists(pids) else ()):
        end = time.time() + 5
        while who not in live.setdefault(name, {}):
            try:
                os.kill(int(n), 0)
                if time.time() > end:
                    live[name][who] = "lives on"; os.kill(int(n), signal.SIGKILL)
                time.sleep(0.05)
            except ProcessLookupError:
                live[name][who] = "ended"
check("the worker is killed: Codex, Claude Code and what they started do not live on", live == {n: {"its child": "ended", "the program": "ended"} for n in ("codex", "claude")}, live)
srv.shutdown()
__import__("shutil").rmtree(T, ignore_errors=True)
