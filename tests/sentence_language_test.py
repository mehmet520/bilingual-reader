"""sentence_language_test.py - every sentence is translated from its own language, one in the target language stays
(translate_doc.translate_markdown). Usage: sentence_language_test.py <repo>"""
import sys
sys.path.insert(0, sys.argv[1])
import translate_doc as T, translate_engines as E
calls = []
class R:
    name, batch = "r", 5
    def translate(self, src, tgt, items, before=(), after=()):
        calls.append((src, tgt, [i["id"] for i in items])); return {i["id"]: "X " + i["t"] for i in items}
    def close(self): pass
E.make = lambda n, **kw: R()
md = "اللَّهُمَّ إِنَّا نُقَدِّمُ إِلَيْكَ بَيْنَ يَدَيْ كُلَّ نَفَسِ وَلَمْحَةٍ\n\nŞahitlik ederim ki Allah'tan başka ilah yoktur. O tektir, ortağı yoktur.\n"
out, rep = T.translate_markdown(md, "ar", ["de", "tr"], ["r"], cache_path="off")
ok = (calls == [("ar", "de", ["u1s1"]), ("tr", "de", ["u2s1", "u2s2"]), ("ar", "tr", ["u1s1"])]
      and rep["langs"]["tr"]["engines"] == {"kept": 2, "r": 1} and "O tektir, ortağı yoktur." in out["tr"])
sys.exit(0 if ok else print(calls, rep) or 1)
