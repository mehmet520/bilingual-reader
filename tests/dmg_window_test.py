"""dmg_window_test.py - where the icons stand in the window of the disk image (.DS_Store; needs dmgbuild's ds_store on PYTHONPATH).
Usage: dmg_window_test.py <mounted image>  -> [(name, (x, y)), …]"""
import ds_store, sys
d = ds_store.DSStore.open(sys.argv[1] + "/.DS_Store", "r")
print(sorted((e.filename, tuple(e.value)) for e in d if e.code == b"Iloc"))
