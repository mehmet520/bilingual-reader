"""image_text_test.py - Arabic and Turkish lines of one image, and a HEIC picture (document_source.py, Apple Vision). Usage: image_text_test.py <repo>
<folder with ar.png and es-kopya.heic>"""
import sys
sys.path.insert(0, sys.argv[1])
from document_source import image_paragraphs
p = image_paragraphs(sys.argv[2] + "/ar.png")
ok = len(p) == 3 and "نستعينك" in p[1] and "Senden yardım dileriz" in p[2]
ok &= image_paragraphs(sys.argv[2] + "/es-kopya.heic")[0] == "Cómo escribir una carta"
sys.exit(0 if ok else 1)
