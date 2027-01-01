#!/usr/bin/env python3
"""measure_words.py - measures the word meanings (word_meanings.py) on a fixed set of German texts at several word levels, with
the engine order of Bilingual Reader's settings (real engines need the Keychain: run it in your own Terminal) or the mock engine.
Each text is downloaded once (web_source.py) into /tmp/br-word-measure/texts, cut to about MAX_WORDS words in whole paragraphs,
then made into a reading file (German -> Turkish, Word meanings on) once per word level. Per text and level it prints: words,
technical yes/no, meanings, meanings per 1000 words, the most in one sentence and the list; at the end a summary table. The same
output goes to /tmp/br-word-measure/results.txt.
Usage: ~/Agent-Works/00_Ortak/python3 scripts/measure_words.py [--levels B1,B2,C1] [--words 20-30] [--terms 10-15] [--word-candidates 30] [--term-candidates 15] [--only 3,7] [--engines mock]"""
import json, os, re, subprocess, sys, time

K = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, K)
PY = os.environ.get("OKUMA_PYTHON") or os.path.expanduser("~/Agent-Works/00_Ortak/python3")
WORK = "/tmp/br-word-measure"
MAX_WORDS = 700
# (name, what it is, address): different kinds and language levels; a children's text on a technical topic is not technical
SOURCES = [
    ("1-easy-language-news", "Leichte Sprache news (nachrichtenleicht.de)", "https://www.nachrichtenleicht.de/winter-sonnen-wende-100.html"),
    ("2-children-general", "children's encyclopedia, general topic", "https://klexikon.zum.de/wiki/Weihnachten"),
    ("3-children-it-topic", "children's encyclopedia, IT topic", "https://klexikon.zum.de/wiki/Internet"),
    ("4-news", "news article (tagesschau.de)", "https://www.tagesschau.de/wirtschaft/verbraucher/mieten-kaufpreise-haeuser-wohnungen-100.html"),
    ("5-opinion", "opinion column (taz.de)", "https://taz.de/Der-Stimmzettel-als-Waffe/!6240579/"),
    ("6-science-news", "science news for the general public (tagesschau.de)", "https://www.tagesschau.de/wissen/weltraum/beide-stufen-von-spacex-rakete-wieder-gelandet-100.html"),
    ("7-technical-it", "IT news for specialists (heise.de)", "https://www.heise.de/news/SK-Hynix-demonstriert-ferroelektrischen-NAND-Speicherchip-mit-176-Lagen-11569921.html"),
    ("8-technical-physics", "physics encyclopedia article for adults (de.wikipedia.org)", "https://de.wikipedia.org/wiki/Quantenverschr%C3%A4nkung"),
]


def arg(name, default):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv[:-1] else default


def engines():
    """The settings' engine order (Apple left out: it writes no word meanings) and the API providers' addresses and models"""
    if arg("--engines", ""):
        return arg("--engines", "").split(","), {}, {}
    st = json.load(open(os.path.expanduser("~/Library/Application Support/io.github.mehmet520.bilingual-reader/settings.json")))
    g = st.get("general", {})
    on, order = g.get("fallback", []), g.get("engineOrder", [])
    chain = [e for e in order if e in on] + [e for e in on if e not in order]
    chain = [e for e in chain if e != "apple"] or chain
    presets = {p["id"]: p for p in json.load(open(os.path.join(K, "vendor/yapay-zeka-motorlari-modulu/scripts/ai_engines/providers.json")))}
    cfg = {}
    for e in chain:
        if e.startswith("api:") and e[4:] in presets:
            p = presets[e[4:]]
            cfg[e[4:]] = {"url": (g.get("apiURLs") or {}).get(e[4:]) or p["url"],
                          "model": (g.get("apiModels") or {}).get(e[4:]) or ("auto" if p.get("candidates") else p["model"])}
    return chain, cfg, g


def text_of(name, url):
    """The text's Markdown (downloaded once), cut after the paragraph that reaches MAX_WORDS"""
    f = os.path.join(WORK, "texts", name + ".md")
    if not os.path.exists(f):
        import app_paths, web_source
        from document_text import web_page
        app_paths.use_module("trafilatura")       # where Settings > Components installed it
        html, final = web_source.download(url)
        info = web_page.extract(html, final)
        keep, n = [], 0
        for p in web_page.tidy(info["markdown"]).split("\n\n"):
            keep.append(p); n += len(re.findall(r"\w+", p))
            if n >= MAX_WORDS:
                break
        os.makedirs(os.path.dirname(f), exist_ok=True)
        body = "\n\n".join(keep)
        open(f, "w", encoding="utf-8").write((body if body.startswith("#") else "# %s\n\n%s" % (info["title"] or name, body)) + "\n")
    return f


def main():
    levels = arg("--levels", "B1,B2,C1").split(",")
    global RANGE_ARGS                                 # per 1000 words, as Settings > Words (default 20-30 words, 10-15 terms)
    RANGE_ARGS = ["--word-range", arg("--words", "20-30"), "--term-range", arg("--terms", "10-15")] + \
        (["--word-candidates", arg("--word-candidates", "")] if arg("--word-candidates", "") else []) + \
        (["--term-candidates", arg("--term-candidates", "")] if arg("--term-candidates", "") else [])
    only = set(arg("--only", "").split(",")) - {""}
    chain, cfg, g = engines()
    res = open(os.path.join(WORK, "results.txt"), "w", encoding="utf-8")
    say = lambda s="": (print(s, flush=True), res.write(s + "\n"))
    say("engines: %s · word levels: %s · %s" % (" > ".join(chain), ", ".join(levels), time.strftime("%d.%m.%Y %H:%M")))
    table = []
    for name, what, url in SOURCES:
        if only and name.split("-")[0] not in only:
            continue
        try:
            f = text_of(name, url)
        except Exception as e:                          # a page that moved or is gone: the others still run
            say("\n== %s: DOWNLOAD FAILED (%s) %s" % (name, e, url)); continue
        say("\n== %s · %s\n   %s" % (name, what, url))
        for lv in levels:
            t0 = time.time()
            args = [PY, os.path.join(K, "make_reader.py"), f, "--hedef", os.path.join(WORK, "out", lv), "--langs", "tr",
                    "--source-lang", "de", "--engine", chain[0], "--fallback", ",".join(chain[1:]) or "none",
                    "--word-meanings", "--word-level", lv, "--events", "--ui-lang", "en"] + RANGE_ARGS
            if cfg: args += ["--api-config", json.dumps(cfg)]
            if g.get("claudeHost"): args += ["--claude-host", g["claudeHost"]]
            if g.get("codexHost"): args += ["--codex-host", g["codexHost"]]
            r = subprocess.run(args, capture_output=True, text=True, env=dict(os.environ, OKUMA_LAYOUT="file"))
            ev = [json.loads(l) for l in r.stdout.splitlines() if l.startswith("{")]
            done = [e for e in ev if e.get("event") == "file_done"]
            rep = next((e for e in ev if e.get("event") == "words_report"), {})
            if not done:
                say("   %s: FAILED %s" % (lv, (r.stdout + r.stderr)[-400:].replace("\n", " "))); continue
            bi = json.loads(re.search(r'id="buildinfo">(.*?)</script>', open(done[0]["html"], encoding="utf-8").read(), re.S).group(1))
            items = [x for v in ((bi.get("words") or {}).get("items") or {}).values() for x in v]
            words = rep.get("source_words") or 1
            row = {"text": name, "level": lv, "words": words, "technical": "yes" if rep.get("technical") else "no",
                   "meanings": len(items), "per1000": len(items) * 1000 / words, "max": rep.get("max_per_sentence", 0)}
            table.append(row)
            say("   -- word level %s (%.0f s): words %d · sentences %d · technical %s · meanings %d · per 1000 words %.1f · "
                "most in one sentence %d · engine %s" % (lv, time.time() - t0, words, rep.get("sentences", 0), row["technical"],
                                                         row["meanings"], row["per1000"], row["max"], rep.get("engine")))
            for x in items:
                say("      %s%s — %s%s%s" % (x["w"], " (%s)" % x["l"] if x.get("l") else "", x["m"],
                                            " · " + x["t"] if x.get("t") else "", "  [term]" if x.get("k") == "term" else ""))
            say("      candidates asked per 1000 words: %s · ranked candidates kept: %s · characters to / from the engine per 1000 words: %d / %d"
                % (rep.get("asked_candidates"), rep.get("candidates"), rep.get("chars_in", 0) * 1000 // words, rep.get("chars_out", 0) * 1000 // words))
            for name, st in (rep.get("engines") or {}).items():   # which engines followed the instructions
                say("      engine %s: %d answers, %d rejected, terms %d, without equivalent %d, explanation cut %d"
                    % (name, st.get("answers", 0), st.get("rejected", 0), st.get("terms", 0), st.get("no_equivalent", 0), st.get("long", 0)))
            for e in ev:
                if e.get("event") == "warning":
                    say("      warning: %s" % str(e.get("detail", e.get("code")))[:200])
    say("\n%-22s %-5s %6s %-9s %8s %8s %4s" % ("text", "level", "words", "technical", "meanings", "per 1000", "max"))
    for r in table:
        say("%-22s %-5s %6d %-9s %8d %8.1f %4d" % (r["text"], r["level"], r["words"], r["technical"], r["meanings"], r["per1000"], r["max"]))
    say("\nreading files: %s/out/<level> · this output: %s/results.txt" % (WORK, WORK))


if __name__ == "__main__":
    main()
