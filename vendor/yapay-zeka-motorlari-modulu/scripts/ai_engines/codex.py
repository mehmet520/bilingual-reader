"""codex.py - Codex with the user's ChatGPT subscription: `codex exec --json`, then `codex exec resume`."""
import contextlib
import fcntl
import json
import os
import shutil
import tempfile

from . import images
from .engine import Reply, Usage
from .files import whole, write_whole
from .programs import SYSTEM, Program, Talk, failure, finish, over_ssh

# Codex's own agent context is left out: its base instructions (replaced by SYSTEM), skills, permissions, apps, environment and collaboration texts, plugins
# and sub-agents. Measured with codex-cli 0.172.0, one sentence: 36,571 input tokens / 5.6 s per turn with everything, 8,861 / 3.4 s without. resume needs
# every flag again.
FLAGS = ["-c", "skills.include_instructions=false", "-c", "include_permissions_instructions=false",
         "-c", "include_apps_instructions=false", "-c", "include_environment_context=false",
         "-c", "include_collaboration_mode_instructions=false", "-c", "project_doc_max_bytes=0",
         "--disable", "plugins", "--disable", "apps", "--disable", "multi_agent"]


@contextlib.contextmanager
def locked(path):
    """One process at a time: several jobs of the user share the folder"""
    with open(path, "a") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        yield


def give_back(taken, real):
    """A login Codex renewed goes to the user's own login file, when it is the newer one; only the user may read it, also when there was none before.
    A symlink (to a login file of before) just goes"""
    if not os.path.islink(taken) and (not os.path.exists(real) or os.path.getmtime(taken) > os.path.getmtime(real)):
        mask = os.umask(0o077)
        try:
            with whole(real) as tmp:
                shutil.copyfile(taken, tmp)
        finally:
            os.umask(mask)
    os.remove(taken)


class Codex(Program):
    """The first question starts a session (the id comes in thread.started), later ones continue it. On this Mac it runs in a CODEX_HOME of its own: the user's
    global ~/.codex/AGENTS.md (personal rules) would otherwise go with every question, and no setting turns it off. config: home, login_home (the user's ~/.codex)"""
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
        """-> (the engine's CODEX_HOME, its instruction file). auth.json there is a symlink to the user's login. Codex may replace it with a file when it renews the
        login, at any moment and for any job: that file is taken away under another name first, so that nothing written after that is lost, and then given back."""
        login = self.config.get("login_home") or os.path.expanduser("~/.codex")
        home = self.config.get("home") or os.path.expanduser("~/Library/Application Support/ai-engines/codex-home")
        real, ours, instructions = os.path.join(login, "auth.json"), os.path.join(home, "auth.json"), os.path.join(home, "instructions.md")
        os.makedirs(home, exist_ok=True)
        with locked(os.path.join(home, ".lock")):
            taken = ours + ".taken"
            if os.path.lexists(taken):                       # a job that broke off in between
                give_back(taken, real)
            try:
                right = os.readlink(ours) == real
            except FileNotFoundError:
                right = True                                 # nothing there yet
            except OSError:
                right = False                                # a file: a renewed login
            if not right:
                os.rename(ours, taken)
                try:
                    give_back(taken, real)
                except OSError:                              # a full disk: the renewed login stays in use here
                    if not os.path.lexists(ours):
                        os.rename(taken, ours)
                    raise
            if os.path.exists(real):
                with contextlib.suppress(FileExistsError):   # there already, or Codex has just written a new one: the next time
                    os.symlink(real, ours)
            try:
                with open(instructions, encoding="utf-8") as f:
                    same = f.read() == SYSTEM
            except OSError:
                same = False
            if not same:
                write_whole(instructions, SYSTEM)
        return home, instructions

    class Conversation(Talk):
        def __init__(self, engine, system):
            super().__init__(engine, system)
            self.thread, self.cwd = None, None

        def send(self, req):
            e, pictures = self.engine, None
            text = req.prompt(not self.thread) if callable(req.prompt) else req.prompt
            args = ["exec"]
            if self.thread:
                args += ["resume", "--skip-git-repo-check"]
            else:
                text = req.system + "\n\n" + text if req.system else text
                args += ["--skip-git-repo-check", "--sandbox", "read-only", "--color", "never"]
            try:
                if req.images:
                    pictures = tempfile.mkdtemp(prefix="ai-engines-image-")
                    for n, (m, b) in enumerate(map(images.load, req.images)):
                        f = os.path.join(pictures, "%d.%s" % (n, m.split("/")[1]))
                        with open(f, "wb") as out:
                            out.write(b)
                        args += ["-i", f]
                args += ["--json"] + ([] if e.host else ["-c", f"model_instructions_file={e.home()[1]}"]) + FLAGS + (["-m", e.model] if e.model else [])
                args += [self.thread, "-"] if self.thread else ["-"]
                if e.host:
                    cmd = over_ssh(e.host, ["codex"] + args)
                else:
                    cmd = [e.path()] + args
                    self.cwd = self.cwd or tempfile.mkdtemp(prefix="ai-engines-codex-")
                try:
                    code, out, err = finish(e, req, cmd, text, self.cwd, e.environment())
                finally:
                    if not e.host:
                        e.home()                             # a renewed login may have replaced the symlink
            finally:
                if pictures:
                    shutil.rmtree(pictures, ignore_errors=True)
            return self.reply(code, out, err)

        def reply(self, code, out, err):
            """The turn's last message, when the turn was completed. A message may come before the turn fails, or be a word in between (phase "commentary"); an "error"
            counts unless the turn goes on to its end after it (Codex connects again by itself)."""
            text, end, why, used = None, None, "", {}
            for line in out.splitlines():
                try:
                    d = json.loads(line)
                except ValueError:
                    continue
                if not isinstance(d, dict):
                    continue
                kind, item = d.get("type"), d.get("item") or {}
                if kind == "thread.started":
                    self.thread = self.thread or d.get("thread_id")
                elif kind == "item.completed" and item.get("type") == "agent_message" and item.get("phase") != "commentary":
                    text = item.get("text", "")
                elif kind in ("turn.completed", "turn.failed", "error"):
                    end = kind
                    if kind == "turn.completed":
                        used = d.get("usage") or {}
                    else:
                        why = json.dumps(d.get("error") or d.get("message") or d, ensure_ascii=False)[:300]
            if text is None or code or end != "turn.completed":
                e = self.engine
                raise failure(e.name, e.label, why if end != "turn.completed" and why else err.strip()[-300:] or "the turn was not completed", code)
            return Reply(text, model=self.engine.model, usage=Usage(used.get("input_tokens"), used.get("output_tokens")))

        def close(self):
            if self.cwd:
                shutil.rmtree(self.cwd, ignore_errors=True)
            self.thread, self.cwd = None, None
