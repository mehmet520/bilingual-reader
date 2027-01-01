#!/usr/bin/env python3
"""try_models.py - which models of an API provider really translate: one short translation per model, at most 30 s each,
and the provider's own message. The key is read from the Keychain like the app does and is never printed.

  python3 scripts/try_models.py gemini [model ...] [--effort ,minimal,low,none]
      -> the provider's model list (all, and the proposed text-chat filter), then per model and thinking setting:
         model | effort | status | seconds | provider message
      --effort: reasoning_effort values to compare ("" = not sent; "budget0" = Google's thinking_budget 0 through
      extra_body); a value the provider does not take shows as its HTTP 400 message
Run it in Terminal (the Keychain can't be read over SSH)."""
import os, re, sys, threading, time

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import translate_engines as E  # noqa: E402

# Proposed filter for the Model picker: text-chat models only (no image, audio, speech, live, embedding, robotics, music,
# video, world models, computer use)
NOT_CHAT = re.compile(r"embed|image|imagen|banana|tts|audio|native|live|robotics|lyria|genie|veo|computer-use|aqa|"
                      r"transcri|whisper|moderation|realtime|learnlm|vision|search|deep-research", re.I)
LIMIT = 30


def ask(preset, model, effort, out):
    extra = {"extra_body": {"google": {"thinking_config": {"thinking_budget": 0}}}, "reasoning_effort": None} if effort == "budget0" else {"reasoning_effort": effort or None}
    t0 = time.time()
    try:
        e = E.job().make(preset, model=model, extra=extra)
        e.no_wait = True
        out[:] = ["ok", time.time() - t0, e.ask("Translate into Turkish. Answer with the translation only: Guten Morgen, wie geht es dir?", deadline=LIMIT).text.strip()]
    except E.EngineError as x:
        out[:] = ["HTTP %d" % x.status if x.status else x.code, 0, x.provider_message or str(x)]
    out[1] = time.time() - t0


def main(argv):
    efforts = [""]
    if "--effort" in argv:
        i = argv.index("--effort"); efforts = argv[i + 1].split(","); argv = argv[:i] + argv[i + 2:]
    preset = argv[0] if argv else "gemini"
    e = E.job().make(preset)
    e.key()                                     # a missing key is said here, before any request
    try:
        ids = e.models()
    except E.EngineError as x:
        ids = []; print("model list:", x)
    chat = [i for i in ids if not NOT_CHAT.search(i) and (preset != "gemini" or re.match(r"gem(ini|ma)-", i))]
    print("model list: %d names; text-chat filter: %d" % (len(ids), len(chat)))
    print("  " + "\n  ".join(chat))
    models = argv[1:] or [i for i in chat if "flash" in i][:8]
    print("\nmodel | effort | status | seconds | provider message")
    for m in models:
        for eff in efforts:
            out = []
            t = threading.Thread(target=ask, args=(preset, m, eff, out), daemon=True)
            t0 = time.time(); t.start(); t.join(LIMIT)
            if not out:
                out = ["no answer", time.time() - t0, "nothing within %d s" % LIMIT]
            print("%s | %s | %s | %.1f | %s" % (m, eff or "-", out[0], out[1], " ".join(str(out[2]).split())[:160]), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
