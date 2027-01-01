"""punctuation_test.py - YouTube links are recognized; the punctuation of captions moves only marks and capitals (youtube_source.py, punctuate.py).
Usage: punctuation_test.py <repo>"""
import sys
sys.path[:0] = [sys.argv[1]]
import youtube_source as Y, punctuate as P
ok = all(Y.is_youtube(u) for u in ("https://www.youtube.com/watch?v=GB_ZIlKsHSs", "youtu.be/jNQXAC9IVRw", "https://youtube.com/shorts/abcdefghijk"))
ok &= not any(Y.is_youtube(u) for u in ("https://example.com/watch?v=abc", "Bir metin youtu.be/jNQXAC9IVRw içinde", ""))
f, s = P.transfer("merhaba arkadaşlar önce git nedir ona bakalım sonra hesap açacağız",
                  "Merhaba arkadaşlar, öncelikle Git nedir, ona bakalım. Sonra hesap açacağız.", "tr")
ok &= f == "Merhaba arkadaşlar, önce Git nedir, ona bakalım. Sonra hesap açacağız." and s > 0.8
ok &= P.transfer("ilk iş bu sonra ikinci iş", "İlk iş bu. Sonra ikinci iş.", "tr")[0] == "İlk iş bu. Sonra ikinci iş."
ok &= P.transfer("x y z", "Could you please clarify what you mean?", "en")[1] < 0.7
r, rep = P.punctuate(["Bu bir cümle. Bu da ikinci. Ve üçüncü."], "tr", "mock")
ok &= rep.get("skipped") == "already punctuated" and r == ["Bu bir cümle. Bu da ikinci. Ve üçüncü."]
sys.exit(0 if ok else 1)
