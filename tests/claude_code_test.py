"""claude_code_test.py - Claude Code in Settings > Components: an existing copy is used and never replaced; without one
Anthropic's installer script runs (saved first, /bin/bash, no API key, a time limit), the result is read from the installed
program, its signature is checked after. Everything happens in a temporary home folder with a fake install.sh (file://); the
user's own Claude Code and login are not read or changed.
Usage: python3 claude_code_test.py <project folder>"""
import io, json, os, shutil, sys, tempfile
from contextlib import redirect_stdout
K = sys.argv[1]
T = tempfile.mkdtemp(prefix="claude-code-test-"); HOME = os.path.join(T, "home"); os.makedirs(HOME)
for k in [k for k in os.environ if k.startswith(("OKUMA_CLAUDE", "OKUMA_HIDE"))]:
    del os.environ[k]
os.environ.update(HOME=HOME, PATH="/usr/bin:/bin", OKUMA_TOOLS=os.path.join(T, "tools"), ANTHROPIC_API_KEY="not-for-claude",
                  OKUMA_READER=os.path.join(K, "vendor", "bilingual-reader", "scripts"))
sys.path.insert(0, K)
import app_paths as P, components as C, translate_engines as E
P.HOME = HOME
# a Claude Code outside the home folder (Homebrew) would be found first: only the temporary home counts here
P.CLI_PATHS["claude"] = [p for p in P.CLI_PATHS["claude"] if p.startswith("~")]
bad = []


def check(name, ok, detail=""):
    if not ok:
        bad.append("%s %s" % (name, detail))


def program(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        f.write("#!/bin/sh\n" + text)
    os.chmod(path, 0o755)


def install():
    o = io.StringIO()
    with redirect_stdout(o):
        rc = C.main(["install", "claude"])
    return rc, [json.loads(x) for x in o.getvalue().splitlines()]


ran = os.path.join(T, "ran"); script = os.path.join(T, "install.sh")
C.CLAUDE_INSTALLER = "file://" + script
def installer(body):
    with open(script, "w") as f:
        f.write(body)
# the fake installer: like Anthropic's, it puts claude into ~/.local; the program answers --version and auth status
GOOD = '''#!/bin/bash
echo "installer key=[$ANTHROPIC_API_KEY] stdin=$(cat | wc -c | tr -d ' ')" >> "%s"
mkdir -p "$HOME/.local/bin" "$HOME/.local/share/claude/versions"
printf '#!/bin/sh\\ncase "$1" in --version) echo "9.8.7 (Claude Code)";; auth) echo "{\\\\"loggedIn\\\\": false}"; exit 1;; esac\\n' > "$HOME/.local/share/claude/versions/9.8.7"
chmod +x "$HOME/.local/share/claude/versions/9.8.7"; ln -sf "$HOME/.local/share/claude/versions/9.8.7" "$HOME/.local/bin/claude"
printf '\\033[32mInstallation complete!\\033[0m\\n'
''' % ran
target = os.path.join(HOME, ".local", "bin", "claude")

check("missing at first", P.path_of("claude") is None and E.status("claude")["state"] == "missing", P.path_of("claude"))
installer("<html>not available in your region</html>"); rc, ev = install()
check("an error page is not run", rc == 1 and "no installer" in ev[-1].get("detail", ""), ev[-1])
installer('#!/bin/bash\necho "Downloading..."\nprintf "\\033[31mChecksum verification failed\\033[0m\\n" >&2\nexit 1\n'); rc, ev = install()
check("the installer's failure is told (its last line)", rc == 1 and ev[-1].get("detail") == "Anthropic's installer: Checksum verification failed", ev[-1])
installer('#!/bin/bash\necho "Installation complete!"\n'); rc, ev = install()
check("success text without a program is a failure", rc == 1 and "Installation complete!" in ev[-1].get("detail", "") and not os.path.exists(target), ev[-1])
C.CLAUDE_TIMEOUT = 1; installer('#!/bin/bash\nsleep 30\n'); rc, ev = install()
check("time limit", rc == 1 and "did not finish" in ev[-1].get("detail", ""), ev[-1]); C.CLAUDE_TIMEOUT = 900
installer(GOOD); rc, ev = install()                   # the fake program carries no signature: installed, with a warning
check("installed (unsigned: a warning)", rc == 0 and ev[-1] == {"event": "done", "path": target}
      and any(e["event"] == "warning" and "not signed by Anthropic" in e["detail"] for e in ev), ev)
check("the installer gets no API key and no input", open(ran).read().splitlines() == ["installer key=[] stdin=0"], open(ran).read())
check("another publisher fails the signature check", C.signed_by("/bin/ls") is False)
check("version", C.version("claude", target) == "9.8.7")
check("not an app copy (it updates itself)", not P.is_app_copy(target))
check("the engine finds it and asks for a login", E.cli_path("claude") == target
      and E.status("claude") == {"state": "login", "detail": "", "command": "~/.local/bin/claude"}, E.status("claude"))
# an existing copy of any kind is used and left alone; the installer is not even downloaded
before = os.path.realpath(target); C.get = lambda u: check("an existing copy: nothing is downloaded", False)
rc, ev = install(); check("existing native copy kept", rc == 0 and ev == [{"event": "done", "path": target}] and os.path.realpath(target) == before, ev)
shutil.rmtree(os.path.join(HOME, ".local"))
for place in (".npm-global/bin/claude", ".nvm/versions/node/v24.1.0/bin/claude"):
    p = os.path.join(HOME, place); program(p, "echo '{\"loggedIn\": false}'; exit 1\n")
    rc, ev = install(); check("npm copy kept: " + place, rc == 0 and ev[-1].get("path") == p and not os.path.exists(target), ev)
    check("npm copy: plain command", E.status("claude").get("command") == "claude"); os.remove(p)
shutil.rmtree(T)
print("ok" if not bad else "; ".join(bad))
sys.exit(1 if bad else 0)
