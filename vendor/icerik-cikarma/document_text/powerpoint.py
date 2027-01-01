"""powerpoint.py - the slides of a presentation in the order of the show: title, text with its bullets, tables, SmartArt, and the speaker notes after each slide."""
from .errors import Damaged
from .markup import BREAK, Line, external
from .office import A, R, Parts, local
from .record import Page

M = "{http://schemas.openxmlformats.org/officeDocument/2006/math}"
QUIET = ("sldNum", "dt", "ftr", "hdr")                     # page number, date, header and footer
TITLE = ("title", "ctrTitle")


def child(e, *names):
    """e/names[0]/names[1]…, without the namespaces, or None"""
    for name in names:
        e = next((c for c in e if local(c) == name), None) if e is not None else None
    return e


def place(shape):
    """-> (type, idx) of a placeholder, or None"""
    ph = child(shape, "nvSpPr", "nvPr", "ph")
    return (ph.get("type") or "obj", ph.get("idx") or "0") if ph is not None else None


def bullet(properties):
    """"number", "sign", "" (none) or None (not said here)"""
    for c in properties if properties is not None else ():
        name = local(c)
        if name in ("buNone", "buAutoNum", "buChar", "buBlip"):
            return {"buNone": "", "buAutoNum": "number"}.get(name, "sign")
    return None


class Deck:
    def __init__(self, parts):
        self.parts, self.known = parts, {}

    def load(self, name):
        """(root, relationships) of a part; masters and layouts are asked for again and again"""
        if name not in self.known:
            self.known[name] = (self.parts.xml(name) if name else None, self.parts.related(name) if name else {})
        return self.known[name]

    def above(self, name, folder):
        """The part a slide or layout stands on: its layout, its master"""
        return next((t for t in self.load(name)[1].values() if t.startswith(folder)), None)

    def has_bullet(self, paragraph, shape, slide):
        """What PowerPoint shows: the paragraph's own setting, else the shape's, the layout's, the master's"""
        pr = child(paragraph, "pPr")
        level = "lvl%dpPr" % (int(pr.get("lvl") or 0) + 1 if pr is not None else 1)
        said = bullet(pr)
        if said is None:
            said = bullet(child(shape, "txBody", "lstStyle", level))
        mine = place(shape)
        layout = self.above(slide, "ppt/slideLayouts/")
        master = self.above(layout, "ppt/slideMasters/") if layout else None
        for part in (layout, master):
            root = self.load(part)[0] if part and mine else None
            if said is not None or root is None:
                continue
            kind = {"ctrTitle": "title", "subTitle": "body", "obj": "body"}.get(mine[0], mine[0])
            shapes = [(s, place(s)) for s in root.iter() if local(s) == "sp" and place(s)]
            twin = next((s for s, p in shapes if part == layout and p[1] == mine[1]), None)
            if twin is None:
                twin = next((s for s, p in shapes if p[0] == mine[0]), None)
            if twin is None:
                twin = next((s for s, p in shapes if {"ctrTitle": "title", "subTitle": "body", "obj": "body"}.get(p[0], p[0]) == kind), None)
            if twin is not None:
                said = bullet(child(twin, "txBody", "lstStyle", level))
        if said is None and master and self.load(master)[0] is not None:
            styles = child(self.load(master)[0], "txStyles", "otherStyle" if not mine else "titleStyle" if mine[0] in TITLE else "bodyStyle")
            said = bullet(child(styles, level))
        return said or ""

    def line(self, paragraph, related, bold=False):
        out = Line()
        for e in paragraph:
            name = local(e)
            if name == "AlternateContent":                 # a formula; the second copy is a picture
                e, name = child(e, "Choice"), "m"
            if name == "br":
                out.add(BREAK)
            elif name in ("r", "fld") and not (name == "fld" and (e.get("type") or "") == "slidenum"):
                pr = child(e, "rPr")
                link = child(pr, "hlinkClick") if pr is not None else None
                out.add("".join(t.text or "" for t in e if local(t) == "t").replace("\v", BREAK), bold or pr is not None and pr.get("b") in ("1", "true"),
                        external(related.get(link.get(R + "id"))) if link is not None else None)
            elif name == "m" and e is not None:
                out.add("".join(t.text or "" for t in e.iter(M + "t")))
        return out

    def shapes(self, tree):
        """The shapes that hold text, from the back to the front: the order in which a screen reader reads them. Without the copies for old programs"""
        for e in tree:
            name = local(e)
            if name == "AlternateContent":
                e = child(e, "Choice")
                yield from self.shapes(e if e is not None else ())
            elif name == "grpSp":
                yield from self.shapes(e)
            elif name in ("sp", "graphicFrame", "pic"):
                yield e

    def slide(self, name, number):
        """-> (title blocks, other blocks, does it show a picture?)"""
        root, related = self.load(name)
        titles, out, picture = [], [], False
        tree = child(root, "cSld", "spTree") if root is not None else None
        for shape in self.shapes(tree) if tree is not None else ():
            kind = local(shape)
            if kind == "pic" or any(local(e) in ("blipFill", "chart", "oleObj") for e in shape.iter()):
                picture = True
            table = next((e for e in shape.iter() if e.tag == A + "tbl"), None) if kind == "graphicFrame" else None
            if table is not None:
                rows = [[" ".join(self.line(p, related).plain().replace("\n", " ") for p in c.iter(A + "p")).strip() for c in row if c.tag == A + "tc"]
                        for row in table if row.tag == A + "tr"]
                rows = [r for r in rows if any(r)]
                if rows:
                    out.append({"type": "table", "rows": rows, "text": "\n".join("\t".join(r) for r in rows), "page": number})
            elif kind == "graphicFrame":                   # SmartArt: its words lie in a file of their own
                ids = next((e for e in shape.iter() if local(e) == "relIds"), None)
                data = self.load(related.get(ids.get(R + "dm")))[0] if ids is not None else None
                for point in (e for e in data.iter() if local(e) == "pt" and (e.get("type") or "node") in ("node", "asst")) if data is not None else ():
                    for p in point.iter(A + "p"):
                        line = self.line(p, {})
                        if line:
                            out.append(line.block("list_item", number))
            elif kind == "sp" and (place(shape) or ("",))[0] not in QUIET:
                title = (place(shape) or ("",))[0] in TITLE
                lines = [(p, self.line(p, related)) for p in shape.iter(A + "p")]
                lines = [(p, line) for p, line in lines if line]
                if title and lines:
                    whole = Line()
                    for _p, line in lines:
                        whole.runs += line.runs + [(BREAK, False, None)]
                    titles.append(whole.block("heading", number, level=2))
                    continue
                count = {}
                for p, line in lines:
                    what = self.has_bullet(p, shape, name) if len(lines) > 1 else ""
                    level = int((child(p, "pPr").get("lvl") if child(p, "pPr") is not None else None) or 0)
                    count = {k: v for k, v in count.items() if k < level or k == level and what == "number"}
                    if what == "number":
                        start = next((int(c.get("startAt") or 1) for c in child(p, "pPr") if local(c) == "buAutoNum"), 1) if child(p, "pPr") is not None else 1
                        count[level] = count.get(level, start - 1) + 1
                        out.append(line.block("list_item", number, number=count[level]))
                    else:
                        out.append(line.block("list_item" if what else "paragraph", number))
        return titles, out, picture

    def notes(self, name, number):
        """The speaker notes of a slide"""
        part = self.above(name, "ppt/notesSlides/")
        root, related = self.load(part) if part else (None, {})
        shapes = [s for s in root.iter() if local(s) == "sp" and (place(s) or ("",))[0] == "body"] if root is not None else []
        lines = [self.line(p, related) for s in shapes for p in s.iter(A + "p")]
        return [line.block("notes", number) for line in lines if line]


def read(path):
    """-> ([Page] one per slide, title, blocks). A slide that shows only pictures is a page that could not be read: its words, if it has any, are in the pictures"""
    with Parts(path) as parts:
        show = parts.xml("ppt/presentation.xml")
        if show is None:
            raise Damaged("the file has no presentation in it")
        deck, related = Deck(parts), parts.related("ppt/presentation.xml")
        pages, blocks, before = [], [], None
        for n, slide in enumerate((e for e in show.iter() if local(e) == "sldId"), 1):
            name = related.get(slide.get(R + "id"))
            titles, rest, picture = deck.slide(name, n)
            notes = deck.notes(name, n) if name else []
            own = titles + rest + notes
            page = Page(n, source="file", lines=[s for b in own for s in b["text"].split("\n")])
            if not own:
                page.status, page.reason, page.source = ("unread", "only_pictures", None) if picture else ("blank", None, None)
            pages.append(page)
            title = " ".join(b["text"] for b in titles)
            if title:                                      # slides that build up one picture have the same title: it is said once
                blocks += [] if title == before else [dict(titles[0], text=title)]
                before = title
            blocks += rest + notes
        return pages, parts.title(), blocks
