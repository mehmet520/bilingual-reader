"""homebrew_installer_test.py - Homebrew's installer is not opened without a checksum or without Homebrew's signature (components.py). Usage:
homebrew_installer_test.py <repo>  -> ok"""
import json, sys
sys.path.insert(0, sys.argv[1])
import components as C
C.P.program = lambda n: None                        # no Homebrew: the installer path
C.get = lambda url: json.dumps({"assets": [{"name": "Homebrew-4.9.pkg", "browser_download_url": "https://x.invalid/h.pkg"}]}).encode()
try:
    C.install_poppler(); print("installed without a checksum")
except RuntimeError as e:
    ok1 = "no checksum" in str(e)
import tempfile, os
f = os.path.join(tempfile.mkdtemp(), "fake.pkg"); open(f, "wb").write(b"not a pkg")
try:
    C.check_pkg(f); print("unsigned package accepted")
except RuntimeError:
    print("ok" if ok1 else "digest")
