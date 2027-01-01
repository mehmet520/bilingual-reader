# Collects a multi-page source folder (output of the kaynak-hazirlama skill) into one HTML reading file.
# Usage: python3 build_collection.py <source> [--export] [--check] [--out-dir D] [--name NAME] [--title T]
#                                        [--lang en] [--no-glossary]
# Source folder:
#   materials.json      the order of items[] is the reading order. An item with "status": "ok" and "file" comes with its text
#                       (without "file": the file's "Kaynak:" line = "url"); the others stay "no text" and are not in the contents.
#                       "module" (a number) and "lesson" on an item become section and lesson titles. Optional at the top:
#                       "title", "lang" (source language), "modules": {"1": "Module name"}.
#                       Without a title: the first item's title.
#   pages/<name>.md     a page (source language). Its translation pages/<lang>/<name>.json: {"source": hash, "blocks": [...]},
#                       in the order of pages/blocks/<name>.json written by --export; code blocks stay null.
#   transcripts/<name>.md video transcript (source language). Its translation transcripts/translated/<lang>/<name>.md (blank lines);
#                       transcripts/<lang>/<name>.md are the site's own subtitles and become an "(orig. subtitles)" tab.
# Images (![name](../assets/x)) are not embedded; they become links to the file in the source folder.
# --export: writes pages/blocks/<name>.json (the source of the translation) and stops.
# --check: writes no HTML; exit 1 if a translation is missing or stale (its source changed).
# Output place and name as in build_reader.py: ~/Downloads (else the working folder), --out-dir, --name.
import argparse, collections, datetime, hashlib, html, json, pathlib, re, sys

SCRIPTS = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SCRIPTS))
from reader_page import LANG_NAME, blocks_of, new_page_id, page, page_id_of, paragraphs, render_blocks  # noqa: E402
from build_reader import out_dir  # noqa: E402
from prepare_source import slug  # noqa: E402
import page_sentences  # noqa: E402  (prepare_source puts its folder on the path)
from reader_messages import msg  # noqa: E402
from whole_file import stoppable, write_whole  # noqa: E402

ORDER = ("de", "tr", "en", "es", "nl", "ar")  # order in the menu; source language first
# item kinds of the platform -> label (Coursera names); "page" and unknown kinds get no label
TYPE = {"supplement": "Reading", "lecture": "Video", "ungradedAssignment": "Practice", "staffGraded": "Quiz",
        "phasedPeer": "Peer review", "discussionPrompt": "Discussion", "coach": "Coach", "video": "Video"}
HEAD = re.compile(r"^(Kaynak|Alındı|Çeviri|Übersetzung|Dil):")
NOTE = re.compile(r"^<!--")  # our own notes added while collecting: not shown
IMG = re.compile(r"!\[([^\]]*)\]\((\S+?)\)")


def body_of(p):
    """(body, title): the title line and the header lines (Kaynak, Alindi, Dil ...) are dropped."""
    lines = p.read_text().splitlines()
    i = 1
    while i < len(lines) and (not lines[i].strip() or HEAD.match(lines[i])):
        i += 1
    return "\n".join(lines[i:]), lines[0].lstrip("# ").strip() if lines else ""


def source_hash(blocks):
    return hashlib.sha1(json.dumps([b["s"] for b in blocks], ensure_ascii=False).encode()).hexdigest()[:12]


def sentences(text, lang=""):
    return page_sentences.split_sentences([text], lang)[0]


def break_fractions(text):
    """Positions (0-1) of the paragraph ends in the text; transcripts are split at the sentence ends nearest to them."""
    paras = [re.sub(r"\s+", " ", p).strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    total, pos, out = sum(len(p) for p in paras) or 1, 0, []
    for p in paras[:-1]:
        pos += len(p)
        out.append(pos / total)
    return out


def split_aligned(text, fractions, ref=None, lang=""):
    """Splits text at sentence ends nearest to the given positions; every language gets the same number of paragraphs.
    ref=(number of sentences, cut points): with the same number of sentences the cuts are at the same sentences."""
    sents = sentences(text, lang)
    if ref and ref[0] == len(sents):
        bounds = [0] + ref[1] + [len(sents)]
        return [" ".join(sents[a:b]) for a, b in zip(bounds, bounds[1:])]
    ends, pos = [], 0
    for s in sents:
        pos += len(s)
        ends.append(pos)
    total = ends[-1] if ends else 1
    cuts, last = [], 0
    for f in fractions:
        cands = [i for i in range(last + 1, len(sents)) if i - 1 not in cuts]
        if not cands:
            break
        i = min(cands, key=lambda i: abs(ends[i - 1] / total - f))
        cuts.append(i)
        last = i
    bounds = [0] + cuts + [len(sents)]
    return [" ".join(sents[a:b]) for a, b in zip(bounds, bounds[1:])]


def main():
    ap = argparse.ArgumentParser(description=msg("Single HTML reading file from a multi-page source folder."))
    ap.add_argument("src", type=pathlib.Path)
    ap.add_argument("--export", action="store_true")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--no-glossary", action="store_true")
    ap.add_argument("--out-dir", type=pathlib.Path)
    ap.add_argument("--name")
    ap.add_argument("--title")
    ap.add_argument("--lang")
    a = ap.parse_args()
    src = a.src.expanduser().resolve()
    doc = json.loads((src / "materials.json").read_text())
    sl = a.lang or doc.get("lang", "en")
    P, T = src / "pages", src / "transcripts"

    if a.export:
        out = P / "blocks"
        out.mkdir(parents=True, exist_ok=True)
        files = sorted(P.glob("*.md"))
        for f in files:
            blks = blocks_of(body_of(f)[0])
            write_whole(out / f"{f.stem}.json", json.dumps(
                {"source": source_hash(blks), "blocks": [None if b["t"] == "pre" else b["s"] for b in blks]},
                ensure_ascii=False, indent=1))
        print(msg("%d pages -> %s") % (len(files), out))
        return

    tl = [l for l in ORDER if l != sl and ((P / l).is_dir() or (T / "translated" / l).is_dir())]
    sub = [l for l in ORDER if l != sl and (T / l).is_dir()]
    langs = [sl] + tl
    gloss = None
    if not a.no_glossary and "de" in langs and (SCRIPTS / "glossary.tsv").exists():
        from glossary import Glossary
        gloss = Glossary(SCRIPTS / "glossary.tsv")

    def glossed(texts, lang, skip=()):
        """Old marks are removed and terms added again from the list (the same equivalent everywhere); only en/de/tr."""
        if not gloss or lang not in ("en", "de", "tr"):
            return texts
        return gloss.gloss([Glossary.strip(t) if t else t for t in texts], lang, skip)

    by_url = {}
    for f in sorted(P.glob("*.md")) + sorted(T.glob("*.md")):
        m = re.search(r"^Kaynak: (\S+)", f.read_text(), re.M)
        if m:
            by_url.setdefault(m.group(1), f)

    def file_of(it):
        f = src / it["file"] if it.get("file") else by_url.get(it.get("url"))
        return f if f and f.is_file() and f.parent in (P, T) else None

    missing, stale, uneven, used = [], [], [], set()
    count, not_ok = collections.Counter(), collections.Counter()

    def translation(stem, lang, blks):
        f = P / lang / f"{stem}.json"
        if not f.exists():
            missing.append(f"pages/{lang}/{stem}.json")
            return None
        d = json.loads(f.read_text())
        if d.get("source") != source_hash(blks) or len(d.get("blocks", [])) != len(blks):
            stale.append(f"pages/{lang}/{stem}.json")
            return None
        return [b["s"] if b["t"] == "pre" else (t or b["s"]) for b, t in zip(blks, d["blocks"])]

    def images(texts):
        """![name](../assets/x) -> [name](file:///.../assets/x): images are not embedded (the file stays small), they open as links."""
        def one(m):
            u = m.group(2)
            if u.startswith("../"):
                u = (P / u).resolve().as_uri()
            return f"[{m.group(1) or 'image'}]({u})"
        return [IMG.sub(one, t) if t else t for t in texts]

    def tabs_html(tabs):
        return f'<div class="tabs" role="group" aria-label="Language">{"".join(tabs)}</div>'

    toc, main_, cur_mod, cur_les = [], [], None, None
    for it in doc["items"]:
        mod = it.get("module")
        if mod != cur_mod:
            if cur_mod is not None:
                toc.append("</ol></li>"); main_.append("</section>")
            if mod is not None:
                mt = (doc.get("modules") or {}).get(str(mod)) or f"Module {mod}"
                toc.append(f'<li class="mod"><button type="button" class="mh" data-href="#m{mod}">{html.escape(mt)}</button><ol>')
                main_.append(f'<section class="module" id="m{mod}"><h1>{html.escape(mt)}</h1>')
            cur_mod, cur_les = mod, None
        if it.get("lesson") and it["lesson"] != cur_les:
            cur_les = it["lesson"]
            main_.append(f'<h2 class="lesson">{html.escape(cur_les)}</h2>')
        st = it.get("status", "")
        f = file_of(it) if st == "ok" else None
        if st != "ok":
            not_ok[st.split(":")[0] or "?"] += 1
        title, content = it.get("title") or "", ""
        if f:
            used.add(f)
            body, h = body_of(f)
            if h and not re.fullmatch(r"[a-z0-9-]+", h):
                title = h
        if f and f.parent == P:
            blks = blocks_of(body)
            heads = {i for i, b in enumerate(blks) if b["t"] in ("h", "pre") or NOTE.match(b["s"])
                     or re.fullmatch(r"\*\*[^*]{1,80}\*\*", b["s"].strip())}
            tabs, divs = [], []
            for l in langs:
                texts = [b["s"] for b in blks] if l == sl else translation(f.stem, l, blks)
                if texts is None:
                    continue
                tabs.append(f'<button type="button" data-v="{l}" aria-pressed="false">{LANG_NAME[l]}</button>')
                divs.append(f'<div class="v" data-v="{l}" lang="{l}">{render_blocks(blks, images(glossed(texts, l, heads)), NOTE)}</div>')
            content = tabs_html(tabs) + "".join(divs)
            count["page"] += 1
        elif f:
            vers = [(sl, sl, LANG_NAME[sl], f)]
            for l in tl:
                g = T / "translated" / l / f.name
                if g.is_file():
                    vers.append((l, l, LANG_NAME[l], g))
                else:
                    missing.append(f"transcripts/translated/{l}/{f.name}")
            vers += [(f"{l}-sub", l, f"{LANG_NAME[l]} (orig. subtitles)", T / l / f.name) for l in sub
                     if (T / l / f.name).is_file()]
            # Paragraph limits from the agent's translation (the transcript itself is often one block); else from the source text
            texts = {v[0]: body_of(v[3])[0] for v in vers}
            ref_lang = next((v[0] for v in vers[1:] if v[0] in tl and break_fractions(texts[v[0]])), sl)
            ref_text = texts[ref_lang]
            fractions = break_fractions(ref_text)
            parts = split_aligned(ref_text, fractions, lang=ref_lang)
            ref = (len(sentences(ref_text, ref_lang)), [sum(len(sentences(x, ref_lang)) for x in parts[:k]) for k in range(1, len(parts))])
            tabs, divs, n_par = [], [], set()
            for code, lang, name, _ in vers:
                parts = split_aligned(glossed([texts[code]], lang)[0], fractions, ref, lang)
                n_par.add(len(parts))
                tabs.append(f'<button type="button" data-v="{code}" aria-pressed="false">{html.escape(name)}</button>')
                divs.append(f'<div class="v" data-v="{code}" lang="{lang}">{paragraphs(parts)}</div>')
            if len(n_par) > 1:
                uneven.append(f.name)
            content = tabs_html(tabs) + "".join(divs)
            count["video"] += 1
        else:
            content = '<p class="muted">No text collected for this item.</p>'
            count["empty"] += 1
        label = TYPE.get(it.get("type"), "")
        tag = f'<span class="tag">{label}</span> ' if label else ""
        anchor = f'i{it.get("n", sum(count.values()))}'
        empty = not f
        # An item without text is not in the contents; it stays in the text and "Hide empty items" hides it
        if not empty:
            toc.append(f'<li class="t-{html.escape(it.get("type") or "page")}"><a href="#{anchor}">{tag}{html.escape(title)}</a></li>')
        link = (f' <a class="src" target="_blank" rel="noopener" href="{html.escape(it["url"])}" title="Open the source">↗</a>'
                if it.get("url") else "")
        main_.append(f'<article class="item{" empty" if empty else ""}" id="{anchor}"><h3>{tag}{html.escape(title)}{link}</h3>'
                     f'{content}</article>')
    if cur_mod is not None:
        toc.append("</ol></li>"); main_.append("</section>")

    unplaced = sorted(str(p.relative_to(src)) for p in set(P.glob("*.md")) | set(T.glob("*.md")) if p not in used)
    for x in missing[:10] + stale[:10]:
        print("MISSING" if x in missing else "STALE  ", x)       # fixed tokens
    summary = msg("langs=%s pages=%d videos=%d without_text=%d translation_missing=%d translation_stale=%d paragraphs_differ=%s "
                  "not_ok=%s unplaced=%s") % (langs, count["page"], count["video"], count["empty"], len(missing), len(stale), uneven,
                                             dict(not_ok), unplaced)
    if a.check:
        print(summary)
        sys.exit(1 if missing or stale else 0)

    first = next((i.get("title") for i in doc["items"] if i.get("status") == "ok" and i.get("title")), None)
    title = a.title or doc.get("title") or first or src.name
    source = doc.get("source", "")
    foot = (f'<span>Source:</span> <a href="{html.escape(source)}" target="_blank" rel="noopener">{html.escape(source)}</a>'
            if source else "")
    foot += f', collected {html.escape(doc["collected"])}' if doc.get("collected") else ""
    if sub:
        foot += (". " if foot else "") + "“(orig. subtitles)”: the subtitles published with the video"
    # The translating agent's name is not written: "Translations: <date>"; without translations only the date
    day = f"{datetime.date.today():%d.%m.%Y}"
    foot = f'<p class="muted">{foot + " · " if foot else ""}{"<span>Translations:</span> " + day if tl else day}</p>'
    od = a.out_dir.expanduser().resolve() if a.out_dir else out_dir()
    od.mkdir(parents=True, exist_ok=True)
    out = od / f"{a.name or slug(title)}.html"
    pid = (page_id_of(out.read_text(encoding="utf-8")) if out.is_file() else None) or new_page_id()      # made again in its place, it stays the same page
    write_whole(out, page(title, title, "".join(toc), "".join(main_), foot, sl, langs, page_id=pid))
    print(msg("%s  %s size=%dKB") % (out, summary, out.stat().st_size // 1024))


if __name__ == "__main__":
    stoppable()
    main()
