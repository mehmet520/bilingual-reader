"""service_keys_test.py - the default keys of the three services on this Mac: none of them belongs to a second service, this app's or another program's. Only reads
the Mac's settings. Usage: service_keys_test.py [settings.plist]  -> the state of each key; exit 1: a key with two services, or one of ours without its entry;
exit 77: the app has not been opened here yet, so it has not written them. settings.plist: read in place of this Mac's (defaults export pbs)"""
import plistlib, subprocess, sys
APP = "io.github.mehmet520.bilingual-reader - "
WANT = {"^~$r": "Make Bilingual Reading File - makeReadingFile", "^~$t": "Make Bilingual Reading File from Selection - makeReadingFileFromSelection",
        "@~^r": "Open Bilingual Reader - openBilingualReader"}
data = open(sys.argv[1], "rb").read() if len(sys.argv) > 1 else subprocess.run(["/usr/bin/defaults", "export", "pbs", "-"], capture_output=True, check=True).stdout
status = plistlib.loads(data).get("NSServicesStatus", {})
if not any(APP + name in status for name in WANT.values()):
    print("skipped: the app has not written its keys on this Mac yet: open it once"); sys.exit(77)
same = lambda a, b: sorted(a or "") == sorted(b)                 # the order of the modifiers differs: @~^r, ^~@r
bad, said = [], []
for key, name in WANT.items():
    mine = status.get(APP + name)
    others = [k for k, v in status.items() if k != APP + name and same(v.get("key_equivalent"), key)]
    if mine is None:
        bad.append("%s has no entry" % name)
    if others:
        bad.append("%s belongs to %s too" % (key, ", ".join(others)))
    # without a key: the app takes the shortcut itself (Settings > Shortcuts), or the reader turned it off or gave it another one
    said.append("%s %s" % (key, "the service" if mine and same(mine.get("key_equivalent"), key) else "another key" if mine and mine.get("key_equivalent") else "no service key"))
print("; ".join(bad) or ", ".join(said)); sys.exit(1 if bad else 0)
