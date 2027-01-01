#!/usr/bin/env python3
"""palette_contrast.py - contrast of colour palettes in every theme of the reading page (WCAG formula).
For each palette and theme: text on each of the 12 sentence colours that are on (>= 7), text on the read-aloud highlight
(Auto or the chosen colour; >= 7), the highlight's frame against the sentence colours and the page background (>= 4.5).
Usage: palette_contrast.py <reader_page.py> <palettes.json | Swift file with shippedJSON> [--json]"""
import glob, json, os, re, sys

def rgb(h): h = h.lstrip('#'); return [int(h[i:i + 2], 16) for i in (0, 2, 4)]
def lum(c):
    f = lambda v: (lambda x: x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4)(v / 255)
    r, g, b = c; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
def ratio(a, b): x, y = sorted([lum(a), lum(b)], reverse=True); return (x + 0.05) / (y + 0.05)

# the shared theme set (web-uygulama-standartlari.md §7); Ivory is the page's :root, the dark themes share one block of dark values
LIGHT = ["original", "ivory", "paper", "sepia", "parchment", "green", "fresh", "blue"]
DARK = ["night", "quiet", "gray", "slate", "calm", "focus", "ocean", "forest"]
DARK_RX = r':root:is\(\[data-theme="night"\][^{]*\{(--c0:[^}]*)\}'
# page and text colours of each theme: the shared theme module's themes.css (tema-modulu skill), found beside the
# reader_page.py folder as in ~/.agent-skills and vendor/ (load_theme_set)
TE = {}


def load_theme_set(reader_py):
    """Reads themes.css of the theme module beside reader_page.py's folder into TE: {theme: {token: value}}."""
    f = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(reader_py)))), "tema-modulu", "assets", "themes.css")
    for t, b in re.findall(r'\[data-theme-name="([\w-]+)"\]\s*\{([^}]*)\}', open(f, encoding="utf-8").read()):
        TE[t] = dict((n, v.strip()) for n, v in re.findall(r"--([\w-]+)\s*:\s*([^;]+);", b))


def page_css(reader_py):
    """The reading page's own style: the files of assets/page/ beside reader_page.py's folder (one a topic; the colours are in colors.css)."""
    d = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(reader_py))), "assets", "page")
    return "\n".join(open(f, encoding="utf-8").read() for f in sorted(glob.glob(os.path.join(d, "*.css"))))


def themes(css):
    """theme -> {bg, fg (text on colour), dark, hl, hlmark, spfa}"""
    # every plain :root block (the colours, and the type scale and sizes in their own block)
    root = dict(re.findall(r"--([\w-]+):([^;}]+)", ";".join(re.findall(r"^:root\{([^}]*)\}", css, re.M))))
    out = {}
    for t in LIGHT + DARK:
        v = dict(root)
        dark = t in DARK
        if dark:
            v.update(re.findall(r"--([\w-]+):([^;}]+)", re.search(DARK_RX, css).group(1)))
        for blk in re.findall(r':root\[data-theme="%s"\]\{([^}]*)\}' % t, css):    # the page's own per-theme values (--spfa, --err), in every rule of the theme
            v.update(re.findall(r"--([\w-]+):([^;}]+)", blk))
        if t in TE:
            v.update(bg=TE[t]["paper"], fg=TE[t]["ink"])
        hl = v["hl"]; mark = hl if v["hlmark"].startswith("var(") else v["hlmark"]
        fg = "#d9d4c7" if t == "quiet" else v["fg"]          # quiet: coloured blocks get light text (reader_page.py CSS)
        out[t] = {"bg": v["bg"], "fg": fg, "pagefg": v["fg"], "dark": dark, "hl": hl, "mark": mark, "spfa": float(v.get("spfa", "30%").rstrip("%"))}
    return out

def auto_text(fill, bg, fg):
    """as the page's autoText: the theme's text colour when it reaches 7:1 on the fill laid over the background, else black or white"""
    f, b = rgb(fill[:7]), rgb(bg); a = int(fill[7:9], 16) / 255 if len(fill) > 7 else 1
    m = [round(f[i] * a + b[i] * (1 - a)) for i in range(3)]
    if ratio(rgb(fg), m) >= 7: return fg, m
    return ("#000000" if ratio([0, 0, 0], m) >= ratio([255, 255, 255], m) else "#ffffff"), m

def measure(p, th):
    """-> {theme: {"text": min, "hl": text on highlight, "frame": min frame contrast, "worst": ...}}"""
    res = {}
    off = set(p.get("off") or [])
    for t, v in th.items():
        cols = [c for i, c in enumerate(p["dark" if v["dark"] else "light"]) if i not in off]
        text = min(ratio(rgb(v["fg"]), rgb(c)) for c in cols)
        fill = p.get("fill", "auto")
        if fill in ("auto", None): fill = v["hl"] + "%02x" % round(v["spfa"] * 2.55)
        tc = p.get("text", "auto")
        t_on, m = auto_text(fill, v["bg"], v["pagefg"]) if tc in ("auto", None) else (tc, None)
        if m is None:
            f, b = rgb(fill[:7]), rgb(v["bg"]); a = int(fill[7:9], 16) / 255 if len(fill) > 7 else 1
            m = [round(f[i] * a + b[i] * (1 - a)) for i in range(3)]
        hl = ratio(rgb(t_on), m)
        frame = p.get("frame", "auto"); frame = v["mark"] if frame in ("auto", None) else frame
        fr = min([ratio(rgb(frame), rgb(c)) for c in cols] + [ratio(rgb(frame), rgb(v["bg"]))]) if p.get("style") != "none" else None
        res[t] = {"text": round(text, 2), "hl": round(hl, 2), "frame": None if fr is None else round(fr, 2)}
    return res

def load(path):
    s = open(path).read()
    m = re.search(r'shippedJSON = """\n(.*?)\n\s*"""', s, re.S)
    return json.loads(m.group(1) if m else s)

if __name__ == "__main__":
    css = page_css(sys.argv[1])
    load_theme_set(sys.argv[1])
    th = themes(css)
    pals = load(sys.argv[2])
    out = {}
    for p in pals:
        r = measure(p, th)
        lt = [x for t, x in r.items() if not th[t]["dark"]]; dk = [x for t, x in r.items() if th[t]["dark"]]
        mn = lambda xs, k: min(x[k] for x in xs if x[k] is not None) if any(x[k] is not None for x in xs) else None
        out[p.get("name") or p["id"]] = {"light": {k: mn(lt, k) for k in ("text", "hl", "frame")}, "dark": {k: mn(dk, k) for k in ("text", "hl", "frame")}, "themes": r}
    if "--json" in sys.argv:
        print(json.dumps(out))
    else:
        for n, o in out.items():
            print(f"{n:16} light text {o['light']['text']:5.2f} hl {o['light']['hl']:5.2f} frame {o['light']['frame']} | dark text {o['dark']['text']:5.2f} hl {o['dark']['hl']:5.2f} frame {o['dark']['frame']}")
            for t, x in o["themes"].items(): print(f"    {t:8} {x}")
