"""palettes.py - the colour palettes of the theme module (tema-modulu, assets/palettes.js) for a Python page builder.
  head()                        the module for a page's <head>, after theme_head.head(); the page core comes with it (page_core.dedupe)
  defaults(cfg, factory, fields)  a palette with every key filled: the page's own colours with cfg over them
  css(cfg, factory, fields)     the same as CSS variables, for the page before its script runs
  embed(...)                    css() and the JSON blocks ThemeEditor.palettes reads (#colorFactory, #colorDefaults, #palettes)
factory: {"light": [colours], "dark": [colours]}, what "Original" shows. cfg: the colours this file is made with, any part of a palette.
fields: the definition of the other values (README.md "Colour palettes"), the one the page's script gets too, so both read a value alike.
Usage: sys.path.insert(0, "<skills>/tema-modulu/scripts"); import palettes"""
import json, pathlib, re, sys

ASSETS = pathlib.Path(__file__).resolve().parents[1] / "assets"
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
sys.path.insert(0, str(ASSETS.parents[1] / "sayfa-cekirdegi" / "scripts"))
import page_core  # noqa: E402
import theme_head  # noqa: E402

HEX = re.compile(r"#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?")


def text_rows():
    """The interface strings [[en, tr, de]]"""
    return json.loads((ASSETS / "palettes-text.json").read_text(encoding="utf-8"))


def head(layer=None):
    """<style> and <script> for a page's <head>, after theme_head.head(). layer: the cascade layer of the CSS (theme_head.head)"""
    # without comment lines and the formatter's spaces: a third of the file (no text of it runs over several lines)
    js = "\n".join(l for l in map(str.strip, (ASSETS / "palettes.js").read_text(encoding="utf-8").split("\n")) if l and not l.startswith("//"))
    js += "\nif(!ThemeEditor.palettes.TEXT.length)ThemeEditor.palettes.TEXT.push.apply(ThemeEditor.palettes.TEXT," + json.dumps(text_rows(), ensure_ascii=False, separators=(",", ":")) + ");"
    js = re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)
    css = re.sub(r"\s+", " ", re.sub(r"/\*.*?\*/", "", (ASSETS / "palettes.css").read_text(encoding="utf-8"), flags=re.S)).strip()
    return page_core.head() + "<style>" + ("@layer %s{%s}" % (layer, css) if layer else css) + "</style><script>" + js + "</script>"


def _fields(fields):
    return (fields.get("fields") or []) if isinstance(fields, dict) else (fields or [])


def _color(c):
    return isinstance(c, str) and HEX.fullmatch(c) is not None


def _value(f, v):
    """A field's value as it is kept today; None: not one of this field's (palettes.js fieldValue)"""
    if v is None:
        return None
    word = "true" if v is True else "false" if v is False else str(v)
    v = (f.get("same") or {}).get(word, v)
    if f["type"] == "select":
        for o in f["options"]:
            if isinstance(o[0], bool) == isinstance(v, bool) and o[0] == v:
                return o[0]
        return None
    if v == "auto":
        return v
    if not _color(v):
        return None
    return v if f.get("alpha") and len(v) == 9 else v[:7] + ("ff" if f.get("alpha") else "")


def _given(cfg, k):
    a = cfg.get(k)
    return a if isinstance(a, list) else []


def defaults(cfg, factory, fields=None, min_on=2):
    """A palette with every key filled: {"light", "dark", "off", and every field}"""
    cfg = cfg if isinstance(cfg, dict) else {}
    light = list(factory["light"])
    d = {"light": light, "dark": list(factory.get("dark") or light), "off": []}
    n = len(light)
    for k in ("light", "dark"):
        for i, c in enumerate(_given(cfg, k)[:n]):
            if _color(c):
                d[k][i] = c[:7]
    off = sorted({i for i in _given(cfg, "off") if isinstance(i, int) and not isinstance(i, bool) and 0 <= i < n})
    if n - len(off) >= min_on:
        d["off"] = off
    for f in _fields(fields):
        v = _value(f, cfg.get(f["key"]))
        d[f["key"]] = f.get("default", "auto") if v is None else v
    return d


def css(cfg, factory=None, fields=None, attr="data-theme-name", layer=None, var="--c%d", style_id="reader-colors"):
    """-> <style> with the colours as variables, or "" when there is nothing to write. With factory: a whole palette; without it only what
    cfg gives (the page's own style sheet has the rest). Dark colours: the set's dark themes under attr, and a dark device without one"""
    cfg = cfg if isinstance(cfg, dict) else {}
    if factory:
        cfg = defaults(cfg, factory, fields)
    row = lambda k: ";".join((var % i) + ":" + c[:7] for i, c in enumerate(_given(cfg, k)) if _color(c))
    dark = ",".join('[%s="%s"]' % (attr, k) for k, b in theme_head.themes() if "color-scheme:dark" in b.replace(" ", ""))
    out = [":root{" + row("light") + "}"] if row("light") else []
    if row("dark"):
        out.append("@media (prefers-color-scheme:dark){:root:not([%s]){%s}}:root:is(%s){%s}" % (attr, row("dark"), dark, row("dark")))
    v = []
    for f in _fields(fields):
        x = _value(f, cfg.get(f["key"]))
        if x is None or x == "auto":
            continue
        for name, t in (f.get("css") or {}).items():
            if f["type"] != "ink" and "{over" in str(t):
                continue            # needs the page's colour in the theme shown: the script writes it
            weak = re.fullmatch(r"\{v:([0-9.]+)\}", str(t))
            v.append(name + ":" + (x if f["type"] == "ink" else "color-mix(in srgb,%s %g%%,transparent)" % (x, float(weak[1]) * 100) if weak else t.replace("{v}", str(x))))
    if v:
        out.append(":root{" + ";".join(v) + "}")
    body = "".join(out)
    return '<style id="%s">%s</style>' % (style_id, "@layer %s{%s}" % (layer, body) if layer else body) if body else ""


def shipped(palettes, factory, fields=None, limit=50):
    """The palettes a file brings along, each with every key: [{"id", "name", …}]; without a name or with a reserved id it is left out"""
    out = []
    for p in palettes if isinstance(palettes, list) else []:
        if not isinstance(p, dict) or not isinstance(p.get("name"), str) or not p["name"].strip():
            continue
        pid = p.get("id") if isinstance(p.get("id"), str) and re.fullmatch(r"[\w.-]{1,64}", p["id"]) else "app%d" % len(out)
        if pid in ("file", "original"):
            continue
        out.append({"id": pid, "name": p["name"].strip()[:60], **defaults(p, factory, fields)})
    return out[:limit]


def embed(cfg, palettes, factory, fields=None, own_css=False, **kw):
    """For a page's <head>: css() and the JSON blocks. own_css: the page's style sheet already has the factory's colours; kw: css()"""
    block = lambda i, v: '<script id="%s" type="application/json">%s</script>' % (i, json.dumps(v, ensure_ascii=False).replace("</", "<\\/"))
    s = css(cfg, None if own_css else factory, fields, **kw)
    s += block("colorDefaults", defaults(cfg, factory, fields)) + block("colorFactory", defaults({}, factory, fields))
    ps = shipped(palettes, factory, fields)
    return s + (block("palettes", ps) if ps else "")
