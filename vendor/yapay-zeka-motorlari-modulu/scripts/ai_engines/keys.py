"""keys.py - API keys in the macOS Keychain. A key is never printed, never logged and never part of a command line."""
import os
import re
import subprocess

from .errors import AuthenticationError

SECURITY = "/usr/bin/security"


def read(service):
    """The key of a Keychain entry, "" if there is none. 10 s at most: a Keychain that waits for a dialog is an error."""
    if os.environ.get("AI_ENGINES_TEST"):
        raise AuthenticationError(f"a test asked the Keychain for {service}", "keychain")
    try:
        r = subprocess.run([SECURITY, "find-generic-password", "-s", service, "-w"], capture_output=True, text=True, timeout=10)
    except subprocess.TimeoutExpired:
        raise AuthenticationError(f"the Keychain did not answer in 10 s (entry {service})", "keychain")
    except OSError:                                          # no macOS: no Keychain
        return ""
    return r.stdout.strip()


def write(service, key):
    """Adds or updates an entry; the key goes through security's stdin (-i). False: a key that cannot be passed safely, or a refusal"""
    if not re.fullmatch(r"[\x21-\x7e]+", key) or '"' in key or "\\" in key:
        return False
    cmd = 'add-generic-password -U -s "%s" -a "%s" -w "%s"\n' % (service, os.environ.get("USER", "user"), key)
    return subprocess.run([SECURITY, "-i"], input=cmd, capture_output=True, text=True).returncode == 0


def services(patterns, provider):
    """The entries where a provider's key may be, in order: "{id}" is the provider's id (groq), "{Name}" its name in Latin letters (Groq)"""
    name = re.sub(r"[^A-Za-z0-9]", "", provider.get("name", provider["id"]))
    return list(dict.fromkeys(p.format(id=provider["id"], Name=name) for p in patterns))


def hide(text, key):
    """A text without the key (a provider may quote it in its error)"""
    return text.replace(key, "…") if key and len(key) > 5 else text
