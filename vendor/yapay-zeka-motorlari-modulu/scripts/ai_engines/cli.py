"""cli.py - the engines that are programs: Claude Code and Codex with the user's subscription (no API key), on this Mac or over SSH on another
computer, and any command that reads the prompt on stdin and writes the reply."""
import glob
import json
import os
import queue
import re
import shlex
import shutil
import signal
import subprocess
import tempfile
import threading
import time

from . import images
from .engine import Engine, Reply, Request, Usage
from .errors import (APITimeoutError, AuthenticationError, Cancelled, ContextWindowExceededError, EngineError, InternalServerError, NotFoundError,
                     NotInstalledError, RateLimitError)
from .files import whole

# An app opened from Finder has a short PATH, so the usual places are listed: the native installer (~/.local/bin), Homebrew, npm, nvm
PATHS = {"claude": ["~/.local/bin/claude", "/opt/homebrew/bin/claude", "/usr/local/bin/claude", "~/.npm-global/bin/claude", "~/.claude/local/claude",
                    "~/.nvm/versions/node/*/bin/claude"],
         "codex": ["/opt/homebrew/bin/codex", "/usr/local/bin/codex", "~/.local/bin/codex"]}
STATUS = {"claude": ["auth", "status"], "codex": ["login", "status"]}
REMOTE_PATH = 'PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"'
SSH = ["/usr/bin/ssh", "-o", "BatchMode=yes", "-o", "ClearAllForwardings=yes", "-o", "ConnectTimeout=10"]
SYSTEM = ("You answer requests of an app. Answer exactly what the user message asks for and reply with nothing else. Never run commands, read files or "
          "use tools.")


def over_ssh(host, command):
    """The ssh command that runs a command in an empty folder of the other computer, deleted afterwards"""
    return SSH + [host, f'D="$(mktemp -d)" && cd "$D" && {REMOTE_PATH}; {command}; r=$?; cd / && rm -rf "$D"; exit $r']


def find(name):
    """Path of claude or codex on this Mac, or None"""
    for pattern in PATHS[name]:
        for p in sorted(glob.glob(os.path.expanduser(pattern)), reverse=True):
            if os.access(p, os.X_OK):
                return p
    return shutil.which(name)


def login_command(path):
    """What the user types in Terminal to start Claude Code and sign in. ~/.local/bin is not on macOS's default PATH, so a copy there is named with
    its folder (the plain name would be "command not found")."""
    local = os.path.expanduser("~/.local/bin/")
    return "~/.local/bin/" + path[len(local):] if path.startswith(local) else os.path.basename(path)


LOGIN = re.compile(r"not logged in|please log ?in|please run /login|login required|invalid api key|unauthori[sz]ed|failed to authenticate|authentication failed|"
                   r"(oauth )?token (has )?(expired|been revoked)", re.I)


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
            return ("active", d.get("authMethod", "")) if d.get("loggedIn") else ("login", "")
        except ValueError:
            pass
    if LOGIN.search(low):
        return "login", ""
    if rc == 0 and (name != "codex" or "logged in" in low):
        return "active", t.splitlines()[0][:120] if t else ""
    return "error", t.splitlines()[-1][:200] if t else f"exit {rc}"


def failure(name, label, text, rc=1):
    """What a program said when it gave no answer -> EngineError with its reason"""
    t = " ".join((text or "").split())[-300:] or f"exit {rc}"
    low = t.lower()
    said = f"{label}: {t}"
    if re.search(r"prompt is too long|context (window|length)|maximum context", low):
        return ContextWindowExceededError(said, engine=name)
    if re.search(r"usage limit|limit (reached|exceeded)|hit your .{0,20}limit|rate.?limit|quota|too many requests|\b429\b", low):
        return RateLimitError(said, engine=name, retry_after=float("inf"))       # a subscription's limit lasts hours: on to the next engine
    if re.search(r"overloaded|\b(500|502|503|529)\b|internal server error", low):
        return InternalServerError(said, "unavailable", engine=name)
    if re.search(r"model.{0,60}(not exist|not found|not supported|not available|may not have access)", low):
        return NotFoundError(said, engine=name)
    state, _ = parse_status(name, rc or 1, t)
    if state == "login":
        return AuthenticationError(said, "login", engine=name)
    if state in ("missing", "unreachable"):
        return NotInstalledError(said, state, engine=name)
    return EngineError(said, engine=name)


class Program(Engine):
    """What Claude Code and Codex have in common. config: host (an SSH computer; "": this Mac), model, path, timeout"""
    can = {**Engine.can, "images": True, "conversation": True}

    def __init__(self, name, config, run):
        super().__init__(name, config, run)
        self.host = config.get("host") or ""

    def path(self):
        p = self.config.get("path") or (self.run.find_cli or find)(self.kind)
        if not p or not os.access(p, os.X_OK):
            raise NotInstalledError(f"{self.label} not found (install {self.install})", "missing", engine=self.name)
        return p

    def environment(self):
        """Without an API key: one in the environment takes precedence over the subscription"""
        env = {k: v for k, v in os.environ.items() if k not in ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN")}
        env["PATH"] = "/opt/homebrew/bin:/usr/local/bin:" + env.get("PATH", "/usr/bin:/bin")
        return env

    def status(self):
        """Ready or not, asked from the program's own status command (no model call, no quota) -> {"state", "detail"}, for a missing Claude login on
        this Mac also "command" (what to type in Terminal)"""
        args, path = STATUS[self.kind], None
        if self.host:
            cmd = SSH + [self.host, f"{REMOTE_PATH}; env -u ANTHROPIC_API_KEY {self.kind} {' '.join(args)}"]
        else:
            try:
                path = self.path()
            except NotInstalledError:
                return {"state": "missing", "detail": ""}
            cmd = [path] + args
        try:
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=25, env=self.environment(), stdin=subprocess.DEVNULL)
        except subprocess.TimeoutExpired:
            return {"state": "error", "detail": "no answer in 25 s"}
        except OSError as e:
            return {"state": "missing", "detail": str(e)}
        state, detail = parse_status(self.kind, r.returncode, (r.stdout or "") + "\n" + (r.stderr or ""))
        out = {"state": state, "detail": detail}
        if state == "login" and self.kind == "claude" and path:
            out["command"] = login_command(path)
        return out

    def conversation(self, system=""):
        return self.Conversation(self, system)

    def _send(self, req):
        c = self.conversation(req.system)
        try:
            return c.send(req)
        finally:
            c.close()


class Talk:
    """A conversation with a program: ask() waits and retries as Engine.ask does"""

    def __init__(self, engine, system):
        self.engine, self.system = engine, system

    def ask(self, prompt, *, schema=None, images=(), timeout=None, deadline=None, allow_truncated=False, max_tokens=None):
        req = Request(prompt, self.system, schema, images, max_tokens, timeout, deadline)
        return self.engine._asked(lambda: self.send(req), req, allow_truncated)


class Claude(Program):
    """`claude -p`: one process is one conversation. --safe-mode and a short system prompt: the user's own rules (~/.claude/CLAUDE.md), skills, plugins
    and hooks are not loaded and do not go along with the text; signing in works as always (with --bare it does not: that skips the Keychain)."""
    kind, install, company, timeout = "claude", "Claude Code", "Anthropic", 240
    plain = False                                            # an older Claude Code that does not know the two options

    def __init__(self, name, config, run):
        super().__init__(name, config, run)
        self.label = config.get("label") or "Claude"
        self.model = config.get("model") or "sonnet"

    class Conversation(Talk):
        def __init__(self, engine, system):
            super().__init__(engine, system)
            self.proc, self.lines, self.cwd, self.err = None, None, None, None

        def start(self):
            e = self.engine
            flags = ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--tools", "", "--no-session-persistence", "--model", e.model]
            if not e.plain:
                flags += ["--safe-mode", "--system-prompt", SYSTEM]
            if e.host:
                cmd, env = over_ssh(e.host, "env -u ANTHROPIC_API_KEY claude " + " ".join(map(shlex.quote, flags))), None
            else:
                cmd, env = [e.path()] + flags, e.environment()
                self.cwd = tempfile.mkdtemp(prefix="ai-engines-claude-")        # empty: no CLAUDE.md of a project
            self.err = tempfile.TemporaryFile(mode="w+")     # a file: an unread pipe fills up and blocks claude
            try:
                self.proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=self.err, text=True, bufsize=1, env=env, cwd=self.cwd)
            except OSError as x:
                raise NotInstalledError(f"{e.label} could not be started ({x})", "missing", engine=e.name)
            self.lines = queue.Queue()

            def pump(stream, lines):
                for line in stream:
                    lines.put(line)
                lines.put(None)
            threading.Thread(target=pump, args=(self.proc.stdout, self.lines), daemon=True).start()

        def send(self, req):
            e = self.engine
            new = self.proc is None or self.proc.poll() is not None
            content = req.prompt(new) if callable(req.prompt) else req.prompt
            if new:
                self.close()
                self.start()
                if req.system:
                    content = req.system + "\n\n" + content  # once: it stays in the conversation
            if req.images:
                content = [{"type": "image", "source": {"type": "base64", "media_type": m, "data": images.b64(b)}} for m, b in map(images.load, req.images)] \
                    + [{"type": "text", "text": content}]
            try:
                self.proc.stdin.write(json.dumps({"type": "user", "message": {"role": "user", "content": content}}, ensure_ascii=False) + "\n")
                self.proc.stdin.flush()
            except (BrokenPipeError, OSError):
                return self.ended(req, new)
            end = time.monotonic() + e._left(req)
            while True:
                try:
                    line = self.lines.get(timeout=0.2)
                except queue.Empty:
                    if e.run.stop and e.run.stop():
                        self.close(kill=True)
                        raise Cancelled("stopped")
                    if time.monotonic() > end:
                        self.close(kill=True)
                        raise APITimeoutError(f"{e.label} did not answer in time", engine=e.name)
                    continue
                if line is None:
                    return self.ended(req, new)
                try:
                    d = json.loads(line)
                except ValueError:
                    continue
                if d.get("type") == "result":
                    text = d.get("result") or ""
                    # an answer may speak of logging in or of OAuth: only an error, or a text that is nothing but the message, is one
                    if d.get("is_error") or re.match(r"(not logged in|failed to authenticate|invalid api key)\b", text.strip(), re.I):
                        self.close()
                        raise failure(e.name, e.label, text or d.get("subtype"))
                    u = d.get("usage") or {}
                    return Reply(text, model=e.model, usage=Usage(sum(int(u.get(k) or 0) for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")),
                                                                  u.get("output_tokens")))

        def ended(self, req, new):
            """The process ended without an answer: the reason is on its stderr. One that had answered before and says nothing is started anew."""
            e, rc = self.engine, self.proc.wait(timeout=10)
            self.err.seek(0)
            said = self.err.read()
            self.close()
            if not e.plain and re.search(r"unknown (option|argument)", said, re.I):
                type(e).plain = True
                return self.send(req)
            if not new and not said.strip():
                return self.send(req)
            raise failure(e.name, e.label, said or "the process ended", rc)

        def close(self, kill=False):
            p, self.proc = self.proc, None
            if p and p.poll() is None:
                try:
                    p.stdin.close()
                    p.wait(timeout=0 if kill else 10)
                except (OSError, ValueError, subprocess.TimeoutExpired):
                    p.kill()
                    p.wait()
            if p:
                for s in (p.stdin, p.stdout):
                    try:
                        s.close()
                    except (OSError, ValueError):
                        pass
            if self.err:
                self.err.close()
                self.err = None
            if self.cwd:
                shutil.rmtree(self.cwd, ignore_errors=True)
                self.cwd = None


# Codex's own agent context is left out: its base instructions (replaced by SYSTEM), skills, permissions, apps, environment and collaboration texts, plugins
# and sub-agents. Measured with codex-cli 0.172.0, one sentence: 36,571 input tokens / 5.6 s per turn with everything, 8,861 / 3.4 s without. resume needs
# every flag again.
CODEX_FLAGS = ["-c", "skills.include_instructions=false", "-c", "include_permissions_instructions=false",
               "-c", "include_apps_instructions=false", "-c", "include_environment_context=false",
               "-c", "include_collaboration_mode_instructions=false", "-c", "project_doc_max_bytes=0",
               "--disable", "plugins", "--disable", "apps", "--disable", "multi_agent"]


class Codex(Program):
    """`codex exec` with the user's ChatGPT login. The first question starts a session (the id comes in thread.started), later ones continue it (`codex
    exec resume <id>`). On this Mac it runs in a CODEX_HOME of its own: the user's global ~/.codex/AGENTS.md (personal rules) would otherwise go with
    every question, and no setting turns it off. config: home, login_home (the user's ~/.codex)"""
    kind, install, company, timeout = "codex", "the Codex CLI", "OpenAI", 300

    def __init__(self, name, config, run):
        super().__init__(name, config, run)
        self.label = config.get("label") or "Codex"

    def environment(self):
        env = super().environment()
        if not self.host:
            env["CODEX_HOME"] = self.home()[0]
        return env

    def home(self):
        """-> (the engine's CODEX_HOME, its instruction file). auth.json there is a symlink to the user's login. Codex may replace it with a file when it
        refreshes the token: a newer file is copied back to the user's login, then the symlink is made again."""
        login = self.config.get("login_home") or os.path.expanduser("~/.codex")
        home = self.config.get("home") or os.path.expanduser("~/Library/Application Support/ai-engines/codex-home")
        real, ours = os.path.join(login, "auth.json"), os.path.join(home, "auth.json")
        os.makedirs(home, exist_ok=True)
        if os.path.isfile(ours) and not os.path.islink(ours):
            if not os.path.exists(real) or os.path.getmtime(ours) > os.path.getmtime(real):
                mask = os.umask(0o077)                       # only the user may read it, also when there was no login file before
                try:
                    with whole(real) as tmp:
                        shutil.copyfile(ours, tmp)
                finally:
                    os.umask(mask)
            os.remove(ours)
        if os.path.islink(ours) and os.readlink(ours) != real:
            os.remove(ours)
        if not os.path.lexists(ours) and os.path.exists(real):
            os.symlink(real, ours)
        instructions = os.path.join(home, "instructions.md")
        try:
            with open(instructions, encoding="utf-8") as f:
                same = f.read() == SYSTEM
        except OSError:
            same = False
        if not same:
            with open(instructions, "w", encoding="utf-8") as f:
                f.write(SYSTEM)
        return home, instructions

    class Conversation(Talk):
        def __init__(self, engine, system):
            super().__init__(engine, system)
            self.thread, self.cwd = None, None

        def send(self, req):
            e = self.engine
            flags = ([] if e.host else ["-c", f"model_instructions_file={e.home()[1]}"]) + CODEX_FLAGS
            text, tmp = req.prompt(not self.thread) if callable(req.prompt) else req.prompt, None
            if self.thread:
                args = ["exec", "resume", "--skip-git-repo-check", "--json"] + flags + [self.thread, "-"]
            else:
                text = req.system + "\n\n" + text if req.system else text
                args = ["exec", "--skip-git-repo-check", "--sandbox", "read-only", "--color", "never"]
                if req.images:
                    tmp = tempfile.mkdtemp(prefix="ai-engines-image-")
                    for n, (m, b) in enumerate(map(images.load, req.images)):
                        f = os.path.join(tmp, "%d.%s" % (n, m.split("/")[1]))
                        with open(f, "wb") as out:
                            out.write(b)
                        args += ["-i", f]
                args += ["--json"] + flags + (["-m", e.model] if e.model else []) + ["-"]
            if e.host:
                cmd = over_ssh(e.host, "codex " + " ".join(map(shlex.quote, args)))
            else:
                cmd = [e.path()] + args
                self.cwd = self.cwd or tempfile.mkdtemp(prefix="ai-engines-codex-")
            try:
                rc, out, err = finish(e, req, cmd, text, self.cwd, e.environment())
            finally:
                if not e.host:
                    e.home()                                 # a token refresh may have replaced the symlink
                if tmp:
                    shutil.rmtree(tmp, ignore_errors=True)
            reply, why, u = None, "", {}
            for line in out.splitlines():
                try:
                    d = json.loads(line)
                except ValueError:
                    continue
                if d.get("type") == "thread.started":
                    self.thread = self.thread or d.get("thread_id")
                elif d.get("type") == "item.completed" and (d.get("item") or {}).get("type") == "agent_message":
                    reply = d["item"].get("text", "")
                elif d.get("type") == "turn.completed":
                    u = d.get("usage") or {}
                elif d.get("type") in ("turn.failed", "error"):
                    why = json.dumps(d.get("error") or d.get("message") or d, ensure_ascii=False)[:300]
            if reply is None:
                raise failure(e.name, e.label, why or err.strip()[-300:], rc)
            return Reply(reply, model=e.model, usage=Usage(u.get("input_tokens"), u.get("output_tokens")))

        def close(self):
            if self.cwd:
                shutil.rmtree(self.cwd, ignore_errors=True)
            self.thread, self.cwd = None, None


class Command(Engine):
    """Any command that reads the prompt on stdin and writes the reply: "command:<shell command>" """
    timeout = 600

    def __init__(self, name, config, run):
        super().__init__(name, config, run)
        self.command = config.get("command") or name.partition(":")[2]
        self.label = config.get("label") or self.command.split()[0] if self.command.split() else name

    @property
    def local(self):
        return bool(self.config.get("local"))                # where a command sends the text is not known

    def _send(self, req):
        rc, out, err = finish(self, req, ["/bin/sh", "-c", self.command], (req.system + "\n\n" if req.system else "") + req.prompt, None, None)
        if rc:
            raise failure(self.name, self.label, err.strip() or out.strip(), rc)
        return Reply(out)


def finish(engine, req, cmd, text, cwd, env):
    """Runs a program with the text on its stdin until it ends, the time is over or the host stops -> (exit code, stdout, stderr). It gets a process group
    of its own: ended early, its children end with it (a shell's sleep, the program behind Codex's npm wrapper)"""
    end = time.monotonic() + engine._left(req)
    try:
        p = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, cwd=cwd, env=env, process_group=0)
    except OSError as e:
        raise NotInstalledError(f"{engine.label} could not be started ({e})", "missing", engine=engine.name)
    given = text
    try:
        while True:
            try:
                out, err = p.communicate(given, timeout=min(0.2, max(0.01, end - time.monotonic())) if engine.run.stop else max(0.01, end - time.monotonic()))
                return p.returncode, out, err
            except subprocess.TimeoutExpired:
                given = None                                 # the first call has it; communicate goes on with it
                if engine.run.stop and engine.run.stop():
                    raise Cancelled("stopped")
                if time.monotonic() >= end:
                    raise APITimeoutError(f"{engine.label} did not answer in time", engine=engine.name)
    finally:                                                 # also when the host's own signal handler ends the wait
        if p.poll() is None:
            try:
                os.killpg(p.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            p.wait()
            for s in (p.stdin, p.stdout, p.stderr):
                try:
                    s.close()
                except OSError:
                    pass
