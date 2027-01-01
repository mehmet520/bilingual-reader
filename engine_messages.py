"""engine_messages.py - what the user reads when an engine cannot translate: its name as on the screen, why, and what to do (messages.json: in the interface
language). The window, the job list, the notification and the command line show the same text.

  name(engine)                         "api:groq", "groq" -> "Groq"; "custom" -> Custom in the interface language
  reason(failure)                      failure {"engine", "code", "detail", "src", "tgt"} -> "no key is saved"
  NoEngine(src, tgt, failures)         the error when no engine could translate into tgt: one line for each engine, then the way out; code "no_engine"
  NOT_SET_UP                           codes of an engine the user has not set up: it is passed over without a warning while another one does the work
The codes are the ones of the module ai_engines (errors.py) and no_pack (Apple's language pack is not downloaded)."""
import translate_engines as E
from worker_base import _, lang_name

NOT_SET_UP = {"no_key", "no_url", "missing", "no_pack", "unsupported"}
PASSING = {"limit", "skip", "network", "timeout", "unavailable"}           # gone by itself after a while


def name(engine):
    p = E.provider(engine)
    return _("Custom") if p == "custom" else E.label(p)


def reason(f):
    code, pair = f.get("code") or "error", (lang_name(f.get("src") or ""), lang_name(f.get("tgt") or ""))
    words = {"no_key": _("no key is saved"), "wrong_key": _("the provider refused the key"), "login": _("you are not signed in"),
             "keychain": _("the Keychain did not give its key"), "missing": _("not installed"), "outdated": _("the installed version is too old"),
             "not_running": _("no program answers at its address; start it"), "no_url": _("no server address is set"),
             "unreachable": _("the computer it runs on can't be reached over SSH"), "no_model": _("no usable model is chosen"),
             "limit": _("its limit is reached"), "skip": _("its limit is reached"), "network": _("no internet connection to it"), "timeout": _("no answer in time"),
             "unavailable": _("overloaded at the moment"), "refused": _("it declined to translate the text"), "too_long": _("the text is too long for its model")}
    if code in words:
        return words[code]
    if code == "no_pack":
        return _("the language pack %s → %s is not downloaded") % pair
    if code == "unsupported":
        return _("it does not translate %s → %s") % pair
    if code in E.AI.BAD_REPLY:
        return _("its answers could not be used")
    return _("error: %s") % " ".join(str(f.get("detail") or code).split())[:200]


def told(f):
    """the fields of a warning event about an engine"""
    return {"engine": f["engine"], "label": name(f["engine"]), "reason": reason(f), "detail": str(f.get("detail") or "")}


class NoEngine(E.EngineError):
    default = "no_engine"

    def __init__(self, src, tgt, failures):
        lines = [_("No engine could translate the text (%s → %s).") % (lang_name(src), lang_name(tgt))]
        lines += list(dict.fromkeys("%s: %s." % (name(f["engine"]), reason(f).rstrip(".")) for f in failures))
        lines.append(_("Try again in a few minutes, or set up another engine in Settings > Translation.") if any(f["code"] in PASSING for f in failures)
                     else _("Set up an engine in Settings > Translation, then try again."))
        super().__init__("\n".join(lines))
