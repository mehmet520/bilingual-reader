"""testing.py - for the tests of this module and of the tools that use it: a local server that answers like a provider. It sends nothing anywhere.

  with FakeServer() as s:  Engines({"providers": {"groq": {"url": s.url, "model": "m1", "key": "good-key"}}})
  s.seen: every question {"path", "headers", "body"}; s.reply: a function (path, headers, body) -> (status, object, headers), None: the default answer
  Set AI_ENGINES_TEST=1 in tests: a request to another computer and a look into the Keychain are then errors."""
import http.server
import json
import threading


class FakeServer:
    """Models m1, m2; key good-key (or none). Model names with a meaning: m404, m429:<seconds>, m500, m503, mslow:<seconds>, mcut (cut off), mempty"""

    def __init__(self, reply=None, models=("m1", "m2")):
        self.reply, self.models, self.seen = reply, list(models), []

    def __enter__(self):
        outer = self

        class H(http.server.BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(self):
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(n)) if n else None
                head = {k.lower(): v for k, v in self.headers.items()}
                outer.seen.append({"path": self.path, "headers": head, "body": body})
                got = (outer.reply and outer.reply(self.path, head, body)) or outer.answer(self.path, head, body)
                status, obj, more = (tuple(got) + ({},))[:3]
                b = json.dumps(obj).encode()
                try:
                    self.send_response(status)
                    for k, v in more.items():
                        self.send_header(k, v)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(b)))
                    self.end_headers()
                    self.wfile.write(b)
                except OSError:                              # the one who asked has gone (a timeout test)
                    pass
            do_POST = do_GET
        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=self.server.serve_forever, args=(0.02,), daemon=True).start()
        self.root = "http://127.0.0.1:%d" % self.server.server_port
        self.url = self.root + "/v1"
        return self

    def __exit__(self, *_):
        self.server.shutdown()
        self.server.server_close()

    def answer(self, path, head, body):
        import time
        key = head.get("authorization", "").replace("Bearer ", "") or head.get("x-api-key", "")
        if key not in ("", "good-key"):
            return 401, {"error": {"message": "Invalid API Key"}}
        if path.endswith("/models"):
            return 200, {"data": [{"id": m} for m in self.models]}
        if path.endswith("/api/tags"):
            return 200, {"models": [{"name": m} for m in self.models]}
        m, _, v = (body or {}).get("model", "").partition(":")
        if m == "m404":
            return 404, {"error": {"message": "The model `m404` does not exist", "code": "model_not_found"}}
        if m == "m429":
            return 429, {"error": {"message": "Rate limit reached"}}, ({"retry-after": v} if v else {})
        if m in ("m500", "m503"):
            return int(m[1:]), {"error": {"message": "overloaded" if m == "m503" else "internal error"}}
        if m == "mslow":
            time.sleep(float(v))
        text, cut = "" if m == "mempty" else '{"s": [' if m == "mcut" else '{"ok": true}', m == "mcut"
        if path.endswith("/messages"):
            return 200, {"content": [{"type": "text", "text": text}], "stop_reason": "max_tokens" if cut else "end_turn", "usage": {"input_tokens": 7, "output_tokens": 3}}
        if path.endswith("/api/chat"):
            return 200, {"message": {"content": text}, "done_reason": "length" if cut else "stop", "prompt_eval_count": 7, "eval_count": 3}
        return 200, {"choices": [{"message": {"content": text}, "finish_reason": "length" if cut else "stop"}], "usage": {"prompt_tokens": 7, "completion_tokens": 3}}
