"""theme_head.py - the theme module (tema-modulu) for a Python page builder: head() gives the <style> and <script> blocks of a page's
<head>: the editor's CSS, the 16 themes (<style id="te-themes">, read by the editor and the settings module), the language colours and
ThemeEditor; code comment lines left out. No network.
Usage: sys.path.insert(0, "<skills>/tema-modulu/scripts"); import theme_head; theme_head.head()"""
import json, os, pathlib, re, shlex, sys

ASSETS = pathlib.Path(__file__).resolve().parents[1] / "assets"
sys.path.insert(0, str(ASSETS.parents[1] / "sayfa-cekirdegi" / "scripts"))
import page_core  # noqa: E402
FILES = ("themes.css", "theme-editor.js", "theme-editor.css", "language-colors.css")


def version():
    """The module's version (VERSION)"""
    return (ASSETS.parent / "VERSION").read_text(encoding="utf-8").strip()


def files():
    """{file name: its text}; SystemExit with the folder named when one is missing"""
    try:
        return {n: page_core.joined(ASSETS / n) for n in FILES}
    except OSError as e:
        raise SystemExit("The theme module is missing: %s (%s). It comes from the tema-modulu skill." % (ASSETS, e.strerror))


def themes(css=None):
    """[(theme id, its declarations)] in the set's order, without comments"""
    css = css if css is not None else files()["themes.css"]
    return [(k, re.sub(r"/\*.*?\*/", "", b, flags=re.S).strip()) for k, b in re.findall(r'\[data-theme-name="([\w-]+)"\]\s*\{([^}]*)\}', css)]


def save_command():
    """What the editor's Save Permanently puts before "--theme …", or None on a computer without the script (everyone but the owner of the
    themes). THEME_SAVE_SCRIPT: another path of apply_theme.py (tests)"""
    p = os.environ.get("THEME_SAVE_SCRIPT") or "~/.agent-skills/tema-modulu/scripts/apply_theme.py"
    if not os.path.isfile(os.path.expanduser(p)):
        return None
    return "python3 " + ("~/" + shlex.quote(p[2:]) if p.startswith("~/") else shlex.quote(p))


def head(attr="data-theme-name", fallback=None, layer=None, plain_langs=False, permanent=False):
    """The theme module inlined.
    attr: the attribute of <html> that names the theme (a page of its own name: "data-theme").
    fallback: (light id, dark id) for a page where nothing has set the attribute yet: the light one, on a dark device the dark one.
    layer: the cascade layer for the editor's CSS, for a page whose own control rules stand in layers.
    plain_langs: the language colours (--g-en … --g-ar) as plain #rrggbb per appearance instead of light-dark(), for a page that reads
    them from the computed style (the theme editor's profile "reader").
    permanent: True offers Save Permanently in the theme editor when the page is made on a computer that has the script (save_command)"""
    f = files()
    blocks = themes(f["themes.css"])
    body = dict(blocks)
    if attr == "data-theme-name" and not fallback:
        css = f["themes.css"]
    else:
        css = "".join(':root[%s="%s"]{%s}' % (attr, k, b) for k, b in blocks)
        if fallback:
            css += ":root:not([%s]){%s}@media (prefers-color-scheme:dark){:root:not([%s]){%s}}" % (attr, body[fallback[0]], attr, body[fallback[1]])
    langs = f["language-colors.css"]
    if plain_langs:
        pairs = re.findall(r"--(g-[a-z]{2,3}):light-dark\((#[0-9a-fA-F]{6}),(#[0-9a-fA-F]{6})\)", langs)
        if not pairs:
            raise SystemExit("The theme module's language-colors.css has no language colours: %s" % (ASSETS / "language-colors.css"))
        light, dark = (";".join("--%s:%s" % (k, v[i]) for k, *v in pairs) for i in (0, 1))
        darks = ",".join('[%s="%s"]' % (attr, k) for k, b in blocks if "color-scheme:dark" in b.replace(" ", ""))
        langs = ":root{%s}@media (prefers-color-scheme:dark){:root:not([%s]){%s}}:root:is(%s){%s}" % (light, attr, dark, darks, dark)
    editor = page_core.tight_css(f["theme-editor.css"])
    js = page_core.tight_js(f["theme-editor.js"])
    js = re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)
    command = save_command() if permanent else None
    if command:
        js += "\nThemeEditor.permanent=" + json.dumps({"command": command}).replace("<", "\\u003c") + ";"
    return ("<style>" + ("@layer %s{%s}" % (layer, editor) if layer else editor) + '</style><style id="te-themes">' + css
            + '</style><style id="te-langs">' + langs + "</style><script>" + js + "</script>")
