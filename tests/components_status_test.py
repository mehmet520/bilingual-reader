"""components_status_test.py - what components.py tells the window. Exit 0 when it is right. Usage:
  shown <status, the components hidden> <status>   all six found on this Mac, none when hidden
  levels <status> <the level lists' folder>        CEFR-J comes with the module, Oxford and Goethe are not fetched yet
  fetched <events of levels download> <status>     both lists fetched, converted and installed"""
import json, sys
what, first, second = sys.argv[1:4]
if what == "shown":
    hidden, here = json.loads(first), json.loads(second)
    names = ("pandoc", "poppler", "yt-dlp", "edge-tts", "node", "browser")
    ok = all(hidden[x] is None for x in names) and all(here[x] for x in names)
elif what == "levels":
    d = json.loads(first)["levels"]
    s = {x["id"]: x for x in d["sources"]}
    ok = (d["dir"] == second and d["poppler"] and s["cefrj"]["installed"] and s["cefrj"]["ships"] and not s["oxford"]["installed"]
          and not s["goethe"]["installed"] and s["goethe"]["page"].startswith("https://"))
else:
    events = [json.loads(l) for l in first.splitlines()]
    s = {x["id"]: x for x in json.loads(second)["levels"]["sources"]}
    ok = (sorted(x["id"] for x in events if x["event"] == "done") == ["goethe", "oxford"] and s["oxford"]["installed"]
          and s["goethe"]["forms"] > 3000 and s["oxford"]["size"] > 0)
sys.exit(0 if ok else 1)
