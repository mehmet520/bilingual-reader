# -*- coding: utf-8 -*-
"""translate_engines.py - translation engines for the reading-file worker.

Every engine translates a batch of items [{"id", "t"}] from one language to another and returns {id: text}.
Engines may return wrong or missing items; the caller (translate_doc.py) validates and retries.

  openai  any OpenAI-compatible chat completions server; presets in api_presets.json (Groq, OpenAI, OpenRouter, Mistral,
          Gemini, Ollama, LM Studio, custom). Key from the Keychain: service bilingual-reader-<preset> (Settings >
          Translation saves it there). groq = the Groq preset: openai/gpt-oss-120b, json_schema strict, reasoning_effort
          low (measured: half the tokens of medium, 0.4 s for 2 sentences); an older install's service name is still
          read; free tier: 8,000 tokens/min, 1,000 requests/day.
  claude  `claude -p` in ONE long-lived session per document (stream-json input): every batch is a new message in the
          same conversation, so earlier sentences stay in context. Runs on this Mac (default) or over SSH on another
          machine (Settings > Translation > Claude). The first turn is expensive (system prompt),
          later turns are cheap (measured).
  codex   `codex exec` with the ChatGPT login, one session per document (exec, then exec resume).
  apple   on-device Apple Translation through bin/apple-text (language packs must be installed).
  mock    deterministic fake for tests; faults are injected with OKUMA_MOCK_FAULT (drop, merge, badjson, same, fail).
"""
import json, os, queue, re, shlex, shutil, subprocess, tempfile, threading, time, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
LANG_NAME = {"de": "German", "tr": "Turkish", "en": "English", "es": "Spanish", "nl": "Dutch", "ar": "Arabic"}
PROMPT_VERSION = 1


class EngineError(Exception):
    """The engine cannot work at all (no key, not logged in, no network, language pack missing). code: wrong_key,
    no_key, no_model, not_running, network, limit, login, missing, timeout, http, error (the window explains it)."""
    def __init__(self, msg, code="error"):
        super().__init__(msg)
        self.code = code


def instructions(src, tgt):
    return (f"You translate from {LANG_NAME[src]} to {LANG_NAME[tgt]}. The input is JSON with \"items\": consecutive "
            f"sentences of one document, each {{\"id\", \"t\"}}. \"context_before\" and \"context_after\", if present, "
            f"are neighbouring sentences for understanding only: do not translate them. Translate every item into "
            f"natural, faithful {LANG_NAME[tgt]}; keep names, numbers and dates correct; use the whole document as "
            f"context for ambiguous words. Keep placeholders like ⟦1⟧ exactly as they are and keep ** markers. "
            f"Never merge or split items; return every id exactly once. Reply only with JSON "
            f"{{\"s\":[{{\"id\":\"...\",\"t\":\"...\"}}]}}.")


def payload(items, before=(), after=()):
    d = {"items": [{"id": i["id"], "t": i["t"]} for i in items]}
    if before:
        d["context_before"] = list(before)
    if after:
        d["context_after"] = list(after)
    return json.dumps(d, ensure_ascii=False)


def parse_reply(text):
    """Model reply -> {id: text}. Accepts a ```json fence and leading/trailing prose around one JSON object."""
    t = (text or "").strip()
    t = re.sub(r"^```(?:json)?\s*|\s*```$", "", t)
    if not t.startswith("{"):
        a, b = t.find("{"), t.rfind("}")
        t = t[a:b + 1] if a >= 0 and b > a else t
    d = json.loads(t)
    if not isinstance(d, dict):                       # e.g. a bare list or a string: a bad answer, asked again
        raise ValueError("the reply is not a JSON object")
    return {str(x["id"]): str(x["t"]) for x in d.get("s", d.get("items", []))}


def engine_errors(translate):
    """Every engine's translate(): an exception that is not a bad answer (ValueError, KeyError, TypeError: asked again)
    becomes EngineError, so the fallback engine takes over. A timeout from urllib (TimeoutError, not wrapped in URLError)
    or subprocess (TimeoutExpired) and OSError otherwise ended the whole job (measured)."""
    def wrapped(self, *a, **kw):
        try:
            return translate(self, *a, **kw)
        except (EngineError, ValueError, KeyError, TypeError):
            raise
        except (TimeoutError, subprocess.TimeoutExpired) as e:
            raise EngineError(f"{getattr(self, 'label', self.name)} did not answer in time ({e})", "timeout")
        except Exception as e:
            raise EngineError(f"{getattr(self, 'label', self.name)}: {type(e).__name__}: {e}", "error")
    return wrapped


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """An API request is never sent on to another address: urllib's redirect kept the Authorization header, so a
    redirect would hand the key to the other server (measured with two local ports)."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(req.full_url, code, f"redirect to {newurl} refused", headers, fp)


API_OPENER = urllib.request.build_opener(NoRedirect)


# ---------------------------------------------------------------------------------------------------------------------

def load_presets():
    """api_presets.json: the providers of the OpenAI-compatible engine (the app's Settings read the same file)."""
    with open(os.path.join(HERE, "api_presets.json"), encoding="utf-8") as f:
        return {p["id"]: p for p in json.load(f)}


PRESETS = load_presets()
GROQ_LEGACY = "Dosya-Adlandirma-Groq"     # an older install kept the Groq key here; still read


def key_service(preset):
    """Keychain service of a provider's key: one per provider (Groq keeps the name it always had)."""
    return "bilingual-reader-" + preset


class OpenAICompatible:
    """Any server with the OpenAI chat completions API: Groq, OpenAI, OpenRouter, Mistral, Gemini, Ollama, LM Studio or
    a custom base URL. The preset gives URL, default model, response format and whether a key is required; the window
    passes URL and model (OKUMA_API_PRESET, OKUMA_API_URL, OKUMA_API_MODEL). Key: OKUMA_API_KEY (tests), else the
    Keychain service bilingual-reader-<preset> (Groq: then the older service name)."""
    batch = 20

    def __init__(self, preset=None, base_url=None, model=None, keychain_service=None, timeout=120):
        self.preset = preset or os.environ.get("OKUMA_API_PRESET") or "groq"
        p = PRESETS.get(self.preset, PRESETS["custom"])
        self.p = p
        self.name = self.preset                 # cache key and messages: "groq" keeps the cache of earlier versions
        self.label = p["name"]
        self.url = (base_url or os.environ.get("OKUMA_API_URL") or p["url"]).rstrip("/")
        env_model = os.environ.get("OKUMA_GROQ_MODEL") if self.preset == "groq" else None
        self.model = model or os.environ.get("OKUMA_API_MODEL") or env_model or p["model"]
        self.services = [keychain_service or (os.environ.get("OKUMA_GROQ_KEYCHAIN") if self.preset == "groq" else None)
                         or key_service(self.preset)] + ([GROQ_LEGACY] if self.preset == "groq" else [])
        self.service = self.services[0]
        self.timeout = timeout
        self.format = p.get("format", "none")
        self._key = None
        # cache key: a custom or local server is told apart by its address (two Ollama models of one name on two hosts)
        self.cache_name = self.name + ("@" + self.url.lower() if self.preset in ("custom", "ollama", "lmstudio") else "")

    def key(self):
        if self._key is None:
            self._key = os.environ.get("OKUMA_API_KEY", "")
            for service in ([] if self._key else self.services):
                r = subprocess.run(["/usr/bin/security", "find-generic-password", "-s", service, "-w"],
                                   capture_output=True, text=True)
                self._key = r.stdout.strip()
                if self._key:
                    break
            if not self._key and self.p.get("key"):
                raise EngineError(f"{self.label} key not found in the Keychain (service {self.service})", "no_key")
        return self._key

    def _error(self, code, body):
        """HTTP error -> EngineError with a code the window can explain."""
        low = body.lower()
        if code in (401, 403):
            return EngineError(f"{self.label} refused the key (HTTP {code})", "wrong_key")
        if code == 404 or (code == 400 and "model" in low and re.search(r"not found|does not exist|not exist|invalid model|unknown model|model_not_found", low)):
            return EngineError(f"{self.label}: no model named {self.model or '(empty)'} (HTTP {code})", "no_model")
        if code == 429:
            return EngineError(f"{self.label} limit reached (HTTP 429)", "limit")
        return EngineError(f"{self.label} HTTP {code}: {body[:160]}", "http")

    def chat(self, messages, schema=None):
        """One chat completion -> the reply text. 429: waits as long as the server says (up to 3 times). A server that
        rejects response_format (HTTP 400 naming it) is asked once more without it."""
        if not self.url:
            raise EngineError("No base URL for the OpenAI-compatible engine", "no_url")
        if not self.model:
            raise EngineError(f"No model chosen for {self.label}", "no_model")
        body = {"model": self.model, "messages": messages, **self.p.get("extra", {})}
        if schema and self.format == "schema":
            body["response_format"] = {"type": "json_schema", "json_schema": {"name": "translation", "strict": True, "schema": schema}}
        elif schema and self.format == "object":
            body["response_format"] = {"type": "json_object"}
        # Groq's CDN answers 403 to Python's default User-Agent (measured)
        headers = {"Content-Type": "application/json", "User-Agent": "bilingual-reader/1.0"}
        if self.key():
            headers["Authorization"] = f"Bearer {self.key()}"
        for attempt in range(5):
            req = urllib.request.Request(self.url + "/chat/completions", data=json.dumps(body).encode(), headers=headers)
            try:
                with API_OPENER.open(req, timeout=self.timeout) as f:
                    d = json.load(f)
                return d["choices"][0]["message"]["content"] or ""
            except urllib.error.HTTPError as e:
                text = e.read().decode("utf-8", "replace")
                if e.code == 429 and attempt < 3:              # minute limit: wait as long as the server says
                    time.sleep(min(float(e.headers.get("retry-after") or 10), 60))
                    continue
                if e.code == 400 and "response_format" in body and re.search(r"response_format|json_schema|json_object", text):
                    body.pop("response_format")
                    continue
                raise self._error(e.code, text)
            except urllib.error.URLError as e:
                refused = isinstance(e.reason, ConnectionRefusedError) or "refused" in str(e.reason).lower()
                if refused:
                    raise EngineError(f"{self.label}: no server at {self.url} (is it running?)", "not_running")
                if isinstance(e.reason, TimeoutError):
                    raise EngineError(f"{self.label} did not answer in time", "timeout")
                raise EngineError(f"{self.label} not reachable ({e.reason})", "network")
            except TimeoutError:                           # a read timeout comes unwrapped, not as URLError (measured)
                raise EngineError(f"{self.label} did not answer in time", "timeout")
            except (KeyError, IndexError, ValueError) as e:
                raise EngineError(f"{self.label}: unexpected answer ({e})", "http")
        raise EngineError(f"{self.label} limit reached", "limit")

    @engine_errors
    def translate(self, src, tgt, items, before=(), after=()):
        schema = {"type": "object", "additionalProperties": False, "required": ["s"], "properties": {"s": {
            "type": "array", "items": {"type": "object", "additionalProperties": False, "required": ["id", "t"],
                                       "properties": {"id": {"type": "string"}, "t": {"type": "string"}}}}}}
        return parse_reply(self.chat([{"role": "system", "content": instructions(src, tgt)},
                                      {"role": "user", "content": payload(items, before, after)}], schema))

    def close(self):
        pass


class Groq(OpenAICompatible):
    """The Groq preset (punctuate.py and older settings use this name)."""
    def __init__(self, model=None, keychain_service=None, timeout=120):
        super().__init__("groq", model=model, keychain_service=keychain_service, timeout=timeout)


class Claude:
    """One `claude -p` process = one conversation for the whole document."""
    name = "claude"
    batch = 40

    def __init__(self, host=None, model=None, timeout=240):
        self.host = host if host is not None else os.environ.get("OKUMA_CLAUDE_HOST", "")
        self.model = model or os.environ.get("OKUMA_CLAUDE_MODEL", "sonnet")
        self.timeout = timeout
        self.proc, self.lines, self.lang_pair = None, None, None

    def _start(self):
        flags = (f'-p --input-format stream-json --output-format stream-json --verbose --tools "" '
                 f'--no-session-persistence --model {self.model}')
        # the same lookup as the status check: on this Mac cli_path, over SSH the remote PATH with its usual places
        if self.host:
            cmd = SSH + [self.host, f'cd "$(mktemp -d)" && {REMOTE_PATH}; env -u ANTHROPIC_API_KEY claude {flags}']
            env, cwd = None, None
        else:
            claude = cli_path("claude")
            if not claude:
                raise EngineError("claude not found (install Claude Code)", "missing")
            # An API key in the environment takes precedence over the subscription: removed on purpose
            env = {k: v for k, v in os.environ.items() if k != "ANTHROPIC_API_KEY"}
            cwd = tempfile.mkdtemp(prefix="okuma-claude-")
            cmd = ["/bin/sh", "-c", f'exec "{claude}" {flags}']
        # stderr into a file: an unread pipe fills up and blocks claude
        self.err = tempfile.TemporaryFile(mode="w+")
        self.proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=self.err,
                                     text=True, bufsize=1, env=env, cwd=cwd)
        self.lines = queue.Queue()

        def pump(stream):
            for line in stream:
                self.lines.put(line)
            self.lines.put(None)
        threading.Thread(target=pump, args=(self.proc.stdout,), daemon=True).start()

    def _ask(self, text):
        if self.proc is None or self.proc.poll() is not None:
            self._start()
        msg = {"type": "user", "message": {"role": "user", "content": text}}
        try:
            self.proc.stdin.write(json.dumps(msg, ensure_ascii=False) + "\n")
            self.proc.stdin.flush()
        except BrokenPipeError:
            raise EngineError("Claude process ended: " + self._stderr())
        deadline = time.time() + self.timeout
        while True:
            try:
                line = self.lines.get(timeout=max(1, deadline - time.time()))
            except queue.Empty:
                self.close()
                raise EngineError("Claude did not answer in time")
            if line is None:
                raise EngineError("Claude process ended: " + self._stderr())
            try:
                d = json.loads(line)
            except ValueError:
                continue
            if d.get("type") == "result":
                res = d.get("result") or ""
                if d.get("is_error") or re.search(r"(?i)failed to authenticate|not logged in|oauth", res[:200]):
                    raise EngineError("Claude: " + res[:200])
                return res

    def _stderr(self):
        try:
            self.err.seek(0)
            return (self.err.read() or "")[-300:].strip()
        except Exception:
            return ""

    @engine_errors
    def translate(self, src, tgt, items, before=(), after=()):
        if self.lang_pair != (src, tgt):
            head = instructions(src, tgt) + ("\nNew target language from now on." if self.lang_pair else "")
            self.lang_pair = (src, tgt)
        else:
            head = f"Next part of the same document, same rules ({LANG_NAME[src]} -> {LANG_NAME[tgt]}):"
        # Earlier batches are already in the conversation: no context sentences are sent
        reply = self._ask(head + "\n" + payload(items))
        try:
            return parse_reply(reply)
        except ValueError:
            reply = self._ask("Your last reply was not valid JSON. Send only the JSON object for the same items.")
            return parse_reply(reply)

    def close(self):
        if self.proc and self.proc.poll() is None:
            try:
                self.proc.stdin.close()
                self.proc.wait(timeout=10)
            except Exception:
                self.proc.kill()
        self.proc = None
        self.lang_pair = None


class Apple:
    name = "apple"
    batch = 200

    def __init__(self, helper=None):
        self.helper = helper or os.path.join(HERE, "bin", "apple-text")

    @engine_errors
    def translate(self, src, tgt, items, before=(), after=()):
        if not os.access(self.helper, os.X_OK):
            raise EngineError(f"Apple helper missing ({self.helper})")
        req = {"src": src, "tgt": tgt, "items": [{"id": i["id"], "t": i["t"]} for i in items]}
        r = subprocess.run([self.helper, "translate"], input=json.dumps(req, ensure_ascii=False), capture_output=True,
                           text=True, timeout=600)
        try:
            d = json.loads(r.stdout or "{}")
        except ValueError:
            raise EngineError("Apple helper: " + (r.stderr or r.stdout)[:200])
        if "error" in d:
            raise EngineError("Apple Translation: " + d["error"])
        return {x["id"]: x["t"] for x in d.get("items", [])}

    def close(self):
        pass


# CLI engines (Claude Code, Codex): where the program is, and whether it can work -------------------------------------
CLI_PATHS = {"claude": ["~/.local/bin/claude", "/opt/homebrew/bin/claude", "/usr/local/bin/claude"],
             "codex": ["/opt/homebrew/bin/codex", "/usr/local/bin/codex", "~/.local/bin/codex"]}
CLI_STATUS = {"claude": ["auth", "status"], "codex": ["login", "status"]}
REMOTE_PATH = 'PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"'
SSH = ["/usr/bin/ssh", "-o", "BatchMode=yes", "-o", "ClearAllForwardings=yes", "-o", "ConnectTimeout=10"]


def cli_path(name):
    """Path of claude or codex on this Mac, or None (OKUMA_CLAUDE_PATH / OKUMA_CODEX_PATH first: tests)."""
    env = os.environ.get(f"OKUMA_{name.upper()}_PATH")
    if env:
        return env if os.access(env, os.X_OK) else None
    for p in CLI_PATHS[name]:
        p = os.path.expanduser(p)
        if os.access(p, os.X_OK):
            return p
    return shutil.which(name)


def parse_status(name, rc, out):
    """Output of `claude auth status` / `codex login status` (or of ssh running it) -> (state, detail).
    state: active | login | missing | unreachable | error."""
    t = (out or "").strip()
    low = t.lower()
    if rc == 127 or re.search(r"command not found|no such file or directory", low):
        return "missing", ""
    if rc == 255 and re.search(r"ssh:|could not resolve|connection refused|timed out|permission denied \(", low):
        return "unreachable", t.splitlines()[-1][:200] if t else "ssh failed"
    if name == "claude" and "{" in t:
        try:
            d = json.loads(t[t.find("{"):t.rfind("}") + 1])
            if d.get("loggedIn"):
                return "active", d.get("authMethod", "")
            return "login", ""
        except ValueError:
            pass
    if re.search(r"not logged in|please log ?in|login required|invalid api key|unauthori[sz]ed|authentication failed|token (has )?expired", low):
        return "login", ""
    if rc == 0 and (name != "codex" or "logged in" in low):
        return "active", t.splitlines()[0][:120] if t else ""
    return "error", t.splitlines()[-1][:200] if t else f"exit {rc}"


def status(name, host=""):
    """Is the CLI engine ready on this Mac or on an SSH host? The cheapest reliable check: its own auth status command
    (no model call, no quota). -> {"state", "detail"}"""
    args = CLI_STATUS[name]
    env = {k: v for k, v in os.environ.items() if k != "ANTHROPIC_API_KEY"}
    if host:
        cmd = SSH + [host, f"{REMOTE_PATH}; env -u ANTHROPIC_API_KEY {name} {' '.join(args)}"]
    else:
        path = cli_path(name)
        if not path:
            return {"state": "missing", "detail": ""}
        cmd = [path] + args
        env["PATH"] = "/opt/homebrew/bin:/usr/local/bin:" + env.get("PATH", "/usr/bin:/bin")
        if name == "codex":
            env["CODEX_HOME"] = codex_home()[0]                # the same login the engine uses
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=25, env=env, stdin=subprocess.DEVNULL)
    except subprocess.TimeoutExpired:
        return {"state": "error", "detail": "no answer in 25 s"}
    except OSError as e:
        return {"state": "missing", "detail": str(e)}
    state, detail = parse_status(name, r.returncode, (r.stdout or "") + "\n" + (r.stderr or ""))
    return {"state": state, "detail": detail}


CODEX_INSTRUCTIONS = ("You are a translation engine inside a reading app. Translate exactly what the user message asks and "
                      "reply only with the JSON it asks for. Never run commands, read files or use tools.")
# Codex's own agent context is left out: its base instructions (replaced by CODEX_INSTRUCTIONS), skills, permissions,
# apps, environment and collaboration texts, plugins and sub-agents. Measured with codex-cli 0.172.0, one sentence:
# 36,571 input tokens / 5.6 s per turn with everything, 8,861 / 3.4 s without. resume needs every flag again.
CODEX_FLAGS = ["-c", "skills.include_instructions=false", "-c", "include_permissions_instructions=false",
               "-c", "include_apps_instructions=false", "-c", "include_environment_context=false",
               "-c", "include_collaboration_mode_instructions=false", "-c", "project_doc_max_bytes=0",
               "--disable", "plugins", "--disable", "apps", "--disable", "multi_agent"]


def codex_home():
    """The app's own CODEX_HOME: the user's global ~/.codex/AGENTS.md (personal rules) would otherwise go with every
    translation; no setting turns it off, only another CODEX_HOME. It holds the short instruction file, the sessions of
    our documents and auth.json as a symlink to the user's login. Codex may replace auth.json with a file when it
    refreshes the token: a newer file is copied back to the user's login, then the symlink is made again."""
    import app_paths
    real_home = os.environ.get("OKUMA_REAL_CODEX_HOME") or os.path.expanduser("~/.codex")
    real = os.path.join(real_home, "auth.json")
    home = os.environ.get("OKUMA_CODEX_HOME") or os.path.join(
        os.path.expanduser("~/Library/Application Support"), app_paths.APP_ID, "codex-home")
    os.makedirs(home, exist_ok=True)
    ours = os.path.join(home, "auth.json")
    if os.path.isfile(ours) and not os.path.islink(ours):
        if not os.path.exists(real) or os.path.getmtime(ours) > os.path.getmtime(real):
            tmp = real + ".bilingual-reader.tmp"
            shutil.copy2(ours, tmp); os.replace(tmp, real)
        os.remove(ours)
    if os.path.islink(ours) and os.readlink(ours) != real:
        os.remove(ours)
    if not os.path.lexists(ours) and os.path.exists(real):
        os.symlink(real, ours)
    instr = os.path.join(home, "translation-instructions.md")
    if not os.path.exists(instr) or open(instr, encoding="utf-8").read() != CODEX_INSTRUCTIONS:
        with open(instr, "w", encoding="utf-8") as f:
            f.write(CODEX_INSTRUCTIONS)
    return home, instr


class Codex:
    """`codex exec` with the user's ChatGPT login (no API key). One Codex session per document: the first batch starts
    it (`codex exec --json`, the id comes in thread.started), later batches continue it (`codex exec resume <id>`), so
    earlier sentences stay in context. The prompt goes in on stdin ("-"). On this Mac it runs in the app's own
    CODEX_HOME with a short instruction file and without Codex's agent context (CODEX_FLAGS, codex_home). Over SSH
    (OKUMA_CODEX_HOST) the same flags go along; the other computer's CODEX_HOME stays."""
    name = "codex"
    batch = 60

    def __init__(self, host=None, model=None, timeout=300):
        self.host = host if host is not None else os.environ.get("OKUMA_CODEX_HOST", "")
        self.model = model or os.environ.get("OKUMA_CODEX_MODEL", "")
        self.timeout = timeout
        self.thread, self.lang_pair, self.cwd = None, None, None

    def _cmd(self, instr):
        flags = (["-c", f"model_instructions_file={instr}"] if instr else []) + CODEX_FLAGS
        if self.thread:
            args = ["exec", "resume", "--skip-git-repo-check", "--json"] + flags + [self.thread, "-"]
        else:
            args = ["exec", "--skip-git-repo-check", "--sandbox", "read-only", "--color", "never", "--json"] + flags \
                + (["-m", self.model] if self.model else []) + ["-"]
        if self.host:
            return SSH + [self.host, f'cd "$(mktemp -d)" && {REMOTE_PATH}; codex ' + " ".join(shlex.quote(a) for a in args)], None
        path = cli_path("codex")
        if not path:
            raise EngineError("codex not found (install the Codex CLI)", "missing")
        if self.cwd is None:
            self.cwd = tempfile.mkdtemp(prefix="okuma-codex-")
        return [path] + args, self.cwd

    def _ask(self, text):
        env = dict(os.environ)
        env["PATH"] = "/opt/homebrew/bin:/usr/local/bin:" + env.get("PATH", "/usr/bin:/bin")
        instr = None
        if not self.host:
            env["CODEX_HOME"], instr = codex_home()
        cmd, cwd = self._cmd(instr)
        try:
            r = subprocess.run(cmd, input=text, capture_output=True, text=True, timeout=self.timeout, cwd=cwd, env=env)
        except subprocess.TimeoutExpired:
            raise EngineError("Codex did not answer in time", "timeout")
        finally:
            if not self.host:
                codex_home()                                   # a token refresh may have replaced the symlink
        reply, failure = None, ""
        for line in r.stdout.splitlines():
            try:
                d = json.loads(line)
            except ValueError:
                continue
            if d.get("type") == "thread.started":
                self.thread = self.thread or d.get("thread_id")
            elif d.get("type") == "item.completed" and (d.get("item") or {}).get("type") == "agent_message":
                reply = d["item"].get("text", "")
            elif d.get("type") in ("turn.failed", "error"):
                failure = json.dumps(d.get("error") or d.get("message") or d)[:300]
        if reply is None:
            detail = failure or (r.stderr or "").strip()[-300:] or f"exit {r.returncode}"
            state, _ = parse_status("codex", r.returncode, detail)
            raise EngineError("Codex: " + detail, "login" if state == "login" else ("missing" if state == "missing" else "error"))
        return reply

    @engine_errors
    def translate(self, src, tgt, items, before=(), after=()):
        if self.lang_pair != (src, tgt):
            head = instructions(src, tgt) + ("\nNew target language from now on." if self.lang_pair else "")
            self.lang_pair = (src, tgt)
        else:
            head = f"Next part of the same document, same rules ({LANG_NAME[src]} -> {LANG_NAME[tgt]}):"
        head = "Do not run commands or read files; only translate.\n" + head
        reply = self._ask(head + "\n" + payload(items))
        try:
            return parse_reply(reply)
        except ValueError:
            return parse_reply(self._ask("Your last reply was not valid JSON. Send only the JSON object for the same items."))

    def close(self):
        if self.cwd and os.path.isdir(self.cwd) and not os.listdir(self.cwd):
            os.rmdir(self.cwd)
        self.thread, self.lang_pair, self.cwd = None, None, None


class Mock:
    """Test engine: '[tgt] text'. OKUMA_MOCK_FAULT=drop|merge|badjson|same|fail applies to the FIRST call only
    (OKUMA_MOCK_FAULT_ALL=1: to every call)."""
    name = "mock"
    batch = 5

    def __init__(self):
        self.calls = 0

    @engine_errors
    def translate(self, src, tgt, items, before=(), after=()):
        self.calls += 1
        time.sleep(float(os.environ.get("OKUMA_MOCK_DELAY", "0")))   # tests of the Stop button
        fault = os.environ.get("OKUMA_MOCK_FAULT", "")
        if self.calls > 1 and os.environ.get("OKUMA_MOCK_FAULT_ALL") != "1":
            fault = ""
        if fault == "fail":
            raise EngineError("mock engine unavailable")
        if fault == "badjson":
            return parse_reply("this is not json")
        out = {i["id"]: f"[{tgt}] {i['t']}" for i in items}
        if fault == "drop" and items:
            out.pop(items[-1]["id"])
        elif fault == "merge" and len(items) >= 2:
            a, b = items[0]["id"], items[1]["id"]
            out[a] = out[a] + " " + out.pop(b)
        elif fault == "same" and items:
            out[items[0]["id"]] = items[0]["t"]
        return out

    def close(self):
        pass


def make(name, **kw):
    return {"groq": Groq, "openai": OpenAICompatible, "claude": Claude, "codex": Codex, "apple": Apple, "mock": Mock}[name](**kw)


def test_api(preset=None, url=None, model=None):
    """The Settings Test button: one tiny request. -> {"state": ok | wrong_key | no_model | not_running | no_key | ..., "detail"}"""
    try:
        e = OpenAICompatible(preset, base_url=url, model=model, timeout=30)
        reply = e.chat([{"role": "user", "content": "Reply with the single word OK."}])
        return {"state": "ok", "detail": reply.strip()[:60]}
    except EngineError as e:
        return {"state": e.code, "detail": str(e)}


def main(argv):
    """translate_engines.py status claude|codex [--host H]      -> JSON {"state", "detail"} (no model call)
       translate_engines.py test openai [--preset P] [--url U] [--model M]   -> JSON {"state", "detail"} (one tiny request)"""
    opts = {argv[i][2:]: argv[i + 1] for i in range(2, len(argv) - 1, 2) if argv[i].startswith("--")}
    if len(argv) >= 2 and argv[0] == "status" and argv[1] in CLI_STATUS:
        print(json.dumps(status(argv[1], opts.get("host", ""))))
        return 0
    if len(argv) >= 2 and argv[0] == "test" and argv[1] in ("openai", "groq"):
        print(json.dumps(test_api(opts.get("preset") or (argv[1] if argv[1] == "groq" else None), opts.get("url"), opts.get("model")), ensure_ascii=False))
        return 0
    print(main.__doc__)
    return 2


if __name__ == "__main__":
    import sys
    sys.exit(main(sys.argv[1:]))
