#!/usr/bin/env python3
"""engines_test.py - this app's part of the engines (translate_engines.py on the shared module ai_engines): the translation request, its answer, the
window's settings, the Test button, keys; a local mock server and fake programs: no network, no key, no quota. The module's own tests are in its
skill (yapay-zeka-motorlari-modulu/tests). Prints "ok <what>" or "FAIL <what>: <detail>" per check.
Usage: python3 tests/engines_test.py"""
import http.server, json, os, socket, sys, tempfile, threading

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
os.environ.update(OKUMA_API_KEY="good-key", AI_ENGINES_TEST="1", OKUMA_AUTO_CACHE=os.path.join(tempfile.mkdtemp(), "auto.json"))          # never the Keychain
import translate_engines as E

seen = []                                            # requests the mock server got


class Mock(http.server.BaseHTTPRequestHandler):
    """/v1/chat/completions like OpenAI: key good-key, models m1 and m-noformat (rejects response_format);
    model m429 answers 429 once, then works."""
    limited = set()

    def log_message(self, *a):
        pass

    def reply(self, code, obj, headers=()):
        b = json.dumps(obj).encode()
        self.send_response(code)
        for k, v in headers:
            self.send_header(k, v)
        self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b)))
        self.end_headers(); self.wfile.write(b)

    def do_GET(self):                                # the model list, Gemini style ("models/…")
        if self.path != "/v1/models":
            return self.reply(404, {"error": {"message": "not found"}})
        if self.headers.get("Authorization") not in ("Bearer good-key", None):
            return self.reply(401, {"error": {"message": "Invalid API Key"}})
        self.reply(200, {"object": "list", "data": [{"id": "models/" + i, "object": "model"} for i in
                                                     ("m1", "gemini-2.0-flash", "gemini-3-flash", "gemini-3-flash-lite", "gemini-3-pro", "gemini-3.5-flash-preview")]})

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        seen.append({"path": self.path, "auth": self.headers.get("Authorization"), "body": body})
        if self.path not in ("/v1/chat/completions", "/api/chat"):
            return self.reply(404, {"error": {"message": "not found"}})
        if self.headers.get("Authorization") not in ("Bearer good-key", None):
            return self.reply(401, {"error": {"message": "Invalid API Key"}})
        m = body.get("model")
        if m == "retired":                               # Google: listed, but closed to new users; the body is a list
            return self.reply(404, [{"error": {"code": 404, "status": "NOT_FOUND", "message":
                              "This model models/retired is no longer available to new users. Please update your code."}}])
        if m == "busy429":
            return self.reply(429, {"error": {"message": "Rate limit reached"}}, [("retry-after", "0.1")])
        if m == "busy503":
            return self.reply(503, {"error": {"message": "The model is overloaded. Please try again later."}})
        if m == "busy":
            return self.reply(429, {"error": {"message": "Resource has been exhausted (e.g. check quota)."}}, [("retry-after", "50")])
        if m == "nopath":
            return self.reply(404, {"error": {"message": "Requested entity was not found."}})
        # Groq's strict JSON check (11.12.2026): the model gave one item as a plain string. schema400: the text it generated
        # comes in failed_generation; schema400bad: no text, and only parts of at most 2 sentences come back right
        if m in ("schema400", "schema400bad"):
            its = json.loads(body["messages"][-1]["content"])["items"]
            gen = json.dumps({"s": [{"id": i["id"], "t": "[x] " + i["t"]} for i in its[:-1]] + ["[x] " + its[-1]["t"]]})
            if m == "schema400" or len(its) > 2:
                return self.reply(400, {"error": {"message": "Generated JSON does not match the expected schema. Please adjust your prompt. See 'failed_generation' for more details. Details: error at /s/3: '/s/3' does not validate with /properties/s/items/type: expected object, but got string",
                                                  "type": "invalid_request_error", "code": "json_validate_failed", **({"failed_generation": gen} if m == "schema400" else {})}})
            m = "m1"
        if m == "limit40":                               # a minute limit that would last 40 s (ÖNERİ-275)
            return self.reply(429, {"error": {"message": "Rate limit reached for model"}}, [("retry-after", "40")])
        if m not in ("m1", "m-noformat", "m429", "slow", "gemini-3-flash"):
            return self.reply(404, {"error": {"message": f"The model `{m}` does not exist", "code": "model_not_found"}})
        if m == "m-noformat" and "response_format" in body:
            return self.reply(400, {"error": {"message": "response_format is not supported"}})
        if m == "slow":                                  # a server that answers too late: the fallback engine takes over
            import time; time.sleep(2)
        if m == "m429" and m not in Mock.limited:
            Mock.limited.add(m)
            return self.reply(429, {"error": {"message": "slow down"}}, [("retry-after", "0.2")])
        user = body["messages"][-1]["content"]
        try:
            items = json.loads(user)["items"]
            content = json.dumps({"s": [{"id": i["id"], "t": "[x] " + i["t"]} for i in items]})
        except (ValueError, KeyError):
            content = "OK"
        self.reply(200, {"choices": [{"message": {"content": content}}], "message": {"content": content}})


def check(what, cond, detail=""):
    print(("ok " if cond else "FAIL ") + what + ("" if cond else ": " + str(detail)[:300]))


def T(provider, model="m1", **kw):
    """A translating engine of a provider at the mock server"""
    return E.make("api:" + provider, url=kw.pop("url", URL), model=model, **kw)


srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Mock)
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{srv.server_address[1]}/v1"
items = [{"id": "1", "t": "Hallo Welt."}, {"id": "2", "t": "Guten Tag."}]

# Presets: every provider the window offers, with a URL (except custom); local ones need no key
p = E.PRESETS
check("presets: Groq, OpenAI, OpenRouter, Mistral, Gemini, Ollama, LM Studio, custom",
      list(p) == ["groq", "openai", "openrouter", "mistral", "gemini", "ollama", "lmstudio", "custom"], list(p))
check("presets: Ollama localhost:11434/v1 and LM Studio localhost:1234/v1 without a key",
      p["ollama"]["url"] == "http://localhost:11434/v1" and p["lmstudio"]["url"] == "http://localhost:1234/v1"
      and not p["ollama"]["key"] and not p["lmstudio"]["key"])
g = E.make("groq").engine
check("groq: its URL, Auto model, its Keychain entry and then File Namer's, reasoning_effort low",
      g.url == "https://api.groq.com/openai/v1" and g.model == "auto" and g.p["model"] == "openai/gpt-oss-120b" and g.services == ["bilingual-reader-groq", "Dosya-Adlandirma-Groq"]
      and g.p["extra"] == {"reasoning_effort": "low"} and g.name == "groq")
# the translation cache keeps its keys: a changed name or model here would translate every cached sentence again
names = {n: (e.cache_name, e.cache_model) for n, e in ((n, E.make(n)) for n in ("api:groq", "api:gemini", "api:mistral", "api:ollama", "claude", "codex", "mock"))}
check("cache keys as in earlier versions", names == {"api:groq": ("groq", "auto"), "api:gemini": ("gemini", "auto"), "api:mistral": ("mistral", "mistral-small-latest"),
      "api:ollama": ("ollama@http://localhost:11434/v1", ""), "claude": ("claude", "sonnet"), "codex": ("codex", ""), "mock": ("mock", "mock")}, names)

# Translation through the mock server with each format the presets use
for preset, model, fmt in (("openai", "m1", "json_schema"), ("mistral", "m1", "json_object"), ("custom", "m1", None)):
    seen.clear()
    out = T(preset, model).translate("de", "en", items)
    rf = seen[-1]["body"].get("response_format", {}).get("type")
    check(f"{preset}: translated through the server, response_format {fmt}", out == {"1": "[x] Hallo Welt.", "2": "[x] Guten Tag."} and rf == fmt, (out, rf))
seen.clear()
out = T("lmstudio", "m-noformat").translate("de", "en", items)
check("a server that rejects response_format is asked again without it", out.get("1") == "[x] Hallo Welt."
      and "response_format" in seen[0]["body"] and "response_format" not in seen[-1]["body"])
seen.clear()
out = T("groq", "m429").translate("de", "en", items)
check("429: waits for retry-after, then works (Groq behaviour)", out.get("2") == "[x] Guten Tag." and len(seen) == 2)
check("Groq preset sends reasoning_effort low", seen[-1]["body"].get("reasoning_effort") == "low")
# A malformed answer (an item as a plain string, HTTP 400 json_validate_failed): repaired by position from failed_generation;
# without that text the part is asked again in halves, the engine keeps translating, nothing goes to the next engine
items4 = [{"id": str(n), "t": f"Satz {n}."} for n in range(1, 9)]
out = T("groq", "schema400").translate("de", "en", items4[:4])
check("schema 400: an item given as a plain string is taken by its place", out == {str(n): f"[x] Satz {n}." for n in range(1, 5)}, out)
import translate_doc as TD
ev = []
g = T("groq", "schema400bad"); g.batch = 4
done, by, miss = TD.translate_items(items4, "de", "en", [g, E.make("mock")], TD.Cache(os.path.join(tempfile.mkdtemp(), "c.sqlite")), ev.append, "en")
check("schema 400 without the text: the part is asked again in halves, the engine stays (no hand-over)",
      len(done) == 8 and not miss and set(by.values()) == {"groq"} and not any(x.get("code") == "engine_failed" for x in ev), (by, miss, ev[-2:]))
# ÖNERİ-275: during a 40 s limit wait the window's "Continue with mock" (a "skip mock" line in the control file) sends the
# rest to that engine at once; the waiting event names it; the engine left is not asked again in this job
import time as _t
ctl = os.path.join(tempfile.mkdtemp(), "control"); open(ctl, "w").close(); E.CONTROL = ctl
waits = []; E.NOTIFY = waits.append
threading.Timer(0.6, lambda: open(ctl, "w").write("skip mock\n")).start()
ev = []; t0 = _t.monotonic()
done, by, miss = TD.translate_items(items4, "de", "en", [T("groq", "limit40"), E.make("mock")],
                                    TD.Cache(os.path.join(tempfile.mkdtemp(), "c.sqlite")), ev.append, "en")
el = _t.monotonic() - t0
check("limit wait: Continue with the next engine sends the rest at once (%.1f s instead of 40)" % el,
      el < 5 and len(done) == 8 and set(by.values()) == {"mock"} and waits and waits[0]["next"] == [{"name": "mock", "label": "Mock"}]
      and any(x.get("code") == "engine_skipped" and x.get("next") == "mock" for x in ev) and "groq" in E.SKIPPED and open(ctl).read() == "", (el, by, waits[:1], ev[-2:]))
try:
    E.ask("api:groq", "x"); left = None
except E.EngineError as x:
    left = x.code
check("the engine the user left is not asked by the job's other parts either (word meanings, checks)", left == "skip", left)
E.CONTROL = ""; E.NOTIFY = None; E.forget()

# The Test button's answers
check("Test: ok", E.test_api("openai", URL, "m1")["state"] == "ok")
os.environ["OKUMA_API_KEY"] = "bad-key"
check("Test: wrong key", E.test_api("openai", URL, "m1")["state"] == "wrong_key")
os.environ["OKUMA_API_KEY"] = "good-key"
check("Test: no such model", E.test_api("openai", URL, "nope")["state"] == "no_model")
s = socket.socket(); s.bind(("127.0.0.1", 0)); free = s.getsockname()[1]; s.close()
check("Test: server not running", E.test_api("ollama", f"http://127.0.0.1:{free}/v1", "m1")["state"] == "not_running")
check("Test: no model chosen", E.test_api("ollama", URL, "")["state"] == "no_model")
del os.environ["OKUMA_API_KEY"]
# Keys: the app's own entry first, else File Namer's; a refused key gives way to the other entry's. Nobody is asked for a key that is there
from ai_engines import keys
real_read, store = keys.read, {}
keys.read = lambda entry: store.get(entry, "")
def key_of(p):
    E.forget()
    try:
        return E.make("api:" + p).engine.key()
    except E.EngineError as x:
        return x.code
got = [key_of("gemini")]
store["Dosya-Adlandirma-Gemini"] = "gem-key"; got.append(key_of("gemini"))
store["bilingual-reader-gemini"] = "own-key"; got.append(key_of("gemini"))
check("keys: none, File Namer's entry, the app's own entry first", got == ["no_key", "gem-key", "own-key"], got)
store.update({"bilingual-reader-groq": "old-key", "Dosya-Adlandirma-Groq": "good-key"}); seen.clear()
E.forget(); out = T("groq").translate("de", "en", items)
check("a refused key (renewed only in File Namer) gives way to the other entry's", out.get("1") == "[x] Hallo Welt." and [x["auth"] for x in seen] == ["Bearer old-key", "Bearer good-key"], [x["auth"] for x in seen])
keys.read = real_read; E.forget()
os.environ["OKUMA_API_KEY"] = "good-key"

# The model list: GET {base}/models, "models/" dropped; Test names the available models; a retired preset default is
# replaced by the newest listed one of its class (Gemini: flash), a model the user chose is not
lm = E.list_models("gemini", URL)
check("model list from GET /models, without the models/ prefix",
      lm == {"state": "ok", "models": ["gemini-2.0-flash", "gemini-3-flash", "gemini-3-flash-lite", "gemini-3-pro", "gemini-3.5-flash-preview", "m1"]}, lm)
t1 = E.test_api("gemini", URL)
check("Auto (Gemini's default): Test probes the candidates, the one that answers is named", t1.get("state") == "ok" and t1.get("model") == "gemini-3-flash" and t1.get("models") == ["gemini-3-flash"], t1)
r1 = t1.get("rows", [])
check("Auto Test: one row per model, the one that answered with its seconds, the others with the reason",
      len(r1) > 1 and r1[0]["model"] == "gemini-3-flash" and isinstance(r1[0].get("seconds"), (int, float))
      and all(r.get("error") for r in r1[1:]), r1)
t2 = E.test_api("gemini", URL, "gemini-9-flash")
check("a chosen model that does not exist: no_model with the available names",
      t2.get("state") == "no_model" and "gemini-3-flash" in t2.get("detail", "") and "gemini-3-flash" in t2.get("models", []), t2)
# Auto: remembered for a day, a busy model hands over, the report names the model and the cache keeps "auto"
E.forget()
a = E.make("api:gemini", url=URL); r = a.translate("de", "tr", [{"id": "1", "t": "Hallo Welt"}])
check("Auto: the model that answered translates; the report names it, the cache key stays", r.get("1", "").startswith("[x]") and a.report_name == "gemini:gemini-3-flash"
      and (a.cache_model, E.make("api:gemini", url=URL).cache_model) == ("auto", "auto"), (r, a.report_name, a.cache_model))
a.engine.chain = ["busy503", "gemini-3-flash"]; a.engine.model = "busy503"
r = a.translate("de", "tr", [{"id": "1", "t": "Hallo Welt"}])
check("Auto: a busy model (503) hands the request to the next one that answered", r.get("1", "").startswith("[x]") and a.report_name == "gemini:gemini-3-flash", (r, a.report_name))

# Errors quote the provider; no_model only when its message is about the model; Test ends within its limit and does
# not wait out a 429
import time as _t
r1 = E.test_api("openai", URL, "retired")
check("a retired model: no_model with the provider's own words", r1["state"] == "no_model" and "no longer available to new users" in r1["detail"], r1)
r2 = E.test_api("openai", URL, "nopath")
check("a 404 that is not about the model is not called no_model", r2["state"] == "http" and "Requested entity was not found" in r2["detail"], r2)
t0 = _t.monotonic(); r3 = E.test_api("openai", URL, "busy")
check("Test on a 429: limit and the provider's message at once, no waiting", r3["state"] == "limit" and "exhausted" in r3["detail"] and _t.monotonic() - t0 < 5, (r3, _t.monotonic() - t0))
t0 = _t.monotonic(); r4 = E.test_api("openai", URL, "slow", limit=3)
check("Test ends within its limit (3 s here, 30 s in the app)", r4["state"] == "timeout" and _t.monotonic() - t0 < 3.5, (r4, _t.monotonic() - t0))

# A provider's limit in a job: the wait is told (the window shows "Groq limit: waiting 40 s"), three times, then an error
told = []; E.NOTIFY = told.append
try:
    E.forget(); T("openai", "busy429").engine.ask("x")
except E.EngineError as x:
    told.append(x.code)
E.NOTIFY = None
check("429 in a job: each wait is told with its seconds, then the limit error",
      [t.get("event") for t in told[:3]] == ["waiting"] * 3 and told[0]["seconds"] == 0.1 and told[-1] == "limit", told)

# Several providers at once: "api:<provider>" takes its own URL and model from OKUMA_API_CONFIG
os.environ["OKUMA_API_CONFIG"] = json.dumps({"gemini": {"url": URL, "model": "m1"}})
g2 = E.make("api:gemini").engine; g3 = E.make("api:groq").engine
check("api:<provider> engines: each with its own address and model", (g2.name, g2.url, g2.model) == ("gemini", URL, "m1")
      and (g3.name, g3.model) == ("groq", "auto"), (g2.url, g2.model, g3.model))
del os.environ["OKUMA_API_CONFIG"]

# A bad answer that is valid JSON but no object is asked again (ValueError), not a crash
try:
    E.parse_reply("[1, 2]"); check("parse_reply: a JSON list is a bad answer", False)
except ValueError:
    check("parse_reply: a JSON list is a bad answer (asked again)", True)

# A server that answers too late: EngineError (timeout), and in a job the fallback engine translates
try:
    T("custom", "slow", timeout=0.5).translate("de", "en", items)
    check("timeout: EngineError", False)
except E.EngineError as x:
    check("timeout (TimeoutError from urllib): EngineError with code timeout", x.code == "timeout", x.code)
import translate_doc as D
tmpc = tempfile.mkdtemp(prefix="engines-cache-")
mds, rep = D.translate_markdown("Ein kurzer Satz. Noch einer.\n", "de", ["en"], ["openai", "mock"], cache_path=os.path.join(tmpc, "c.sqlite"),
                                openai={"provider": "custom", "url": URL, "model": "slow", "timeout": 0.5})
check("a slow server in a job: the fallback engine (mock) translated", "mock" in rep["langs"]["en"]["engines"], rep["langs"]["en"])

c1, c2 = (T("custom", "m", url=u).cache_name for u in ("http://Host-A:8080/v1/", "http://host-b:8080/v1"))
check("cache key of a custom server includes its address", c1 == "custom@http://host-a:8080/v1" and c1 != c2, (c1, c2))

# CLI status and the Codex engine with fake programs
tmp = tempfile.mkdtemp(prefix="engines-test-")
# Codex runs in its own CODEX_HOME; here both it and "the user's" ~/.codex are temporary
os.environ["OKUMA_CODEX_HOME"] = os.path.join(tmp, "codex-home")
os.environ["OKUMA_REAL_CODEX_HOME"] = real_home = os.path.join(tmp, "dot-codex")
os.makedirs(real_home); open(os.path.join(real_home, "auth.json"), "w").write('{"v": 1}')
def fake(name, script):
    f = os.path.join(tmp, name); open(f, "w").write("#!/bin/sh\n" + script); os.chmod(f, 0o755); return f
os.environ["OKUMA_CLAUDE_PATH"] = fake("claude", 'echo \'{"loggedIn": true, "authMethod": "claude.ai"}\'\n')
os.environ["OKUMA_CODEX_PATH"] = fake("codex-out", 'echo "Not logged in"; exit 1\n')
E.forget()
check("status: claude on this Mac active", E.status("claude")["state"] == "active")
check("status: codex on this Mac needs a login", E.status("codex")["state"] == "login")
os.environ["OKUMA_CODEX_PATH"] = os.path.join(tmp, "no-codex")
check("status: codex not installed", E.status("codex")["state"] == "missing")
log = os.path.join(tmp, "calls")
os.environ["OKUMA_CODEX_PATH"] = fake("codex", f'''echo "$*" >> {log}
in=$(cat)
ids=$(printf '%s' "$in" | tail -1 | {sys.executable} -c 'import json,sys; print(json.dumps({{"s":[{{"id":i["id"],"t":"[c] "+i["t"]}} for i in json.load(sys.stdin)["items"]]}}))')
echo '{{"type":"thread.started","thread_id":"t-123"}}'
{sys.executable} -c 'import json,sys; print(json.dumps({{"type":"item.completed","item":{{"type":"agent_message","text":sys.argv[1]}}}}))' "$ids"
echo '{{"type":"turn.completed","usage":{{}}}}'
''')
c = E.make("codex", host="")
a = c.translate("de", "tr", items); b = c.translate("de", "tr", [{"id": "3", "t": "Danke."}]); c.close()
calls = open(log).read().splitlines()
check("codex engine: translated, one session per document (exec, then exec resume <id>), prompt on stdin",
      a.get("1") == "[c] Hallo Welt." and b == {"3": "[c] Danke."} and calls[0].startswith("exec --skip-git-repo-check --sandbox read-only")
      and calls[1].startswith("exec resume --skip-git-repo-check --json") and calls[1].endswith(" t-123 -")
      and all("model_instructions_file=" in c and "skills.include_instructions=false" in c and "--disable plugins" in c for c in calls), calls)
home = os.environ["OKUMA_CODEX_HOME"]; ours = os.path.join(home, "auth.json"); real = os.path.join(real_home, "auth.json")
check("codex: own CODEX_HOME with auth.json as a symlink to the login and the short instruction file",
      os.path.islink(ours) and os.readlink(ours) == real and os.path.exists(os.path.join(home, "instructions.md")))
os.environ["OKUMA_CODEX_PATH"] = fake("codex-fail", 'echo "Error: Not logged in" >&2; exit 1\n')
try:
    E.make("codex", host="").translate("de", "tr", items); check("codex engine: not logged in is an engine error", False)
except E.EngineError as x:
    check("codex engine: not logged in is an engine error (login)", x.code == "login", x.code)
srv.shutdown()
