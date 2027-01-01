"""python3 -m ai_engines - the engines from the command line (scripts/ai-ask is the same as "ask").

  ask ENGINE[,ENGINE…] [--system TEXT] [--schema FILE] [--image FILE]… [--model M] [--local-only] < prompt     the answer on stdout; exit 1 and the reason on
      stderr when no engine answers. ENGINE: groq, openai, openrouter, mistral, gemini, anthropic, ollama, lmstudio, claude, codex, apple-model, "command:CMD"
  status ENGINE [--host H]           ready? asked without a question to the model -> JSON {"state", "detail"}
  test ENGINE|--all [--model M] [--url U]    one tiny question -> JSON {"state", "detail", …}; --all: every engine, one line each
  models ENGINE [--url U]            the model names -> JSON
  key ENGINE                         asks for an API key without showing it and keeps it in the Keychain
Keys: the Keychain entries of Bilingual Reader, File Namer and ai-engines-<provider>; GROQ_API_KEY and the like first. No key is ever printed."""
import argparse
import getpass
import json
import sys

from . import keys
from .api import PROVIDERS
from .engines import Engines
from .errors import EngineError
from .files import stoppable

SERVICES = ("bilingual-reader-{id}", "Dosya-Adlandirma-{Name}", "ai-engines-{id}")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="ai_engines", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("ask", "status", "test", "models", "key"):
        p = sub.add_parser(name)
        p.add_argument("engine", nargs="?" if name == "test" else None)
        if name in ("ask", "test", "models"):
            p.add_argument("--model")
            p.add_argument("--url")
        if name in ("ask", "status"):
            p.add_argument("--host")
        if name == "ask":
            p.add_argument("--system", default="")
            p.add_argument("--schema")
            p.add_argument("--image", action="append", default=[])
            p.add_argument("--local-only", action="store_true")
            p.add_argument("--timeout", type=float)
        if name == "test":
            p.add_argument("--all", action="store_true")
    o = ap.parse_args(argv)
    stoppable()                                              # a stop (SIGTERM, a closed Terminal window) ends the engine's program too
    if o.cmd == "key":
        if o.engine not in PROVIDERS:
            ap.error("no provider named " + o.engine)
        ok = keys.write(SERVICES[2].format(id=o.engine), getpass.getpass("API key of %s (not shown): " % PROVIDERS[o.engine]["name"]).strip())
        print("saved in the Keychain" if ok else "not saved: the key has characters that cannot be passed safely, or the Keychain refused")
        return 0 if ok else 1
    names = [x for x in (o.engine or "").split(",") if x] if not (o.engine or "").startswith("command:") else [o.engine]
    own = {k: v for k, v in (("model", getattr(o, "model", None)), ("url", getattr(o, "url", None)), ("host", getattr(o, "host", None)), ("timeout", getattr(o, "timeout", None))) if v}
    if own and len(names) > 1:
        ap.error("--model, --url, --host and --timeout are for one engine")
    ai = Engines({"engines": names, "providers": {n: own for n in names}, "local_only": getattr(o, "local_only", False)}, key_services=SERVICES, env_keys=True,
                 on_event=lambda e: e["event"] in ("waiting", "fallback") and print(
                     "%s: waiting %d s for its limit" % (e["engine"], e["seconds"]) if e["event"] == "waiting" else "%s: %s; %s goes on" % (e["engine"], e["detail"], e["next"]), file=sys.stderr))
    try:
        if o.cmd == "ask":
            schema = None
            if o.schema:
                with open(o.schema, encoding="utf-8") as f:
                    schema = json.load(f)
            print(ai.ask(sys.stdin.read(), system=o.system, schema=schema, images=o.image).text)
        elif o.cmd == "status":
            print(json.dumps(ai.engine(names[0]).status(), ensure_ascii=False))
        elif o.cmd == "models":
            print(json.dumps(ai.list_models(names[0]), ensure_ascii=False))
        elif o.all:
            for n in [p for p in PROVIDERS if p != "custom"] + ["claude", "codex", "apple-model"]:
                r = ai.test(n, 60)
                print("%-12s %-12s %s" % (n, r["state"], " ".join(r.get("detail", "").split())[:160]), flush=True)
        elif names:
            print(json.dumps(ai.test(names[0]), ensure_ascii=False))
        else:
            ap.error("which engine? or --all")
    except EngineError as e:
        for n, x in getattr(e, "errors", None) or [(e.engine or names[0], e)]:
            print("%s: %s [%s]" % (n, x, x.code), file=sys.stderr)
        return 1
    finally:
        ai.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
