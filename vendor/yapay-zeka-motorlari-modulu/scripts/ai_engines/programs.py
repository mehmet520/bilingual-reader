"""programs.py - the engines that are programs: what Claude Code (claude.py) and Codex (codex.py) have in common, on this Mac or over SSH on another computer, and
any command that reads the prompt on stdin and writes the reply."""
import glob
import json
import os
import re
import shlex
import shutil

from .api import PROVIDERS
from .bounds import Bounds
from .engine import Engine, Reply, Request
from .errors import (APITimeoutError, AuthenticationError, ContextWindowExceededError, EngineError, InternalServerError, NotFoundError, NotInstalledError,
                     RateLimitError)
from .files import Group

# An app opened from Finder has a short PATH, so the usual places are listed: the native installer (~/.local/bin), Homebrew, npm, nvm
PATHS = {"claude": ["~/.local/bin/claude", "/opt/homebrew/bin/claude", "/usr/local/bin/claude", "~/.npm-global/bin/claude", "~/.claude/local/claude",
                    "~/.nvm/versions/node/*/bin/claude"],
         "codex": ["/opt/homebrew/bin/codex", "/usr/local/bin/codex", "~/.local/bin/codex"]}
STATUS = {"claude": ["auth", "status"], "codex": ["login", "status"]}
REMOTE_PATH = 'PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"'
SSH = ["/usr/bin/ssh", "-o", "BatchMode=yes", "-o", "ClearAllForwardings=yes", "-o", "ConnectTimeout=10"]
# An API key in the environment takes precedence over the subscription, and no program needs the keys of other companies: none of them is handed on
SECRET_NAMES = sorted({p["envKey"] for p in PROVIDERS.values() if p.get("envKey")} | {"ANTHROPIC_AUTH_TOKEN", "CODEX_API_KEY", "GOOGLE_API_KEY"})
SYSTEM = ("You answer requests of an app. Answer exactly what the user message asks for and reply with nothing else. Never run commands, read files or "
          "use tools.")


def over_ssh(host, args):
    """The ssh command that runs a program in an empty folder of the other computer, deleted afterwards, without the keys in the environment there"""
    command = "env " + " ".join("-u " + n for n in SECRET_NAMES) + " " + " ".join(map(shlex.quote, args))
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
        env = {k: v for k, v in os.environ.items() if k not in SECRET_NAMES}
        env["PATH"] = "/opt/homebrew/bin:/usr/local/bin:" + env.get("PATH", "/usr/bin:/bin")
        return env

    def status(self):
        """Ready or not, asked from the program's own status command (no model call, no quota) -> {"state", "detail"}, for a missing Claude login on
        this Mac also "command" (what to type in Terminal)"""
        args, path = STATUS[self.kind], None
        if self.host:
            cmd = over_ssh(self.host, [self.kind] + args)
        else:
            try:
                path = self.path()
            except NotInstalledError:
                return {"state": "missing", "detail": ""}
            cmd = [path] + args
        try:
            code, text, said = finish(self, Request("", timeout=25), cmd, "", None, self.environment())
        except APITimeoutError:
            return {"state": "error", "detail": "no answer in 25 s"}
        except NotInstalledError as e:
            return {"state": "missing", "detail": str(e)}
        state, detail = parse_status(self.kind, code, text + "\n" + said)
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
        req = Request(prompt, self.system, schema, images, max_tokens, timeout, Bounds.of(deadline, self.engine.run.stop))
        return self.engine._asked(lambda: self.send(req), req, allow_truncated)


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
        rc, out, err = finish(self, req, ["/bin/sh", "-c", self.command], (req.system + "\n\n" if req.system else "") + req.prompt)
        if rc:
            raise failure(self.name, self.label, err.strip() or out.strip(), rc)
        return Reply(out)


def started(engine, cmd, cwd, env):
    """The program as a Group: whatever happens, it ends together with the processes it started"""
    try:
        return Group(cmd, cwd=cwd, env=env)
    except OSError as e:
        raise NotInstalledError(f"{engine.label} could not be started ({e})", "missing", engine=engine.name)


def finish(engine, req, cmd, text, cwd=None, env=None):
    """Runs a program with the text on its stdin until it ends, the time is over or the host stops -> (exit code, stdout, stderr)"""
    bounds = engine._request(req)
    with started(engine, cmd, cwd, env) as g:
        try:
            g.write(text)
            g.end_input()
            out = "".join(g.output(bounds.check))
            code = g.code(bounds.check)
        except APITimeoutError:
            raise APITimeoutError(f"{engine.label} did not answer in time", engine=engine.name)
    return code, out, g.error_text()
