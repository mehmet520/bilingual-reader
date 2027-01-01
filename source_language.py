"""source_language.py - the language of the source, and the parts of it that are in another language (marked for the page's voices)."""
import json, re, subprocess, sys

import app_paths
from document_source import is_arabic
from worker_base import LANGS, _


NL_JS = r"""
ObjC.import('NaturalLanguage');
function run(argv) {
  var d = $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile;
  var s = $.NSString.alloc.initWithDataEncoding(d, $.NSUTF8StringEncoding);
  var r = $.NLLanguageRecognizer.alloc.init;
  r.languageConstraints = $(["tr","de","en","es","nl","ar"]);
  r.processString(s);
  return JSON.stringify(ObjC.deepUnwrap(r.languageHypothesesWithMaximum(5)));
}
"""

COMMON_WORDS = {
    "tr": "ve bir bu da de için ile çok ne gibi daha olarak olan ama var değil ben sen o biz şu kadar sonra",
    "de": "der die das und ist nicht ein eine zu den mit von sich auch auf für es im dem wir ich sie werden",
    "en": "the and is of to in that it for with as are this be was on not you have by from they we",
    "es": "el la los las y es de que en un una por con para no se del al lo como más pero su",
    "nl": "de het een en is van dat niet in op te zijn met voor ook maar er aan dit die wordt bij",
}


def detect_language(text):
    """macOS NaturalLanguage (limited to the six languages); otherwise counting common words. Returns (lang, method)."""
    sample = re.sub(r"```.*?```", " ", text, flags=re.S)[:8000]
    try:
        r = subprocess.run(["/usr/bin/osascript", "-l", "JavaScript", "-e", NL_JS], input=sample, capture_output=True,
                           text=True, timeout=60)
        h = json.loads(r.stdout.strip() or "{}")
        if h:
            lang, p = max(h.items(), key=lambda x: x[1])
            if lang in LANGS and p >= 0.5:
                return lang, "NaturalLanguage %.2f" % p
    except Exception:
        pass
    words = re.findall(r"\w+", sample.lower())
    score = {d: sum(1 for w in words if w in set(v.split())) for d, v in COMMON_WORDS.items()}
    lang = max(score, key=score.get)
    return (lang if score[lang] else "en"), _("word count")


# A run set off inside a sentence: **bold**, `code` or quotes ("…", “…”, „…“, «…»). Bold and code keep their marks (the
# page shows them as <strong>, <code>; the span goes around them), quotes stay outside the span.
RUN = re.compile(r'\*\*([^*]+)\*\*|`([^`]+)`|"([^"]+)"|“([^”]+)”|„([^“”]+)[“”]|«([^»]+)»')


def runs_of(sentence):
    """[(text as written in the markdown, words)] for the runs set off inside a sentence"""
    out = []
    for m in RUN.finditer(sentence):
        inner = next(g for g in m.groups() if g is not None).strip()
        out.append((m.group(0) if m.group(0)[0] in "*`" else inner, inner))
    return out


def block_langs(md, lang):
    """meta.json "block_langs": blocks of the source tab in another language than the tab (l) and sentences in another
    language inside a paragraph (s), {"<section>-<text>": {"<block>": {"l": "ar", "s": [["sentence", "de"]]}}}. Blocks are
    counted by the skill's own functions, so the numbers match the page. Arabic is known by its script, the other languages
    by the same certainty rule as the translation (sure_lang). An English run of 4 words or more inside a sentence of another
    language, set off by quotes, bold or inline code (runs_of), is listed in "s" too: the page reads that sentence in parts,
    each with its own voice."""
    sys.path.insert(0, app_paths.READER)
    from build_reader import parse
    from reader_page import blocks_of
    import translate_doc as td
    blocks = [(f"{si}-{ai}", str(i), b["s"]) for si, sec in enumerate(parse(md)) for ai, art in enumerate(sec[1])
              for i, b in enumerate(blocks_of("\n".join(art[1]))) if b["t"] != "pre"]
    sentences = [[s for line in td.split_sentences(t.split("\n"), lang) for s in line] for _, _, t in blocks]
    items = [{"id": f"b{k}", "t": t} for k, (_, _, t) in enumerate(blocks)]
    items += [{"id": f"b{k}s{j}", "t": c} for k, cs in enumerate(sentences) for j, c in enumerate(cs)]
    runs = {(k, j): runs_of(c) for k, cs in enumerate(sentences) for j, c in enumerate(cs)}
    items += [{"id": f"b{k}s{j}r{n}", "t": w} for (k, j), rs in runs.items() for n, (_, w) in enumerate(rs)]
    found = td.detect_langs(items, list(td.DETECT))
    result = {}
    for k, (key, i, t) in enumerate(blocks):
        bl = "ar" if is_arabic(t) else td.sure_lang(t, found.get(f"b{k}")) or lang
        e = {"l": bl} if bl != lang else {}
        if bl != "ar":                                  # the skill marks Arabic-script sentences itself
            ss = [[c, l] for j, c in enumerate(sentences[k]) if not is_arabic(c)
                  for l in [td.sure_lang(c, found.get(f"b{k}s{j}"))] if l and l not in (bl, "ar")]
            whole = {c for c, _ in ss} if len(sentences[k]) > 1 else set()
            parts = [[key, "en"] for j, c in enumerate(sentences[k]) if c not in whole and not is_arabic(c)
                     for n, (key, w) in enumerate(runs[(k, j)])
                     if bl != "en" and td.sure_lang(w, found.get(f"b{k}s{j}r{n}")) == "en"]
            if (ss and len(sentences[k]) > 1) or parts:
                e["s"] = (ss if len(sentences[k]) > 1 else []) + parts
        if e:
            result.setdefault(key, {})[i] = e
    return result
