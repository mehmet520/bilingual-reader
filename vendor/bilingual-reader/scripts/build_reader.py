# Builds a multilingual HTML reading file from any text (a YouTube transcript, an article, notes).
# Usage: python3 build_reader.py <source folder> [--out-dir FOLDER] [--name NAME] [--check] [--no-glossary]
#           [--audio [local] [--voice LANG=VOICE ...] [--audio-langs tr,de]]
#   source folder: meta.json + <lang>.md for each language (any code of languages.json).
#   prepare_source.py writes it; the translations are written with the same headings and paragraph/list structure.
#   --check: only compares the structure of the languages (sections, texts, number and kind of blocks); exit 1 on a mismatch.
#   --out-dir: output folder; default <place>/<name>/, where <place> is the folder of the given file (meta.json "input_dir");
#     ~/Downloads for pasted or uploaded text and links, else the working folder.
#   --name: file name without extension; default meta.json's "name", else made from the title (ASCII, hyphens).
#   --audio: recorded audio for each language is embedded (Mac only: afconvert; Node and Edge/Chrome); it plays with the
#     screen locked. Voice: Microsoft neural (edge-tts, online), else macOS Premium/Enhanced; --audio local: macOS voices only.
#     Size: about 0.33 MB per minute of speech. --voice de=de-DE-KillianNeural or --voice tr=Yelda chooses a voice (reader_audio.py).
#     --audio-langs tr,de: recorded audio only for these languages; the page reads the others with the browser's voice (not locked).
#   The source is not embedded in the HTML and not kept: fetch_youtube.py writes it to a temporary folder.
# Markdown: "# " section (a module in the contents), "## " text (an article), "### " and below: headings in a text; blank lines separate paragraphs.
# meta.json: {"title": "...", "source_lang": "en", "source_url": "...", "name": "...", "input_dir": "...", "footer": "...", "source_at": "top" (optional),
#             "block_langs": {"<section>-<text>": {"<block>": {"l": "ar", "s": [["sentence", "de"]]}}}}
#             "page_id": the page's lasting id (reader_page.py); written here when the page is made for the first time
#             "settings": {"layout": "side" | "paragraph" | "sentence"} (optional): how the second language stands when the page opens; the reader's
#             own choice is then kept for this page alone (without it: side by side, one choice for every reading file)
#   block_langs (optional): blocks in another language in the source tab (l) and such sentences inside a paragraph (s)
#     an "s" entry may be a run inside a sentence (as written, with ** or ` marks): the page reads that sentence in parts
import argparse, datetime, html, json, os, pathlib, re, shutil, sys, tempfile

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from reader_page import LANG_NAME, LANG_TABLE, blocks_of, new_page_id, page, page_id_of, render_blocks, word_lists  # noqa: E402
from prepare_source import slug  # noqa: E402
from reader_messages import lang_name, msg  # noqa: E402
from whole_file import stoppable, write_whole  # noqa: E402  (the page core's; prepare_source puts its folder on the path)

# Order in the menus (number keys): the source language first, then this order; the page shows only languages with a <lang>.md
LANGS = {x["code"]: LANG_NAME[x["code"]] for x in LANG_TABLE}   # tab order: the source language first, then languages.json's order


# what a book's reading file is made without (the app's line "Source file: book.epub; left out: cover, index"); in ui_text.json, as "left out:"
LEFT_OUT = ("cover", "title page", "copyright page", "contents", "index", "bibliography")


def parse(md):
    """Markdown -> [[section title, [[text title, [lines]], ...]], ...]. A # line inside a code block is not a heading."""
    sections, sec, art, code = [], None, None, False
    for line in md.splitlines():
        if line.strip().startswith("```"):
            code = not code
        if not code and line.startswith("# "):
            sec = [line[2:].strip(), []]; sections.append(sec); art = None
            continue
        if not code and line.startswith("## "):
            if sec is None:
                sec = ["", []]; sections.append(sec)
            art = [line[3:].strip(), []]; sec[1].append(art)
            continue
        if art is None:
            if not line.strip():
                continue
            if sec is None:
                sec = ["", []]; sections.append(sec)
            art = ["", []]; sec[1].append(art)
        art[1].append(line)
    return sections


def out_dir(meta=None):
    """Output place: the folder of the file given on the computer (meta.json "input_dir", if writable); ~/Downloads for
    pasted or uploaded text and links, else the working folder; another place with --out-dir. In the default place the
    files go into a <name>/ subfolder."""
    i = pathlib.Path((meta or {}).get("input_dir") or "/nonexistent")
    if i.is_dir() and os.access(i, os.W_OK):
        return i
    d = pathlib.Path.home() / "Downloads"
    return d if d.is_dir() else pathlib.Path.cwd()


def main():
    ap = argparse.ArgumentParser(description=msg("Builds a multilingual HTML reading file."))
    ap.add_argument("src", type=pathlib.Path)
    ap.add_argument("--out-dir", type=pathlib.Path)
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--no-glossary", action="store_true")
    ap.add_argument("--name")
    ap.add_argument("--audio", nargs="?", const="online", choices=["online", "local"])
    ap.add_argument("--voice", action="append", default=[])
    ap.add_argument("--audio-langs")
    # --old-audio: a reading file whose recorded audio is reused (sentence and voice unchanged), e.g. the page being rebuilt
    # under another name; default: the output file itself when it exists
    ap.add_argument("--old-audio", type=pathlib.Path)
    ap.add_argument("--reciter", default="Minshawy_Murattal_128kbps")   # verse audio: EveryAyah folder name (everyayah.com/data/)
    ap.add_argument("--audio-format", choices=["aac", "mp3"], default="aac")   # mp3: when MP3 / lossless / high-quality audio is asked for
    a = ap.parse_args()
    src = a.src.expanduser().resolve()
    meta = json.loads((src / "meta.json").read_text())
    sl = meta.get("source_lang", "en")
    langs = [sl] + [l for l in LANGS if l != sl and (src / f"{l}.md").exists()]
    docs = {l: parse((src / f"{l}.md").read_text()) for l in langs}

    # Structure check: the same number of sections and texts in every language, the same number and kind of blocks per text
    problems, ok = [], {}
    base = docs[sl]
    for l in langs[1:]:
        d = docs[l]
        if [len(s[1]) for s in d] != [len(s[1]) for s in base]:
            problems.append(msg("%s: number of sections/texts differs: %s != %s") % (l, [len(s[1]) for s in d], [len(s[1]) for s in base]))
            continue
        for si, (bs, ds) in enumerate(zip(base, d)):
            for ai, (ba, da) in enumerate(zip(bs[1], ds[1])):
                bb, db = blocks_of("\n".join(ba[1])), blocks_of("\n".join(da[1]))
                tb, td = [b["t"] for b in bb], [b["t"] for b in db]
                if tb == td:
                    ok[(l, si, ai)] = True
                else:
                    problems.append(msg("%s: section %d, text %d (%s): blocks %d != %d (first difference: block %s)") % (
                        l, si + 1, ai + 1, ba[0] or msg("untitled"), len(td), len(tb),
                        next((i for i, (x, y) in enumerate(zip(tb, td)) if x != y), min(len(tb), len(td)))))
    for p in problems:
        print("MISMATCH", p)              # fixed token: make_reader.py reads it
    if a.check:
        print(msg("langs=%s sections=%d texts=%d mismatches=%d") % (langs, len(base), sum(len(s[1]) for s in base), len(problems)))
        sys.exit(1 if problems else 0)

    # Term equivalents only for the en/de/tr combination: none when the page has no German,
    # none in es/nl texts
    gloss = None
    if not a.no_glossary and "de" in langs and (HERE / "glossary.tsv").exists():
        from glossary import Glossary
        gloss = Glossary(HERE / "glossary.tsv")

    own = meta.get("block_langs", {})
    toc, body, n = [], [], 0
    for si, sec in enumerate(base):
        if sec[0]:
            toc.append(f'<li class="mod"><button type="button" class="mh" data-href="#s{si}">{html.escape(sec[0])}</button><ol>')
            body.append(f'<section class="module" id="s{si}"><h2 class="modh">{html.escape(sec[0])}</h2>')
        for ai, art in enumerate(sec[1]):
            n += 1
            title = art[0] or sec[0] or meta.get("title", "")
            blks = blocks_of("\n".join(art[1]))
            heads = {i for i, b in enumerate(blks) if b["t"] in ("h", "pre")}
            divs = []
            for l in langs:
                if l != sl and not ok.get((l, si, ai)):
                    continue
                lb = blks if l == sl else blocks_of("\n".join(docs[l][si][1][ai][1]))
                texts = [b["s"] for b in lb]
                if gloss and l in ("en", "de", "tr"):
                    texts = gloss.gloss(texts, l, heads)
                divs.append(f'<div class="v" data-v="{l}" lang="{l}">'
                            f'{render_blocks(lb, texts, langs=own.get(f"{si}-{ai}") if l == sl else None, lang=l, top=not sec[0])}</div>')
            anchor = f"a{si}-{ai}"
            toc.append(f'<li><a href="#{anchor}">{html.escape(title)}</a></li>')
            # the word meanings' lists after the file's last text (the module draws them: a chip per list, Abbreviations, Terms,
            # Words, All Words, All Terms), each with its Contents heading
            wlist = ""
            if si == len(base) - 1 and ai == len(sec[1]) - 1:
                wd = dict((meta.get("settings") or {}).get("words") or {})
                wd.setdefault("src", sl)
                wlist, wtoc = word_lists(wd)
                toc += [f'<li class="wl" id="toc-{a}"><a href="#{a}"><span>{n}</span></a></li>' for a, n in wtoc]
            hl = 3 if sec[0] else 2          # J-24: without a module heading the text title is h2
            body.append(f'<article class="item" id="{anchor}"><h{hl}>{html.escape(title)}</h{hl}>'
                        f'{"".join(divs)}{wlist}</article>')
        if sec[0]:
            toc.append("</ol></li>")
            body.append("</section>")

    # Footer: "Translations: <date>"; the translating agent's name is not written ("Translations: Claude." in older
    # meta.json files is removed too)
    url = meta.get("source_url")
    # an older footer's "Translations: Claude." and "Translations: <date>" go: the date is written below once
    note = re.sub(r"\s*(?:·\s*)?Translations:\s*(?:Claude\.?|\d{1,2}\.\d{1,2}\.\d{4})", "", meta.get("footer") or "").strip(" ·").rstrip(".")
    # "Source file: notes.md" stands in the language the app had when it made the page (make_reader.py): its label becomes the page's own text, which
    # follows the display language (ui_text.json); from_html.py reads it back without the tag
    note = re.sub(r"^(?:Source file|Kaynak dosya|Quelldatei): ", "<span>Source file:</span> ", html.escape(note))
    note = re.sub(r"; left out: ((?:%s)(?:, |$))+$" % "|".join(LEFT_OUT), lambda m: re.sub("left out:|" + "|".join(LEFT_OUT), r"<span>\g<0></span>", m.group()), note)
    parts = ([f'<span>Source:</span> <a href="{html.escape(url)}" target="_blank" rel="noopener">{html.escape(url)}</a>'] if url else []) + \
        ([note] if note else []) + ([f"<span>Translations:</span> <time datetime=\"{datetime.date.today():%Y-%m-%d}\">{datetime.date.today():%d.%m.%Y}</time>"] if len(langs) > 1 else [])  # one language: no translations
    # buildinfo: how the page was made (languages, engines, audio type, voices, recorded languages, terms; meta.json "settings"
    # without its report); from_html.py writes it back to meta.json, the Bilingual Reader app shows it when the page is given again
    info = {k: v for k, v in (meta.get("settings") or {}).items() if k not in ("report", "flags", "flagWords", "edits", "corrections")}   # a rebuilt page has no corrections
    if info.get("layout") not in (None, "side", "paragraph", "sentence"):
        raise SystemExit(msg("meta.json, settings, layout: %s is not side, paragraph or sentence") % info["layout"])
    info.update(langs=langs, audio="none", audio_langs=[], voices={})
    # Default output: <place>/<name>/<name>.html (out_dir()); with --out-dir that folder. The source (.md, meta.json)
    # is not kept: the HTML is the original; from_html.py recovers the source when needed.
    title = meta.get("title", src.name)
    name = a.name or meta.get("name") or slug(title)
    od = a.out_dir.expanduser().resolve() if a.out_dir else (out_dir(meta) / name).resolve()
    out = od / f"{name}.html"
    # the lasting id: the source's (from_html.py brings it back from the page), else that of the file written over (the same page made
    # again from its source), else a new one. The source gets it too: the page made again from it stays the same page
    pid = meta.get("page_id") or (page_id_of(out.read_text(encoding="utf-8")) if out.is_file() else None) or new_page_id()
    info["page_id"] = pid
    info["made"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")   # a correction made before it that is in the text is done
    if meta.get("page_id") != pid:
        write_whole(src / "meta.json", json.dumps({**meta, "page_id": pid}, ensure_ascii=False, indent=1) + "\n")
    if "terms" in info or gloss:
        info["terms"] = gloss is not None        # what the page really has: settings carried over from an older page may say otherwise

    # meta "source_at": "top" (the Bilingual Reader app, a web page's author, date and URL): the line goes under the title
    top = meta.get("source_at") == "top" and parts
    line = (('<p class="muted" id="src-top">' if top else '<p class="muted">') + " · ".join(parts) + "</p>") if parts else ""

    def foot_of(info):
        return ("" if top else line) + ('<script type="application/json" id="buildinfo">'
                + json.dumps(info, ensure_ascii=False).replace("</", "<\\/") + "</script>")
    foot = foot_of(info)

    od.mkdir(parents=True, exist_ok=True)
    oa = a.old_audio.expanduser() if a.old_audio else out
    old = oa.read_text() if a.audio and oa.exists() else None   # previously embedded audio (reader_audio.old_clips)
    args = (title, title, "".join(toc), (line if top else "") + "".join(body), foot, sl, langs)
    done = page(*args, page_id=pid)
    if a.audio:
        # Sentences come from the page itself (as read-aloud splits them): a page without audio in a temporary folder. The file of the last run, with its
        # recordings, stays until the new one is whole: recording takes minutes and can be stopped
        sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "sesli-okuma-modulu" / "scripts"))
        from reader_audio import html_of, make, texts_of
        with tempfile.TemporaryDirectory(prefix="reader-") as td:
            draft = pathlib.Path(td) / out.name
            draft.write_text(done, encoding="utf-8")
            t = texts_of(draft, a.audio_langs)   # --audio-langs: tabs to record; a tab not chosen is read with the browser's voice
        res = make(t, dict(v.split("=", 1) for v in a.voice), a.audio, html_path=out, old_html=old, fmt=a.audio_format, reciter=a.reciter, lang_name=lang_name) if t else {}
        if res:
            aud = html_of(res)
            m = re.search(r'<script type="application/json" id="audmap">(.*?)</script>', aud, re.S)
            amap = json.loads(m.group(1)) if m else {}
            info.update(audio="mac" if a.audio == "local" else "microsoft", audio_langs=[l for l in langs if l in amap],
                        voices={l: amap[l].get("voice", "") for l in langs if l in amap})
            done = page(*args[:4], foot_of(info), *args[5:], audio=aud, page_id=pid)
        # Which languages got recorded audio and which did not (no voice, no browser, an engine error): one JSON line
        # the caller (the Bilingual Reader app) turns into a warning; nothing silently missing
        asked = [l for l in langs if l in t] if t else list(a.audio_langs.split(",") if a.audio_langs else langs)
        # kept: languages whose recording came over from the previous HTML unchanged (no sentence recorded again)
        kept = sorted(k for k, v in (res or {}).items() if not k.startswith("_") and old and v.get("b64")
                      and f'id="aud-{k}">{v["b64"]}</script>' in old)
        print("AUDIO_REPORT " + json.dumps({"recorded": sorted(k for k in (res or {}) if not k.startswith("_")), "kept": kept,
                                            "skipped": sorted(l for l in asked if l not in (res or {}))}))
    write_whole(out, done)
    print(msg("%s  langs=%s texts=%d mismatches=%d size=%dKB") % (out, langs, n, len(problems), out.stat().st_size // 1024))


if __name__ == "__main__":
    stoppable()
    main()
