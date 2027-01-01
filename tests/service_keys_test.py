"""service_keys_test.py - each default key of the services belongs to one Bilingual Reader service on this Mac. Only reads the Mac's settings. Usage:
service_keys_test.py"""
import plistlib, subprocess, sys
st = plistlib.loads(subprocess.run(["/usr/bin/defaults", "export", "pbs", "-"], capture_output=True).stdout).get("NSServicesStatus", {})
want = {"^~$r": "Make Bilingual Reading File - makeReadingFile", "^~$t": "Make Bilingual Reading File from Selection - makeReadingFileFromSelection",
        "@~^r": "Open Bilingual Reader - openBilingualReader"}
sys.exit(0 if all([k for k, v in st.items() if v.get("key_equivalent") == key] == ["io.github.mehmet520.bilingual-reader - " + n] for key, n in want.items()) else 1)
