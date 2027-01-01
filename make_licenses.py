#!/usr/bin/env python3
"""make_licenses.py - writes THIRD_PARTY_LICENSES: the full license texts of what the app bundles. Run it when the
Python release in build_app.sh (PY_REL) or Sparkle's in scripts/sparkle.sh changes, or something by somebody else comes into the app
(tests/licenses_test.py looks for it in the built app):  python3 make_licenses.py

  - CPython and the libraries linked into its modules, from the release's "full" archive (python/PYTHON.json says which
    license belongs to which module; Tk, Tcl and X11 are left out like _tkinter in build_app.sh). The archive is checked
    against the release's SHA256SUMS and kept in the build cache.
  - pip and the libraries it vendors (pip stays in the app: Components installs yt-dlp and edge-tts with it).
  - Sparkle (in-app updates) with what it carries itself (bsdiff, sais-lite, Ed25519, SUSignatureVerifier), its own LICENSE file from the build cache.
  - Amiri (SIL OFL 1.1), from vendor/bilingual-reader/scripts/fonts.
  - simplemma (MIT) with the sources of its dictionary data, and the CEFR-J Wordlist (its acknowledgement), from vendor/kelime-verisi and vendor/kelime-anlamlari-modulu (the word modules).
  - Floating UI (MIT; places the reading page's popovers), from vendor/sayfa-cekirdegi (the page core).
  - Feather Icons (MIT): one icon in the reading files of version 1.2 (tests/data/page-1.2.html.br).
  - A list of the components users download themselves; they are not distributed with the app."""
import hashlib, io, json, os, re, subprocess, sys, tarfile, urllib.request

K = os.path.dirname(os.path.abspath(__file__))
SRC = open(os.path.join(K, "build_app.sh"), encoding="utf-8").read()
REL = re.search(r"PY_REL=(\d+)", SRC).group(1)
VER = re.search(r"PY_VER=([\d.]+)", SRC).group(1)
NAME = f"cpython-{VER}+{REL}-aarch64-apple-darwin-pgo+lto-full.tar.zst"
URL = f"https://github.com/astral-sh/python-build-standalone/releases/download/{REL}/" + NAME.replace("+", "%2B")
CACHE = os.path.expanduser("~/Library/Caches/io.github.mehmet520.bilingual-reader")
MIT = """Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE."""
FEATHER = "The MIT License (MIT)\n\nCopyright (c) 2013-2023 Cole Bemis\n\n" + MIT
# simplemma's README (2.0.0, "Credits and licenses") names these sources, the most important first; the licenses are the ones the sources state themselves (read on 1.1.2027)
SIMPLEMMA_DATA = """The word lists of simplemma for German and English (de.plzma, en.plzma) and the index made from them for a faster start (lookup/de.idx,
lookup/en.idx) contain information from the sources below, each under its own license. They stand unchanged, and open to everybody, in
https://github.com/adbar/simplemma/tree/v2.0.0 and, with the index, in https://github.com/mehmet520/bilingual-reader.

- Lemmatization lists by Michal Měchura, Open Database License (ODbL) 1.0
  https://github.com/michmech/lemmatization-lists  https://opendatacommons.org/licenses/odbl/1-0/
- Wiktionary, the entries packaged by the Kaikki project, Creative Commons Attribution-ShareAlike (CC BY-SA) 4.0
  https://kaikki.org/  https://creativecommons.org/licenses/by-sa/4.0/
- FreeLing, TALP Research Center, Universitat Politècnica de Catalunya; its German dictionary is from Morphy by Wolfgang Lezius, extracted by Daniel Naber,
  Creative Commons Attribution-ShareAlike (CC BY-SA) 3.0; the licenses of its other data: part 2b of its COPYING
  https://github.com/TALP-UPC/FreeLing/blob/master/COPYING  https://creativecommons.org/licenses/by-sa/3.0/
- spaCy lookups data, Copyright (c) 2019 ExplosionAI GmbH, MIT License (text above)
  https://github.com/explosion/spacy-lookups-data
- UniMorph, Creative Commons Attribution-ShareAlike (CC BY-SA) 3.0
  https://unimorph.github.io/  https://creativecommons.org/licenses/by-sa/3.0/
- Wikinflection corpus by Eleni Metheniti, Creative Commons Attribution (CC BY) 4.0
  https://github.com/lenakmeth/Wikinflection-Corpus  https://creativecommons.org/licenses/by/4.0/"""
USER_DOWNLOADED = [
    ("pandoc", "GPL-2.0-or-later", "https://github.com/jgm/pandoc/blob/main/COPYRIGHT"),
    ("Poppler", "GPL-2.0-or-later", "https://gitlab.freedesktop.org/poppler/poppler/-/blob/master/COPYING"),
    ("Node.js", "MIT and the licenses of its dependencies", "https://github.com/nodejs/node/blob/main/LICENSE"),
    ("yt-dlp", "Unlicense", "https://github.com/yt-dlp/yt-dlp/blob/master/LICENSE"),
    ("edge-tts", "LGPL-3.0", "https://github.com/rany2/edge-tts/blob/master/LICENSE"),
    ("trafilatura", "Apache-2.0", "https://github.com/adbar/trafilatura/blob/master/LICENSE"),
    ("Shaikh Hamdullah Mushaf (font)", "Copyright (c) 2011 Muhammet Abay, all rights reserved; published for free download by "
     "Diyanet İşleri Başkanlığı", "https://kuran.diyanet.gov.tr/yayinlarimiz"),
    ("The Oxford 3000 and 5000 by CEFR level (Level Lists)", "© Oxford University Press; fetched for the user's own use",
     "https://www.oxfordlearnersdictionaries.com/wordlists/oxford3000-5000"),
    ("Goethe-Zertifikat Wortlisten A1, A2, B1 (Level Lists)", "© Goethe-Institut und ÖSD; fetched for the user's own use",
     "https://www.goethe.de/de/spr/kup/prf/prf.html"),
]


def full_archive():
    path = os.path.join(CACHE, NAME)
    sums = open(os.path.join(CACHE, f"SHA256SUMS-{REL}")).read()
    want = next(l.split()[0] for l in sums.splitlines() if l.split()[1:] == [NAME])
    if not os.path.exists(path):
        urllib.request.urlretrieve(URL, path + ".part"); os.replace(path + ".part", path)
    got = hashlib.sha256(open(path, "rb").read()).hexdigest()
    if got != want:
        sys.exit(f"checksum differs: {path}")
    return path


def sparkle():
    """(version, the LICENSE file of the release the app is built with): scripts/sparkle.sh downloads and checks it"""
    sh = lambda c: subprocess.run(["/bin/bash", "-c", '. "$0/scripts/sparkle.sh"; ' + c, K], capture_output=True, text=True, check=True).stdout.strip()
    return sh('echo "$SPARKLE_VERSION"'), open(os.path.join(sh("sparkle_dir"), "LICENSE"), encoding="utf-8").read()


def main():
    data = subprocess.run(["zstd", "-dc", full_archive()], capture_output=True, check=True).stdout
    tar = tarfile.open(fileobj=io.BytesIO(data))
    read = lambda n: tar.extractfile("python/" + n).read().decode("utf-8", "replace")
    info = json.loads(read("PYTHON.json"))
    used = {}
    for mod, variants in info["build_info"]["extensions"].items():
        if "tkinter" in mod:
            continue
        for v in variants:
            for p in v.get("license_paths") or []:
                used.setdefault(p, set()).add(mod)
    out = ["THIRD-PARTY LICENSES", "", "Bilingual Reader bundles the software below. Each part keeps its own license; the",
           "full texts follow. Bilingual Reader's own code: see LICENSE.", ""]
    parts = []
    def part(title, text):
        parts.append(title)
        out.extend(["=" * 100, title, "=" * 100, "", text.strip(), ""])
    part(f"CPython {VER} (python-build-standalone {REL}) - Python Software Foundation License", read(info["license_path"]))
    for p in sorted(used):
        lib = re.sub(r"^licenses/LICENSE\.|\.txt$", "", p)
        part(f"{lib} - linked into the Python modules {', '.join(sorted(used[p]))}", read(p))
    pip = sorted(m.name for m in tar.getmembers() if "/site-packages/pip-" in m.name and "/licenses/" in m.name and m.isfile())
    for n in pip:
        rel = n.split("/licenses/", 1)[1]
        part("pip" if rel in ("LICENSE.txt", "AUTHORS.txt") and rel == "LICENSE.txt" else f"pip: {rel}", tar.extractfile(n).read().decode("utf-8", "replace"))
    version, text = sparkle()
    part(f"Sparkle {version} (in-app updates; with bsdiff, sais-lite, Ed25519 and SUSignatureVerifier) - MIT License and the licenses of its parts", text)
    amiri = os.path.join(K, "vendor", "bilingual-reader", "scripts", "fonts", "Amiri-OFL.txt")
    part("Amiri (Arabic font) - SIL Open Font License 1.1", open(amiri, encoding="utf-8").read())
    wm = os.path.join(K, "vendor", "kelime-anlamlari-modulu")
    part("simplemma 2.0.0 (dictionary forms, in the word entry module kelime-verisi) - MIT License",
         open(os.path.join(K, "vendor", "kelime-verisi", "scripts", "word_entry", "_vendor", "simplemma", "LICENSE"), encoding="utf-8").read())
    part("simplemma 2.0.0: the sources of its German and English dictionary data", SIMPLEMMA_DATA)
    with open(os.path.join(wm, "assets", "levels", "en", "cefrj.tsv"), encoding="utf-8") as f:
        cefrj = json.loads(f.readline()[1:])
    part("CEFR-J Wordlist 1.6 (level list, in the word meanings module)", cefrj["licence"] + ".\nhttps://www.cefr-j.org/download.html")
    part("Floating UI 1.8.1 (@floating-ui/core, @floating-ui/dom; places the reading page's popovers, in the page core sayfa-cekirdegi) - MIT License",
         open(os.path.join(K, "vendor", "sayfa-cekirdegi", "assets", "floating-ui.LICENSE"), encoding="utf-8").read())
    part("Feather Icons (the gear in reading files made with version 1.2; one of them is a test file in the source) - MIT License", FEATHER)
    out.extend(["=" * 100, "Components users download themselves (not distributed with the app)", "=" * 100, ""])
    for name, lic, url in USER_DOWNLOADED:
        out.append(f"- {name}: {lic}. {url}")
    out.append("")
    open(os.path.join(K, "THIRD_PARTY_LICENSES"), "w", encoding="utf-8").write("\n".join(out))
    print(f"THIRD_PARTY_LICENSES: {len(parts)} texts")


if __name__ == "__main__":
    main()
