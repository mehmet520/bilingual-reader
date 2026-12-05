"""app_paths.py - where the worker's parts are, found from this file's own location.

Inside the app (Bilingual-Reader.app/Contents/Resources/scripts) everything is next to the scripts: bin/apple-text, bin/ocr,
bilingual-reader/scripts. On the development Mac the skills come from ~/.agent-skills. The first path that exists wins."""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
HOME = os.path.expanduser("~")
BUNDLED = ".app/Contents/Resources/" in HERE + os.sep


def _first(*paths):
    """The first path that exists; otherwise the last one, so an error message names the development path."""
    return next((p for p in paths if os.path.exists(p)), paths[-1])


READER = _first(os.path.join(HERE, "bilingual-reader", "scripts"), os.path.join(HOME, ".agent-skills", "bilingual-reader", "scripts"))
OCR = _first(os.path.join(HERE, "bin", "ocr"), os.path.join(HOME, ".agent-skills", "icerik-cikarma", "scripts", "ocr"))
APPLE_TEXT = os.path.join(HERE, "bin", "apple-text")
# The log stays outside the app: writing into the bundle would break its signature
LOG = (os.path.join(HOME, "Library", "Logs", "com.myilm.okumadosyasi", "gunluk.tsv") if BUNDLED
       else os.path.join(HERE, "gunluk.tsv"))
