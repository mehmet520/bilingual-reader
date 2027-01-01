"""claude.py - Claude Code with the user's subscription: `claude -p`, one process is one conversation."""
import json
import re
import shutil
import tempfile

from . import images
from .errors import APITimeoutError, NotInstalledError
from .engine import Reply, Usage
from .programs import SYSTEM, Program, Talk, failure, over_ssh, started

SINCE = "2.1.169"                                            # the first version with --safe-mode (its change log)


class Claude(Program):
    """--safe-mode and a short system prompt: the user's own rules (~/.claude/CLAUDE.md), skills, plugins and hooks are not loaded and do not go along with the
    text; signing in works as always (with --bare it does not: that skips the Keychain). A Claude Code that does not know them is told to be too old: without
    them the text would go together with what the user never meant to send."""
    kind, install, company, timeout = "claude", "Claude Code", "Anthropic", 240

    def __init__(self, name, config, run):
        super().__init__(name, config, run)
        self.label = config.get("label") or "Claude"
        self.model = config.get("model") or "sonnet"

    class Conversation(Talk):
        def __init__(self, engine, system):
            super().__init__(engine, system)
            self.group, self.lines, self.cwd = None, None, None

        def start(self):
            e = self.engine
            flags = ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--tools", "", "--no-session-persistence",
                     "--model", e.model, "--safe-mode", "--system-prompt", SYSTEM]
            if e.host:
                cmd, env = over_ssh(e.host, ["claude"] + flags), None
            else:
                cmd, env = [e.path()] + flags, e.environment()
                self.cwd = tempfile.mkdtemp(prefix="ai-engines-claude-")        # empty: no CLAUDE.md of a project
            self.group = started(e, cmd, self.cwd, env)

        def send(self, req):
            e, bounds = self.engine, self.engine._request(req)
            new = self.group is None or self.group.process.poll() is not None
            content = req.prompt(new) if callable(req.prompt) else req.prompt
            if req.images:
                pictures = [{"type": "image", "source": {"type": "base64", "media_type": m, "data": images.b64(b)}} for m, b in map(images.load, req.images)]
            try:
                if new:
                    self.close(0)
                    self.start()
                    if req.system:
                        content = req.system + "\n\n" + content  # once: it stays in the conversation
                if req.images:
                    content = pictures + [{"type": "text", "text": content}]
                self.group.write(json.dumps({"type": "user", "message": {"role": "user", "content": content}}, ensure_ascii=False) + "\n")
                for line in self.group.output(bounds.check):
                    try:
                        d = json.loads(line)
                    except ValueError:
                        continue
                    if isinstance(d, dict) and d.get("type") == "result":
                        return self.result(d)
                code = self.group.code(bounds.check)
            except APITimeoutError:
                self.close(0)
                raise APITimeoutError(f"{e.label} did not answer in time", engine=e.name)
            except BaseException:                            # a stop, also the host's own signal handler: the answer that is still coming belongs to nobody
                self.close(0)
                raise
            return self.ended(req, new, code)

        def result(self, d):
            text, e = d.get("result") or "", self.engine
            # an answer may speak of logging in or of OAuth: only an error, or a text that is nothing but the message, is one
            if d.get("is_error") or re.match(r"(not logged in|failed to authenticate|invalid api key)\b", text.strip(), re.I):
                raise failure(e.name, e.label, text or d.get("subtype"))
            u = d.get("usage") or {}
            read = sum(int(u.get(k) or 0) for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"))
            return Reply(text, model=e.model, usage=Usage(read, u.get("output_tokens")))

        def ended(self, req, new, code):
            """The program ended without an answer: the reason is on its error output. One that had answered before and says nothing is started anew."""
            e, group = self.engine, self.group
            self.close(0)
            said = group.error_text()
            if re.search(r"unknown (option|argument)[^\n]*--(safe-mode|system-prompt)", said, re.I):
                raise NotInstalledError(f"{e.label}: this Claude Code is too old, it needs version {SINCE} or later (in Terminal: claude update)", "outdated", engine=e.name)
            if not new and not said.strip():
                return self.send(req)
            raise failure(e.name, e.label, said or "the process ended", code)

        def close(self, grace=5):
            """grace: seconds Claude Code gets to end by itself, after an answer it may still be writing its own files"""
            group, self.group = self.group, None
            if group:
                group.end(grace)
            if self.cwd:
                shutil.rmtree(self.cwd, ignore_errors=True)
                self.cwd = None
