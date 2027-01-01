"""files.py - a file is written whole or not at all: the page core's whole_file.py (sayfa-cekirdegi, beside this module)."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "sayfa-cekirdegi", "scripts"))
from whole_file import whole, write_whole  # noqa: E402,F401
