# Turns raw text (YouTube captions .vtt/.srt, plain text .txt, Markdown .md) into build_reader.py's source folder:
# meta.json + <lang>.md. Caption time stamps and repeated lines are dropped, sentences are joined into paragraphs
# (a new paragraph after a long pause or about every 5 sentences). Then the agent writes de.md / tr.md with the same
# structure and checks it with "build_reader.py <folder> --check".
# Usage: python3 prepare_source.py <input> <source folder> --lang en --title "Title" [--url URL]
# Output place: when the input is a file path the user gave, its folder goes into meta.json as
# "input_dir"; build_reader.py puts the output into a <name>/ subfolder there. Not for input in a temporary folder
# (pasted, downloaded or uploaded text the agent wrote there): its output goes to ~/Downloads/<name>/.
import argparse, html, json, pathlib, re, sys, tempfile, unicodedata

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from reader_messages import msg  # noqa: E402

TR = str.maketrans("çğıöşüÇĞİÖŞÜäßÄ", "cgiosuCGIOSUasA")


def slug(title):
    """File and folder names follow the English/ASCII rule: letters are simplified, hyphens replace spaces."""
    s = unicodedata.normalize("NFKD", title.translate(TR)).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:60] or "reader"


# Sentence end: a capital letter or digit; in Spanish also ¿ ¡ and Á É Í Ó Ú Ñ, in Dutch a sentence starting with 's / 't ('s Morgens)
SENT = re.compile(r'(?<=[.!?])["“”»\')]*\s+(?=["“„»(¿¡]?[A-ZÄÖÜÇĞİŞÁÉÍÓÚÑ0-9]|\'[st] )')
TIME = re.compile(r"(\d+):(\d\d):(\d\d)[.,](\d+)\s*-->\s*(\d+):(\d\d):(\d\d)[.,](\d+)")


def cues(text):
    """Captions -> [(start s, end s, text)]. The repetitions of YouTube's rolling automatic captions are dropped."""
    out, cur, last = [], None, ""
    for line in text.splitlines():
        m = TIME.search(line)
        if m:
            g = list(map(int, m.groups()))
            cur = [g[0] * 3600 + g[1] * 60 + g[2] + g[3] / 1000, g[4] * 3600 + g[5] * 60 + g[6] + g[7] / 1000, []]
            out.append(cur)
            continue
        # Tags are dropped, HTML entities (&gt; ...) decoded, the speaker change mark ">>" dropped
        s = re.sub(r"\s*>>\s*", " ", html.unescape(re.sub(r"<[^>]+>", "", line))).strip()
        if cur is None or not s or s == "WEBVTT" or s.isdigit() or s.startswith(("Kind:", "Language:", "NOTE")):
            continue
        if s != last:
            cur[2].append(s)
            last = s
    return [(a, b, " ".join(t)) for a, b, t in out if t]


def paragraphs_from_cues(cs, pause=2.5, per=5, maxlen=700):
    text, breaks, prev_end = "", set(), None
    for a, b, t in cs:
        if prev_end is not None and a - prev_end >= pause:
            breaks.add(len(text))
        text += (" " if text else "") + t
        prev_end = b
    sents, pos, out, cur = SENT.split(text), 0, [], []
    for s in sents:
        start = text.find(s, pos)
        if cur and (any(pos <= k <= start for k in breaks) or len(cur) >= per or sum(map(len, cur)) > maxlen):
            out.append(" ".join(cur)); cur = []
        cur.append(s.strip()); pos = start + len(s)
    if cur:
        out.append(" ".join(cur))
    return out


def is_temp(p):
    """Input in a temporary or upload folder is not the user's file (the agent writes pasted text there)."""
    roots = {pathlib.Path(tempfile.gettempdir()).resolve(), pathlib.Path("/tmp").resolve(), pathlib.Path("/mnt/data")}
    return any(r == p or r in p.parents for r in roots)


def main():
    ap = argparse.ArgumentParser(description=msg("Turns raw text into a reading file source."))
    ap.add_argument("input", type=pathlib.Path)
    ap.add_argument("dest", type=pathlib.Path)
    ap.add_argument("--lang", default="en", choices=[x["code"] for x in json.loads((pathlib.Path(__file__).parent / "languages.json").read_text(encoding="utf-8"))])
    ap.add_argument("--title", required=True)
    ap.add_argument("--url")
    a = ap.parse_args()
    raw = a.input.expanduser().read_text()
    dest = a.dest.expanduser()
    dest.mkdir(parents=True, exist_ok=True)
    if a.input.suffix.lower() in (".vtt", ".srt"):
        paras = paragraphs_from_cues(cues(raw))
        md = f"## {a.title}\n\n" + "\n\n".join(paras) + "\n"
        note = msg("If the captions have no punctuation, sentence splitting does not work; the agent fixes the punctuation first.")
    else:
        md = raw if re.search(r"^#{1,2} ", raw, re.M) else f"## {a.title}\n\n{raw.strip()}\n"
        note = ""
    (dest / f"{a.lang}.md").write_text(md)
    meta = {"title": a.title, "source_lang": a.lang}
    if a.url:
        meta["source_url"] = a.url
    inp = a.input.expanduser().resolve()
    if not is_temp(inp.parent):
        meta["input_dir"] = str(inp.parent)
    (dest / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1) + "\n")
    n = len([p for p in re.split(r"\n\s*\n", md) if p.strip()])
    print((msg("%s: %d blocks. Next: the other languages' .md files with the same structure; check: build_reader.py %s --check. %s")
           % (dest / (a.lang + ".md"), n, dest, note)).strip())


if __name__ == "__main__":
    main()
