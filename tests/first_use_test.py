"""first_use_test.py - what the user reads when an engine can't translate: the engine's name on the screen, the reason and the way out, in the interface
language; an engine that is not set up is passed over without a warning while another one translates. Prints "ok <what>" or "FAIL <what>: <detail>".
Usage: first_use_test.py <repo>"""
import json
import os
import subprocess
import sys
import tempfile

K = os.path.abspath(sys.argv[1])
T = tempfile.mkdtemp(prefix="first-use-")
TEXT = "Erster Satz hier ist lang genug. Zweiter Satz ist auch lang genug.\n"
open(os.path.join(T, "a.md"), "w").write(TEXT)
open(os.path.join(T, "broken.txt"), "w").write("Das ist ein Absatz, der mitten im\n\nSatz aufhört und weitergeht.\n")


def check(what, cond, detail=""):
    print(("ok " if cond else "FAIL ") + what + ("" if cond else ": " + " ".join(str(detail).split())[:400]), flush=True)


def run(plan, lang="en", *more, src="a.md"):
    """-> the worker's events"""
    r = subprocess.run([sys.executable, "-B", os.path.join(os.path.dirname(os.path.abspath(__file__)), "first_use_worker.py"), os.path.join(T, src), "--hedef", tempfile.mkdtemp(dir=T),
                        "--langs", "tr", "--engine", "api:groq", "--fallback", "apple", "--source-lang", "de", "--ui-lang", lang, "--events", *more],
                       env=dict(os.environ, FIRST_USE=plan, FIRST_USE_REPO=K), capture_output=True, text=True)
    return [json.loads(x) for x in r.stdout.splitlines() if x.startswith("{")] or [{"event": "nothing", "detail": r.stderr[-300:]}]


of = lambda ev, kind: [e for e in ev if e["event"] == kind]
warnings = lambda ev: [(e["code"], e.get("label"), e.get("reason"), e.get("next_label")) for e in of(ev, "warning")]

WANT = {
    "en": "No engine could translate the text (German → Turkish).\nGroq: no key is saved.\nApple: the language pack German → Turkish is not downloaded.\n"
          "Set up an engine in Settings > Translation, then try again.",
    "de": "Keine Engine konnte den Text übersetzen (Deutsch → Türkisch).\nGroq: kein Schlüssel gesichert.\nApple: das Sprachpaket Deutsch → Türkisch ist nicht geladen.\n"
          "Richte unter Einstellungen > Übersetzung eine Engine ein und versuche es dann erneut.",
    "tr": "Hiçbir motor metni çeviremedi (Almanca → Türkçe).\nGroq: kayıtlı anahtar yok.\nApple: Almanca → Türkçe dil paketi indirilmemiş.\n"
          "Ayarlar > Çeviri'de bir motor kurun, sonra yeniden deneyin."}
for lang, want in WANT.items():
    ev = run("groq=no_key apple=no_pack", lang)
    e = (of(ev, "file_error") or [{}])[0]
    check("no key and no language pack (%s): each engine by its name, why, and what to do" % lang, e.get("detail") == want, e.get("detail") or ev[-1])
    check("its event names the kind of error, and no warning says the same again (%s)" % lang, e.get("code") == "no_engine" and not warnings(ev), (e.get("code"), warnings(ev)))
ev = run("groq=limit apple=no_pack")
e = (of(ev, "file_error") or [{}])[0]
check("a limit passes: try again later", e.get("detail", "").endswith("Groq: its limit is reached.\nApple: the language pack German → Turkish is not downloaded.\n"
                                                                       "Try again in a few minutes, or set up another engine in Settings > Translation."), e.get("detail"))
ev = run("groq=no_key apple=ok", "tr")
r = (of(ev, "file_done") or [{}])[0]
check("Groq without a key, Apple translates: no warning", not warnings(ev) and "apple" in json.dumps(r.get("report", {})), warnings(ev) or ev[-1])
ev = run("groq=no_key apple=ok", "tr", "--check-breaks", src="broken.txt")
check("no engine is set up that could check the paragraphs: no warning", of(ev, "file_done") and not warnings(ev), warnings(ev) or ev[-1])
ev = run("groq=limit apple=ok", "de")
check("an engine that is set up and fails: a warning with its name, the reason in the interface language and who went on",
      warnings(ev) == [("engine_failed", "Groq", "das Limit ist erreicht", "Apple")], warnings(ev))
ev = run("groq=limit@1 apple=no_pack", "tr")
check("sentences stay untranslated: every engine's reason, nobody took over",
      warnings(ev) == [("engine_failed", "Groq", "kullanım sınırına ulaşıldı", ""), ("engine_failed", "Apple", "Almanca → Türkçe dil paketi indirilmemiş", ""),
                       ("untranslated_sentences", None, None, None)], warnings(ev))
check("the progress names the engine as the screen does", {e.get("label") for e in of(ev, "progress") if e.get("stage") == "translate"} <= {"Groq", "Apple"}, of(ev, "progress")[-1:])

sys.path.insert(0, K)
os.environ.update(AI_ENGINES_TEST="1", OKUMA_UI_LANG="en")
import translate_engines as E  # noqa: E402
codes = {}
for answer in ("not installed: de>tr", "not supported: fa>tr", "something else"):
    f = os.path.join(T, "apple-text")
    open(f, "w").write("#!/bin/sh\ncat > /dev/null\necho '%s'\nexit 1\n" % json.dumps({"error": answer}))
    os.chmod(f, 0o755)
    try:
        E.make("apple", helper=f).translate("de", "tr", [{"id": "1", "t": "Hallo."}])
    except E.EngineError as x:
        codes[answer] = x.code
check("Apple: a language pack to download, a pair it does not translate, another error", list(codes.values()) == ["no_pack", "unsupported", "error"], codes)
try:
    import engine_messages as M
    import re
    doc = open(os.path.join(os.path.dirname(E.AI.__file__), "errors.py"), encoding="utf-8").read()
    every = {w for d in re.findall(r'"""(.*?)"""\s*default = ', doc, re.S) for w in re.findall(r"\b([a-z]+(?:_[a-z]+)*)\b(?= \(|,|:|$|\n)", d)} & set(
        "no_key wrong_key login keychain missing outdated not_running no_url unreachable no_model limit network timeout unavailable too_long bad_json truncated empty refused unsupported skip".split())
    bare = [c for c in every if M.reason({"engine": "groq", "code": c, "src": "de", "tgt": "tr"}).startswith("error")]
    check("every code of the engines has words of its own", len(every) >= 18 and not bare, (len(every), bare))
except ImportError as x:
    check("every code of the engines has words of its own", False, x)
__import__("shutil").rmtree(T, ignore_errors=True)
