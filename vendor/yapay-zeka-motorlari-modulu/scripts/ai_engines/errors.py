"""errors.py - what can go wrong, named as LiteLLM and the official SDKs name it. Every error carries a short code: a host maps it to its own
words (Bilingual Reader's window explains these codes), and the chain decides by it what to do next."""


class EngineError(Exception):
    """code: see the classes; engine: its name; status: HTTP status; retry_after: seconds the provider asks to wait (None: it did not say);
    provider_message: the provider's own words. target (code "skip"): the engine the user chose instead of waiting."""

    default = "error"

    def __init__(self, message, code=None, *, engine=None, status=None, retry_after=None, provider_message=""):
        super().__init__(message)
        self.code = code or self.default
        self.engine, self.status, self.retry_after, self.provider_message = engine, status, retry_after, provider_message
        self.target = None


class AuthenticationError(EngineError):
    """no_key, wrong_key, login (Claude Code or Codex is not signed in), keychain (the Keychain did not answer)"""
    default = "wrong_key"


class NotInstalledError(EngineError):
    """missing (no program, or the model on this Mac is off), outdated (the program is too old), not_running (no server at the address), no_url, unreachable (the
    SSH computer)"""
    default = "missing"


class NotFoundError(EngineError):
    """no_model"""
    default = "no_model"


class RateLimitError(EngineError):
    """limit: a rate limit or a used up quota"""
    default = "limit"


class APIConnectionError(EngineError):
    """network"""
    default = "network"


class APITimeoutError(APIConnectionError):
    """timeout"""
    default = "timeout"


class InternalServerError(EngineError):
    """unavailable (503, 529: busy), http (another 5xx)"""
    default = "http"


class BadRequestError(EngineError):
    """http: the provider does not accept the request"""
    default = "http"


class ContextWindowExceededError(BadRequestError):
    """too_long: the prompt does not fit; the host may ask in smaller parts"""
    default = "too_long"


class BadReplyError(EngineError):
    """bad_json (not the JSON asked for), truncated (cut off at the output limit), empty, refused (the model declined)"""
    default = "bad_json"


class NotSupportedError(EngineError):
    """unsupported (this engine cannot do it: an image, a language), not_local (the host allows only engines on this Mac)"""
    default = "unsupported"


class Cancelled(EngineError):
    """cancelled (the host's stop), skip (the user goes on with another engine instead of waiting: target)"""
    default = "cancelled"


# An engine with one of these errors cannot answer the next question of this run either: it is not asked again
PERMANENT = {"no_key", "wrong_key", "login", "keychain", "missing", "outdated", "not_running", "no_url", "unreachable", "no_model", "not_local"}
# The answer itself is bad: asked once more, the engine stays in use
BAD_REPLY = {"bad_json", "truncated", "empty"}
