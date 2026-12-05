# -*- coding: utf-8 -*-
"""translate_engines.py - translation engines for the reading-file worker.

Every engine translates a batch of items [{"id", "t"}] from one language to another and returns {id: text}.
Engines may return wrong or missing items; the caller (translate_doc.py) validates and retries.

  groq    Groq API, openai/gpt-oss-120b, json_schema strict, reasoning_effort low (measured 03.12.2026: half the tokens
          of medium, 0.4 s for 2 sentences). Key from the Keychain: service bilingual-reader-groq (Settings > Translation
          saves it there); an older install's service Dosya-Adlandirma-Groq is still read. Limits of the free tier: 8,000 tokens/min, 1,000 requests/day.
  claude  `claude -p` in ONE long-lived session per document (stream-json input): every batch is a new message in the
          same conversation, so earlier sentences stay in context. Runs on this Mac (default) or over SSH on another
          machine (Settings > Translation > Claude). The first turn is expensive (system prompt),
          later turns are cheap (measured 03.12.2026).
  apple   on-device Apple Translation through bin/apple-text (language packs must be installed).
  mock    deterministic fake for tests; faults are injected with OKUMA_MOCK_FAULT (drop, merge, badjson, same, fail).
"""
import json, os, queue, re, subprocess, tempfile, threading, time, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
LANG_NAME = {"de": "German", "tr": "Turkish", "en": "English", "es": "Spanish", "nl": "Dutch", "ar": "Arabic"}
PROMPT_VERSION = 1


class EngineError(Exception):
    """The engine cannot work at all (no key, not logged in, no network, language pack missing)."""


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
    return {str(x["id"]): str(x["t"]) for x in d.get("s", d.get("items", []))}


# ---------------------------------------------------------------------------------------------------------------------

class Groq:
    name = "groq"
    batch = 20

    def __init__(self, model=None, keychain_service=None, timeout=120):
        self.model = model or os.environ.get("OKUMA_GROQ_MODEL", "openai/gpt-oss-120b")
        # the app's service, then the one an older install used (the key keeps working without being moved)
        self.services = [keychain_service or os.environ.get("OKUMA_GROQ_KEYCHAIN") or "bilingual-reader-groq", "Dosya-Adlandirma-Groq"]
        self.service = self.services[0]
        self.timeout = timeout
        self._key = None

    def key(self):
        if self._key is None:
            for service in self.services:
                r = subprocess.run(["/usr/bin/security", "find-generic-password", "-s", service, "-w"],
                                   capture_output=True, text=True)
                self._key = r.stdout.strip()
                if self._key:
                    break
            if not self._key:
                raise EngineError(f"Groq key not found in the Keychain (service {self.service})")
        return self._key

    def translate(self, src, tgt, items, before=(), after=()):
        schema = {"type": "object", "additionalProperties": False, "required": ["s"], "properties": {"s": {
            "type": "array", "items": {"type": "object", "additionalProperties": False, "required": ["id", "t"],
                                       "properties": {"id": {"type": "string"}, "t": {"type": "string"}}}}}}
        body = {"model": self.model, "reasoning_effort": "low",
                "messages": [{"role": "system", "content": instructions(src, tgt)},
                             {"role": "user", "content": payload(items, before, after)}],
                "response_format": {"type": "json_schema", "json_schema": {"name": "translation", "strict": True,
                                                                           "schema": schema}}}
        # Groq's CDN answers 403 to Python's default User-Agent (measured)
        headers = {"Authorization": f"Bearer {self.key()}", "Content-Type": "application/json",
                   "User-Agent": "okuma-dosyasi/1.0"}
        for attempt in range(4):
            req = urllib.request.Request("https://api.groq.com/openai/v1/chat/completions",
                                         data=json.dumps(body).encode(), headers=headers)
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as f:
                    d = json.load(f)
                return parse_reply(d["choices"][0]["message"]["content"])
            except urllib.error.HTTPError as e:
                if e.code == 429 and attempt < 3:              # minute limit: wait as long as the server says
                    wait = float(e.headers.get("retry-after") or 10)
                    time.sleep(min(wait, 60))
                    continue
                if e.code in (401, 403):
                    raise EngineError(f"Groq refused the key (HTTP {e.code})")
                if e.code == 429:
                    raise EngineError("Groq limit reached (HTTP 429)")
                raise EngineError(f"Groq HTTP {e.code}")
            except urllib.error.URLError as e:
                raise EngineError(f"Groq not reachable ({e.reason})")
        raise EngineError("Groq limit reached")

    def close(self):
        pass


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
        if self.host:
            cmd = ["/usr/bin/ssh", "-o", "BatchMode=yes", "-o", "ClearAllForwardings=yes", "-o", "ConnectTimeout=10",
                   self.host, f'cd "$(mktemp -d)" && env -u ANTHROPIC_API_KEY ~/.local/bin/claude {flags}']
            env, cwd = None, None
        else:
            claude = os.environ.get("OKUMA_CLAUDE_PATH", os.path.expanduser("~/.local/bin/claude"))
            if not os.access(claude, os.X_OK):
                raise EngineError(f"claude not found ({claude})")
            # An API key in the environment takes precedence over the subscription: removed on purpose
            env = {k: v for k, v in os.environ.items() if k != "ANTHROPIC_API_KEY"}
            cwd = tempfile.mkdtemp(prefix="okuma-claude-")
            cmd = ["/bin/sh", "-c", f'exec "{claude}" {flags}']
        self.proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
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
            return (self.proc.stderr.read() or "")[-300:].strip()
        except Exception:
            return ""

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


class Mock:
    """Test engine: '[tgt] text'. OKUMA_MOCK_FAULT=drop|merge|badjson|same|fail applies to the FIRST call only
    (OKUMA_MOCK_FAULT_ALL=1: to every call)."""
    name = "mock"
    batch = 5

    def __init__(self):
        self.calls = 0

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
    return {"groq": Groq, "claude": Claude, "apple": Apple, "mock": Mock}[name](**kw)
