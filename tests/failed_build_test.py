"""failed_build_test.py - a page builder that fails leaves nothing in the output folder. Usage: failed_build_test.py <repo> <folder with
fake/build_reader.py, deneme.md and out/>"""
import sys, os
sys.path[:0] = [sys.argv[1], os.environ["OKUMA_READER"]]
import app_paths, reading_file
app_paths.READER = os.path.join(sys.argv[2], "fake")
try:
    reading_file.make_reading_file(os.path.join(sys.argv[2], "deneme.md"), os.path.join(sys.argv[2], "out")); sys.exit(1)
except RuntimeError:
    sys.exit(0 if not os.listdir(os.path.join(sys.argv[2], "out")) else 1)
