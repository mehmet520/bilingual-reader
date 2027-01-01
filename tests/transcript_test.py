"""transcript_test.py - a transcript copied from YouTube becomes sentences; an agenda with times stays as it is (text_source.yt_transcript). Usage:
transcript_test.py <repo>"""
import sys
sys.path.insert(0, sys.argv[1])
from text_source import yt_transcript as y
ok = y("Başlık burada.\n0:099 SekundenHoca Efendiyi tanıdıktan\n0:1717 Sekundensonra ömrü geçmiş.\n1:051 Minute, 5 SekundenÖnce İzmir.\n") == "Başlık burada. Hoca Efendiyi tanıdıktan sonra ömrü geçmiş. Önce İzmir.\n"
ok &= y("0:00\n0 seconds\nHello and welcome\nto this video.\n0:05\n5 seconds\nToday we talk\n1:05\n1 minute, 5 seconds\nabout git.\n") == "Hello and welcome to this video. Today we talk about git.\n"
ok &= y("0:12\n12 saniye\nmerhaba\n1:03\n1 dakika 3 saniye\nbugün başlıyoruz.\n2:00\n2 dakika\n5 dakika sonra bitti.\n") == "merhaba bugün başlıyoruz. 5 dakika sonra bitti.\n"
agenda = "Programm:\n9:30 Begrüßung\n10:00 Vortrag\n10:45 Pause\n11:00 Vortrag\n12:00 Mittag\n"
ok &= y(agenda) == agenda
sys.exit(0 if ok else 1)
