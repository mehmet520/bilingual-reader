"""sentence_repair_test.py - abbreviations and ordinals do not end a sentence (translate_doc.repair). Usage: sentence_repair_test.py <repo>"""
import sys
sys.path.insert(0, sys.argv[1])
import translate_doc as T
r = T.repair(["Prof.", "Dr.", "Ahmet Bey 2.", "kattaki odada.", "Sayın Av.", "Kemal geldi.", "A.", "Demir sagte das."], "tr")
sys.exit(0 if r == ["Prof. Dr. Ahmet Bey 2. kattaki odada.", "Sayın Av. Kemal geldi.", "A. Demir sagte das."] else print(r) or 1)
