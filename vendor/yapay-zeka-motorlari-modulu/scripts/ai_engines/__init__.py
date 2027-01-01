"""ai_engines - one way to ask an AI engine: providers with an API key, Claude Code and Codex with the user's subscription, engines on this Mac. See README.md."""
from .api import PROVIDERS
from .engine import Engine, Reply, Usage, parse_json
from .engines import Engines
from .errors import (BAD_REPLY, PERMANENT, APIConnectionError, APITimeoutError, AuthenticationError, BadReplyError, BadRequestError, Cancelled,
                     ContextWindowExceededError, EngineError, InternalServerError, NotFoundError, NotInstalledError, NotSupportedError, RateLimitError)
from .http import is_local
from .mock import Mock
from .programs import find, login_command, parse_status

__all__ = ["APIConnectionError", "APITimeoutError", "AuthenticationError", "BAD_REPLY", "BadReplyError", "BadRequestError", "Cancelled", "ContextWindowExceededError",
           "Engine", "EngineError", "Engines", "InternalServerError", "Mock", "NotFoundError", "NotInstalledError", "NotSupportedError", "PERMANENT", "PROVIDERS",
           "RateLimitError", "Reply", "Usage", "find", "is_local", "login_command", "parse_json", "parse_status"]
