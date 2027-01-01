"""message_language_test.py - the worker gives the page builder its message language (READER_UI_LANG). Usage: message_language_test.py <repo> <folder
with fake/build_reader.py and deneme.md>"""
import os, sys
sys.path[:0] = [sys.argv[1], os.environ["OKUMA_READER"]]
import app_paths, reading_file, worker_base
app_paths.READER, worker_base.UI_LANG = os.path.join(sys.argv[2], "fake"), "tr"
try:
    reading_file.make_reading_file(os.path.join(sys.argv[2], "deneme.md"), os.path.join(sys.argv[2], "out")); sys.exit(1)
except RuntimeError as e:
    sys.exit(0 if str(e) == "build_reader.py: tr" else print(e) or 1)
