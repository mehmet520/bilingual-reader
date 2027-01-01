# reading_stamps.py - what stands at each place of a reading file, as a short number: the page sends it with a flag, and here it is worked out from the file as it is now.
# When they differ, another text stands there. The page's side: flagHash in bilingual-reader/assets/page/corrections.js (FNV-1a over the paragraph in every language, without
# the term notes, white space as one space)
#   stamps(page) -> {"a0-0:2": "1k2j3h"}
#   python3 reading_stamps.py <page.html>   the same as JSON
import html.parser, json, re, sys

SPACE = re.compile("[\t-\r \xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+")      # what \s is in JavaScript
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}


class _Page(html.parser.HTMLParser):
    """{article: [(language, {data-p: text})]} of the page's texts"""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.open, self.articles, self.texts, self.now, self.note = [], {}, None, [], 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        names = (a.get("class") or "").split()
        if tag in VOID:
            return
        what = None
        if tag == "article" and a.get("id") is not None:
            what = "article"; self.articles.setdefault(a["id"], []); self.article = a["id"]
        elif "v" in names and a.get("data-v") and self.open and self.open[-1][1] == "article":
            what = "v"; self.texts = {}; self.articles[self.article].append((a["data-v"], self.texts))
        elif "gl" in names:
            what = "gl"; self.note += 1
        elif self.texts is not None and a.get("data-p") is not None:
            what = "p"; self.now.append([a["data-p"], []])
        self.open.append((tag, what))

    def handle_endtag(self, tag):
        if not any(t == tag for t, _ in self.open):
            return
        while self.open:
            t, what = self.open.pop()
            if what == "gl":
                self.note -= 1
            elif what == "p":
                p, text = self.now.pop(); self.texts.setdefault(p, "".join(text))
            elif what == "v":
                self.texts = None
            if t == tag:
                break

    def handle_data(self, data):
        if not self.note:
            for _, text in self.now:
                text.append(data)


def _stamp(text):
    h, b = 0x811c9dc5, text.encode("utf-16-le", "surrogatepass")
    for i in range(0, len(b), 2):
        h = (h ^ (b[i] | b[i + 1] << 8)) * 16777619 & 0xffffffff
    out = ""
    while True:
        h, r = divmod(h, 36); out = "0123456789abcdefghijklmnopqrstuvwxyz"[r] + out
        if not h:
            return out


def stamps(page):
    p = _Page()
    with open(page, encoding="utf-8") as f:
        p.feed(re.sub(r"<(script|style)\b.*?</\1>", "", f.read(), flags=re.S))       # no texts; the recorded audio is most of the file
    p.close()
    line = lambda s: SPACE.sub(" ", s).strip(" ")
    return {"%s:%s" % (a, k): _stamp("\n".join(l + ":" + line(t[k]) if k in t else "" for l, t in versions))
            for a, versions in p.articles.items() for k in dict.fromkeys(k for _, t in versions for k in t)}


if __name__ == "__main__":
    print(json.dumps(stamps(sys.argv[1])))
