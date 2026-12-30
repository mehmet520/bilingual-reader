"""katex.py - KaTeX (MIT, assets/katex/, version in assets/katex/VERSION) inlined for an HTML answer file: its CSS with the fonts as
data: addresses, the script and its auto-render, so the formulas of an answer file show without a network (Codex 50, ÖNERİ decision
#50 A). katex_head() is what replaces {{KATEX}} in templates/ai-answers.html when the file is first made (by the page or by Python)."""
import base64
import pathlib
import re

KATEX = pathlib.Path(__file__).resolve().parents[2] / "assets" / "katex"
CDN = ('<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">\n'
       '<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"></script>\n'
       '<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js" onload="renderMathInElement(document.body,'
       '{delimiters:[{left:\'$$\',right:\'$$\',display:true},{left:\'$\',right:\'$\',display:false}],throwOnError:false})"></script>')
RENDER = ("document.addEventListener('DOMContentLoaded',function(){if(window.renderMathInElement)renderMathInElement(document.body,"
          "{delimiters:[{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false}],throwOnError:false})});")


def _css():
    css = (KATEX / "katex.min.css").read_text(encoding="utf-8")

    def font(m):
        name = m.group(1)
        data = base64.b64encode((KATEX / "fonts" / (name + ".woff2")).read_bytes()).decode("ascii")
        return 'src:url(data:font/woff2;base64,%s) format("woff2")' % data
    return re.sub(r'src:url\(fonts/(KaTeX_[\w-]+)\.woff2\) format\("woff2"\)(?:,url\([^)]*\) format\("[^"]*"\))*', font, css)


def katex_head():
    """<style> and two <script>s: KaTeX for an answer file, no network"""
    js = (KATEX / "katex.min.js").read_text(encoding="utf-8") + "\n" + (KATEX / "auto-render.min.js").read_text(encoding="utf-8")
    js = re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)
    return "<style>" + _css() + "</style>\n<script>" + js + "</script>\n<script>" + RENDER + "</script>"


def fill(template, embed=True):
    """The answer file template with {{KATEX}} filled (embedded, or the CDN links when embed is False)"""
    return template.replace("{{KATEX}}", katex_head() if embed else CDN, 1)
