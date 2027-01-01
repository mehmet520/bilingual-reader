"""images.py - an image file for an engine: a JPEG of at most 1,600 pixels (macOS sips, HEIC too), or the small file as it is."""
import base64
import os
import shutil
import subprocess
import tempfile

from .errors import NotSupportedError

MIME = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".gif": "image/gif", ".webp": "image/webp"}
SMALL = 1024 * 1024                                          # a file up to 1 MB in a format every provider reads goes as it is
SIDE = 1600
SIPS = "/usr/bin/sips"


def load(path):
    """-> (media type, bytes). The user's file is only read."""
    mime = MIME.get(os.path.splitext(path)[1].lower())
    if mime and os.path.getsize(path) <= SMALL:
        with open(path, "rb") as f:
            return mime, f.read()
    d = tempfile.mkdtemp(prefix="ai-engines-image-")
    try:
        out = os.path.join(d, "image.jpg")
        r = subprocess.run([SIPS, "-s", "format", "jpeg", "-Z", str(SIDE), path, "--out", out], capture_output=True, text=True, timeout=60)
        if r.returncode or not os.path.exists(out) or not os.path.getsize(out):
            raise NotSupportedError(f"{os.path.basename(path)} could not be read as an image")
        with open(out, "rb") as f:
            return "image/jpeg", f.read()
    except (OSError, subprocess.TimeoutExpired) as e:
        raise NotSupportedError(f"{os.path.basename(path)} could not be read as an image ({type(e).__name__})")
    finally:
        shutil.rmtree(d, ignore_errors=True)


def b64(data):
    return base64.b64encode(data).decode("ascii")
