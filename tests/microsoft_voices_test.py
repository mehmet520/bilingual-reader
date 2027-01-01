"""microsoft_voices_test.py - every voice of recording-voices.json (read-aloud module) is in Microsoft's list (needs the internet). Usage: microsoft_voices_test.py
<recording-voices.json>  -> ok <number of voices there>"""
import asyncio, json, os, sys
sys.path.insert(0, os.path.expanduser("~/Library/Caches/bilingual-reader/pylib"))
import edge_tts
have = {v["ShortName"] for v in asyncio.run(edge_tts.list_voices())}
gone = [n for v in json.load(open(sys.argv[1])).values() for n in v if n not in have]
print("ok %d" % len(have) if not gone else "gone %s" % gone)
