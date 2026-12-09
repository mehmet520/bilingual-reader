#!/usr/bin/env python3
"""try_models.py - which models of an API provider really translate: one short translation per model, at most 30 s each,
and the provider's own message. The key is read from the Keychain like the app does and is never printed.

  python3 scripts/try_models.py gemini [model ...] [--effort ,minimal,low,none]
      -> the provider's model list (all, and the proposed text-chat filter), then per model and thinking setting:
         model | effort | status | seconds | provider message
      --effort: reasoning_effort values to compare ("" = not sent; "budget0" = Google's thinking_budget 0 through
      extra_body); a value the provider does not take shows as its HTTP 400 message
Run it in Terminal (the Keychain can't be read over SSH)."""
import json, os, re, sys, threading, time, urllib.error, urllib.request

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import translate_engines as E  # noqa: E402

# Proposed filter for the Model picker: text-chat models only (no image, audio, speech, live, embedding, robotics, music,
# video, world models, computer use)
NOT_CHAT = re.compile(r"embed|image|imagen|banana|tts|audio|native|live|robotics|lyria|genie|veo|computer-use|aqa|"
                      r"transcri|whisper|moderation|realtime|learnlm|vision|search|deep-research", re.I)
LIMIT = 30


def ask(e, model, effort, out):
    body = {"model": model, "messages": [{"role": "user", "content":
            "Translate into Turkish. Answer with the translation only: Guten Morgen, wie geht es dir?"}]}
    if effort == "budget0":
        body["extra_body"] = {"google": {"thinking_config": {"thinking_budget": 0}}}
    elif effort:
        body["reasoning_effort"] = effort
    req = urllib.request.Request(e.url + "/chat/completions", data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json", "User-Agent": "bilingual-reader/1.0",
                                          "Authorization": "Bearer " + e.key()})
    t0 = time.time()
    try:
        with E.API_OPENER.open(req, timeout=LIMIT) as f:
            d = json.load(f)
        out[:] = ["ok", time.time() - t0, (d["choices"][0]["message"]["content"] or "").strip()]
    except urllib.error.HTTPError as x:
        text = x.read().decode("utf-8", "replace")
        try:
            msg = json.loads(text)
            msg = (msg[0] if isinstance(msg, list) else msg).get("error", {}).get("message") or text
        except (ValueError, AttributeError):
            msg = text
        out[:] = ["HTTP %d" % x.code, time.time() - t0, msg]
    except Exception as x:                      # timeout, network
        out[:] = [type(x).__name__, time.time() - t0, str(x)]


def main(argv):
    efforts = [""]
    if "--effort" in argv:
        i = argv.index("--effort"); efforts = argv[i + 1].split(","); argv = argv[:i] + argv[i + 2:]
    preset = argv[0] if argv else "gemini"
    e = E.OpenAICompatible(preset, timeout=LIMIT)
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
            t = threading.Thread(target=ask, args=(e, m, eff, out), daemon=True)
            t0 = time.time(); t.start(); t.join(LIMIT)
            if not out:
                out = ["no answer", time.time() - t0, "nothing within %d s" % LIMIT]
            print("%s | %s | %s | %.1f | %s" % (m, eff or "-", out[0], out[1], " ".join(str(out[2]).split())[:160]), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
