#!/usr/bin/env python3
"""language_colors.py - the reading page's language colours (--g-en … --g-ar of the theme module, tema-modulu assets/language-colors.css): contrast on every theme's
background and every palette's sentence colours (light and dark), and how far apart they stay for normal vision and three
colour-blind simulations (Machado et al. 2009, severity 1.0; distance CIE76 in Lab). Optionally an HTML comparison page.
Usage: language_colors.py <reader_page.py> <PageColors.swift> [--html out.html] [--json]"""
import html, itertools, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import palette_contrast as PC

LANGS = ["en", "de", "tr", "es", "nl", "ar"]
SAMPLE = {"en": "An example sentence", "de": "Ein Beispielsatz", "tr": "Bir örnek cümle", "es": "Una frase de ejemplo",
          "nl": "Een voorbeeldzin", "ar": "جملة مثال"}
M = {"normal": [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
     "protan": [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
     "deutan": [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
     "tritan": [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]]}


def lin(v):
    v /= 255
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def lab(lr):
    X = 0.4124 * lr[0] + 0.3576 * lr[1] + 0.1805 * lr[2]; Y = 0.2126 * lr[0] + 0.7152 * lr[1] + 0.0722 * lr[2]
    Z = 0.0193 * lr[0] + 0.1192 * lr[1] + 0.9505 * lr[2]
    f = lambda t: t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116
    x, y, z = f(X / 0.95047), f(Y), f(Z / 1.08883)
    return (116 * y - 16, 500 * (x - y), 200 * (y - z))


def sim(c, k):
    l = [lin(v) for v in PC.rgb(c)]
    return lab([max(0, min(1, sum(M[k][i][j] * l[j] for j in range(3)))) for i in range(3)])


def dist(a, b, k):
    A, B = sim(a, k), sim(b, k)
    return sum((A[i] - B[i]) ** 2 for i in range(3)) ** .5


LANG_CSS = None   # the theme module's language-colors.css (tema-modulu skill), beside reader_page.py's folder (main)


def colours(css):
    """{"light": {lang: hex}, "dark": {…}}: the theme module's language colours (light-dark(light, dark)); the page inlines them"""
    out = {"light": {}, "dark": {}}
    for k, a, b in re.findall(r"--g-([a-z]{2,3}):light-dark\((#[0-9a-fA-F]{6}),(#[0-9a-fA-F]{6})\)", open(LANG_CSS, encoding="utf-8").read()):
        out["light"][k], out["dark"][k] = a.lower(), b.lower()
    return out


def backgrounds(css, pals):
    th = PC.themes(css)
    out = {"light": {}, "dark": {}}
    for t, v in th.items():
        out["dark" if v["dark"] else "light"][t + " background"] = v["bg"]
    rv = lambda rx: dict(re.findall(r"--([\w-]+):([^;}]+)", ";".join(re.findall(rx, css, re.M))))
    lt, dk = rv(r"^:root\{([^}]*)\}"), rv(PC.DARK_RX)
    orig = {"name": "Original", "light": [lt["c%d" % i] for i in range(12)], "dark": [dk["c%d" % i] for i in range(12)]}
    for p in [orig] + list(pals):
        for m in ("light", "dark"):
            for i, c in enumerate(p[m]):
                out[m]["%s %d" % (p.get("name") or p["id"], i + 1)] = c.strip()[:7]
    return out


def measure(css, pals):
    cols, bgs = colours(css), backgrounds(css, pals)
    res = {}
    for m in ("light", "dark"):
        c = cols[m]
        res[m] = {"contrast": {l: round(min(PC.ratio(PC.rgb(c[l]), PC.rgb(b)) for b in bgs[m].values()), 2) for l in LANGS if l in c},
                  "distance": {k: min((round(dist(c[a], c[b], k), 1), a + "/" + b) for a, b in itertools.combinations([l for l in LANGS if l in c], 2))
                               for k in M}}
    return cols, bgs, res


def page(cols, bgs, res):
    rows = []
    for m in ("light", "dark"):
        rows.append("<h2>%s</h2><table><tr><th></th>%s</tr>" % ("Light themes" if m == "light" else "Dark themes",
                    "".join("<th>%s<br><code>%s</code><br>min %.2f:1</th>" % (l, cols[m][l], res[m]["contrast"][l]) for l in LANGS)))
        for name, bg in bgs[m].items():
            rows.append('<tr><td>%s <code>%s</code></td>%s</tr>' % (html.escape(name), bg, "".join(
                '<td style="background:%s;color:%s" lang="%s">%s<br><small>%.1f:1</small></td>'
                % (bg, cols[m][l], l, SAMPLE[l], PC.ratio(PC.rgb(cols[m][l]), PC.rgb(bg))) for l in LANGS)))
        rows.append("</table>")
    return ("<!doctype html><meta charset=utf-8><title>Language colours</title><style>body{font:14px -apple-system,sans-serif;margin:24px}"
            "table{border-collapse:collapse}td,th{padding:6px 10px;border:1px solid #8884;font-size:13px}th{background:#eee}</style>"
            "<h1>Reading page language colours</h1><p>Each language's colour reaches 7:1 on every theme background and on every palette's "
            "sentence colours (the lowest value is under the language's name).</p>" + "".join(rows))


if __name__ == "__main__":
    css = open(sys.argv[1]).read(); css = css[css.index('CSS = """'):]
    PC.load_theme_set(sys.argv[1])
    LANG_CSS = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(sys.argv[1])))), "tema-modulu", "assets", "language-colors.css")
    cols, bgs, res = measure(css, PC.load(sys.argv[2]))
    if "--html" in sys.argv:
        open(sys.argv[sys.argv.index("--html") + 1], "w").write(page(cols, bgs, res))
    print(json.dumps(res, ensure_ascii=False) if "--json" in sys.argv else json.dumps(res, ensure_ascii=False, indent=1))
