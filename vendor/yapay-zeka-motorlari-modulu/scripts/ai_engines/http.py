"""http.py - one request to a provider: JSON in, JSON out. Standard library only.

A request is never sent on to another address: urllib's redirect kept the Authorization header, so a redirect would hand the key to the other
server (measured with two local ports). Python's default User-Agent gets a 403 from Groq's CDN (measured): every request names the app."""
import email.utils
import http.client
import json
import os
import re
import socket
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from .errors import (APIConnectionError, APITimeoutError, AuthenticationError, BadRequestError, ContextWindowExceededError, EngineError, InternalServerError,
                     NotFoundError, NotInstalledError, RateLimitError)

LOCAL = ("localhost", "127.0.0.1", "::1")


def is_local(url):
    """The address is on this computer"""
    return (urllib.parse.urlsplit(url).hostname or "").lower() in LOCAL


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(req.full_url, code, "redirect refused", headers, fp)


class Call(urllib.request.Request):
    """A request that can be broken off. It keeps its socket: urllib gives it away with the answer, and only the socket can end a read that waits"""
    socket, off = None, False

    def connection(self, kind):
        call = self

        class Connection(kind):
            def connect(self):
                super().connect()
                call.socket = self.sock
                if call.off:                                 # broken off while it was connecting: nothing is sent any more
                    raise ConnectionAbortedError("broken off")
        return Connection

    def break_off(self):
        self.off = True
        if self.socket:
            try:
                self.socket.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass


class _HTTP(urllib.request.HTTPHandler):
    def http_open(self, req):
        return self.do_open(req.connection(http.client.HTTPConnection), req)


class _HTTPS(urllib.request.HTTPSHandler):
    def https_open(self, req):
        return self.do_open(req.connection(http.client.HTTPSConnection), req, context=self._context)


OPENER = urllib.request.build_opener(NoRedirect, _HTTP, _HTTPS)


class HTTPFailure(Exception):
    """An HTTP error answer: its status, headers and body (the engine may read it before it becomes an EngineError)"""

    def __init__(self, status, headers, text):
        super().__init__(status)
        self.status, self.headers, self.text = status, headers, text


def call(url, body=None, headers=None, *, bounds, app="ai-engines"):
    """GET (body None) or POST -> the JSON answer. HTTPFailure for an HTTP error; EngineError for a connection error, a timeout and an answer that is no JSON (the
    engine adds its name). bounds: the whole request must end within them, however slowly the answer comes; urllib's own timeout is only that of one read"""
    if os.environ.get("AI_ENGINES_TEST") and not is_local(url):
        raise EngineError(f"a test sent a request to {urllib.parse.urlsplit(url).hostname}")
    bounds.check()
    head = {"User-Agent": f"{app}/1.0", "Accept": "application/json", **({"Content-Type": "application/json"} if body is not None else {}), **(headers or {})}
    req = Call(url, data=None if body is None else json.dumps(body).encode(), headers=head)
    left = bounds.left()

    def send():
        try:
            with OPENER.open(req, timeout=None if left == float("inf") else left) as f:
                return json.load(f)
        except urllib.error.HTTPError as e:
            with e:
                try:
                    text = e.read().decode("utf-8", "replace")
                except (OSError, http.client.HTTPException):    # the status says enough
                    text = ""
            raise HTTPFailure(e.code, e.headers, text) from None
        except urllib.error.URLError as e:
            if isinstance(e.reason, ConnectionRefusedError) or "refused" in str(e.reason).lower():
                raise NotInstalledError(f"no server at {url} (is it running?)", "not_running")
            if isinstance(e.reason, TimeoutError):
                raise APITimeoutError("did not answer in time")
            raise APIConnectionError(f"not reachable ({e.reason})")
        except TimeoutError:                                 # a read timeout comes unwrapped, not as URLError (measured)
            raise APITimeoutError("did not answer in time")
        except (OSError, http.client.HTTPException) as e:    # the connection broke while the answer was read; IncompleteRead is no OSError
            raise APIConnectionError(f"the connection broke ({type(e).__name__})")
        except ValueError as e:
            raise EngineError(f"unexpected answer ({e})", "http")
    return beside(send, bounds, req.break_off)


def beside(work, bounds, break_off):
    """work() in another thread, so that the bounds hold whatever it waits for. When they end it, or a signal handler of the host does, break_off() ends the work"""
    got = []

    def run():
        try:
            got.append((work(), None))
        except BaseException as e:
            got.append((None, e))
    t = threading.Thread(target=run, daemon=True)
    t.start()
    try:
        while t.is_alive():
            t.join(0.05)
            if t.is_alive():
                bounds.check()
    except BaseException:
        break_off()
        t.join(1)                                            # while a name is looked up or a connection is made there is nothing to break off yet
        raise
    if got[0][1] is not None:
        raise got[0][1]
    return got[0][0]


def provider_message(body):
    """The provider's own error text from an error body ({"error": {"message"}}, Google: a list of them), else the body"""
    try:
        d = json.loads(body)
        d = d[0] if isinstance(d, list) and d else d
        m = d.get("error", {}).get("message") if isinstance(d, dict) and isinstance(d.get("error"), dict) else None
        if not m and isinstance(d, dict):
            m = d.get("message") or (d.get("error") if isinstance(d.get("error"), str) else None)
    except (ValueError, AttributeError):
        m = None
    return " ".join(str(m or body).split())[:300]


def retry_after(headers, text=""):
    """Seconds the provider asks to wait, None when it does not say: retry-after-ms, Retry-After (seconds or an HTTP date), Google's
    retryDelay ("34s") or "retry in 34.07s" in the body"""
    get = headers.get if headers else lambda k: None
    for name, unit in (("retry-after-ms", 1000), ("retry-after", 1)):
        v = (get(name) or "").strip()
        try:
            return max(0.0, float(v) / unit)
        except ValueError:
            pass
        if v:
            try:
                return max(0.0, email.utils.parsedate_to_datetime(v).timestamp() - time.time())
            except (TypeError, ValueError):
                pass
    m = re.search(r'"retryDelay"\s*:\s*"([\d.]+)s"', text) or re.search(r"retry in ([\d.]+)\s*s", text, re.I)
    return float(m.group(1)) if m else None


NO_MODEL = re.compile(r"not found|does not exist|not exist|invalid model|unknown model|model_not_found|no longer available|not supported")
TOO_LONG = re.compile(r"context[_ ](length|window)|maximum context|prompt is too long|too many tokens|request too large|input is too long|exceeds? the (maximum|limit)")


def error_of(status, headers, text, label, model=""):
    """HTTP error -> EngineError; the text quotes the provider's own message. no_model only when that message is about the model (a 404 may also
    mean a wrong path)"""
    msg = provider_message(text)
    low = (msg + " " + text[:2000]).lower()
    more = {"status": status, "provider_message": msg}
    said = f" (HTTP {status})" + (f": {msg}" if msg else "")
    if status == 402 or (status == 429 and "insufficient_quota" in low):       # waiting does not help: the account has no credit
        return RateLimitError(f"{label}: the account has no credit left{said}", retry_after=float("inf"), **more)
    if status == 429:
        return RateLimitError(f"{label} limit reached{said}", retry_after=retry_after(headers, text), **more)
    if status in (401, 403):
        return AuthenticationError(f"{label} refused the key{said}", "wrong_key", **more)
    if status in (400, 404) and "model" in msg.lower() and NO_MODEL.search(msg.lower()):
        return NotFoundError(f"{label}: model {model or '(empty)'} can't be used{said}", "no_model", **more)
    if status == 413 or (status == 400 and TOO_LONG.search(low)):
        return ContextWindowExceededError(f"{label}: the text is too long for the model{said}", **more)
    if status in (503, 529):
        return InternalServerError(f"{label} is busy{said}", "unavailable", retry_after=retry_after(headers, text), **more)
    if status >= 500 or status in (408, 409):
        return InternalServerError(f"{label}{said}", "http", retry_after=retry_after(headers, text), **more)
    return BadRequestError(f"{label}{said}", "http", **more)
