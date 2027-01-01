"""files.py - what the page core (sayfa-cekirdegi, beside this module) does for every tool: a file is written whole or not at all (whole_file.py), a program ends
together with the processes it started (run_group.py)."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "sayfa-cekirdegi", "scripts"))
from run_group import Group  # noqa: E402,F401
from whole_file import stoppable, whole, write_whole  # noqa: E402,F401
