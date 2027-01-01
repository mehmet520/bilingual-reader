#!/usr/bin/env python3
"""Small documents for tests, written here and nowhere else: a German book (EPUB), an English presentation (PowerPoint), a Spanish OpenDocument text and a Turkish RTF text.
Usage: python3 make_documents.py <folder>     writes
  book.epub      12 files: cover, contents, imprint, two parts without text of their own, three chapters whose titles are plain paragraphs, notes, literature, index
  slides.pptx    title slide, bullets, numbers and a table, SmartArt, a slide that shows only a picture, speaker notes
  text.odt, text.rtf     headings, lists, bold words, a link, a table, a footnote
  and the cases that go wrong: book-drm.epub, book-fonts.epub (only its fonts are scrambled), book-part-missing.epub, book-pictures.epub, slides-pictures.pptx, slides-empty.pptx,
  text-locked.odt"""
import os
import sys
import zipfile

XHTML = '<?xml version="1.0" encoding="utf-8"?>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>x</title></head><body>%s</body></html>'
CHAPTERS = {
    "cover": '<div><img src="cover.png" alt="Der kleine Garten"/></div>',
    "toc": '<p>Inhalt</p>' + "".join('<p><a href="%s.xhtml">%s</a></p>' % x for x in (("c1", "1 Der Morgen"), ("c2", "2 Der Regen"), ("c3", "3 Der Abend"), ("notes", "Anmerkungen"),
                                                                                      ("lit", "Literatur"), ("index", "Register"))),
    "imprint": "<p>Erste Auflage. Alle Rechte beim Testverlag. Gedruckt auf Testpapier.</p>",
    "p1": '<p class="part">Erster Teil</p>',
    "c1": '<p class="num">1</p><p class="title">Der Morgen</p><p><span class="drop">A</span>m Morgen liegt der Gar\u00adten still. Die alte Bank ist <span class="fett">noch nass</span>, '
          'und niemand sitzt darauf.<a epub:type="noteref" href="notes.xhtml#n1">1</a> Die Nachbarin hat <a href="https://example.org/bank">ein Bild der Bank</a> gemalt.</p>'
          '<h3>Die Bäume</h3><p>Im Garten stehen drei Bäume:</p><ul><li>ein Apfelbaum</li><li><p>ein Birnbaum</p></li><li>eine Linde</li></ul>'
          '<p>Ein Kind singt:<br/>Regen, Regen, geh nach Haus,<br/>morgen gehen wir wieder aus.</p><span epub:type="pagebreak" id="p7" title="7">7</span>',
    "c2": '<p class="num">2</p><p class="title">Der Regen</p><p>Gegen Mittag kommt der Regen. Er fällt auf die Dächer und auf die Wege.<sup><a href="notes.xhtml#n2">2</a></sup></p>'
          '<table><tr><th>Tag</th><th>Regen</th></tr><tr><td>Montag</td><td>12 mm</td></tr><tr><td>Dienstag</td><td>3 mm</td></tr></table>',
    "p2": '<p class="part">Zweiter Teil</p>',
    "c3": '<p class="num">3</p><p class="title">Der Abend</p><p>Am Abend ist die Bank wieder trocken. Die Kinder setzen sich und erzählen von 1987 und von früher.</p>',
    "notes": '<p>Anmerkungen</p><p id="n1"><a href="c1.xhtml#r1">1</a> Die Bank stammt aus dem Jahr 1950.</p><p id="n2"><a href="c2.xhtml#r2">2</a>. Gemessen wurde auf dem Dach.</p>',
    "lit": "<p>Literatur</p><p>Muster, A.: Gärten. Teststadt 2001.</p><p>Muster, B.: Bänke. Teststadt 2002.</p><p>Muster, C.: Regen. Teststadt 2003.</p>",
    "index": "<p>Register</p>" + "".join('<p>%s <a href="c1.xhtml#p7">7</a>, <a href="c1.xhtml#p7">7</a></p>' % w for w in ("Apfelbaum", "Bank", "Birnbaum", "Linde", "Regen")),
}
CONTENTS = [("p1", "Erster Teil", [("c1", "1 Der Morgen"), ("c2", "2 Der Regen")]), ("p2", "Zweiter Teil", [("c3", "3 Der Abend")]), ("notes", "Anmerkungen", []), ("lit", "Literatur", []),
            ("index", "Register", [])]


def book(path, encrypted=None, without=(), chapters=CHAPTERS, contents=CONTENTS):
    """encrypted: (algorithm, file)"""
    def entries(rows):
        return "<ol>%s</ol>" % "".join('<li><a href="%s.xhtml">%s</a>%s</li>' % (r[0], r[1], entries(r[2]) if len(r) > 2 and r[2] else "") for r in rows)
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("mimetype", "application/epub+zip")
        z.writestr("META-INF/container.xml", '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>')
        z.writestr("OEBPS/book.opf", '<package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/" version="3.0"><metadata><dc:title>Der kleine Garten</dc:title>'
                   '<dc:language>de</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/>'
                   '<item id="css" href="book.css" media-type="text/css"/>%s</manifest><spine>%s</spine></package>'
                   % ("".join('<item id="%s" href="%s.xhtml" media-type="application/xhtml+xml"/>' % (c, c) for c in chapters), "".join('<itemref idref="%s"/>' % c for c in chapters)))
        z.writestr("OEBPS/nav.xhtml", XHTML % ('<nav epub:type="toc">%s</nav><nav epub:type="landmarks"><ol><li><a epub:type="cover" href="cover.xhtml">Umschlag</a></li>'
                                               '<li><a epub:type="copyright-page" href="imprint.xhtml">Impressum</a></li></ol></nav>' % entries(contents)))
        z.writestr("OEBPS/book.css", ".fett { font-weight: bold } p.title { font-size: 2em }")
        for c, body in chapters.items():
            if c not in without:
                z.writestr("OEBPS/%s.xhtml" % c, XHTML % body)
        if encrypted:
            z.writestr("META-INF/encryption.xml", '<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData>'
                       '<enc:EncryptionMethod Algorithm="%s"/><enc:CipherData><enc:CipherReference URI="%s"/></enc:CipherData></enc:EncryptedData></encryption>' % encrypted)


NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' \
     'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" ' \
     'xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram"'
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/"


def shape(kind, *paragraphs, idx="1"):
    """A placeholder; a paragraph is its text or (text, properties)"""
    ph = '<p:nvPr><p:ph type="%s"/></p:nvPr>' % kind if kind and kind != "body" else '<p:nvPr><p:ph idx="%s"/></p:nvPr>' % idx if kind else "<p:nvPr/>"
    ps = "".join("<a:p>%s%s</a:p>" % (p[1], p[0] if p[0].startswith("<") else "<a:r><a:t>%s</a:t></a:r>" % p[0]) for p in ((p, "") if isinstance(p, str) else p for p in paragraphs))
    return '<p:sp><p:nvSpPr><p:cNvPr id="2" name="x"/><p:cNvSpPr/>%s</p:nvSpPr><p:txBody><a:bodyPr/><a:lstStyle/>%s</p:txBody></p:sp>' % (ph, ps)


PICTURE = '<p:pic><p:nvPicPr><p:cNvPr id="9" name="Picture"/></p:nvPicPr><p:blipFill><a:blip r:embed="rId9"/></p:blipFill></p:pic>'
NUMBER = '<a:pPr><a:buAutoNum type="arabicPeriod"/></a:pPr>'
SLIDES = [
    (shape("ctrTitle", "A small garden") + shape("subTitle", "Notes from the test garden"), ["Welcome everybody. This talk is about a garden that exists only in this test.", "It takes ten minutes."]),
    (shape("title", "What grows here") + shape("body", "Three apple trees", '<a:r><a:t>Roses with </a:t></a:r><a:r><a:rPr b="1"/><a:t>red</a:t></a:r><a:r><a:t> flowers</a:t></a:r>',
                                               '<a:r><a:rPr><a:hlinkClick r:id="rId8"/></a:rPr><a:t>A list of herbs</a:t></a:r>')
     + shape("sldNum", '<a:fld type="slidenum"><a:t>2</a:t></a:fld>')
     + '<mc:AlternateContent><mc:Choice Requires="x">%s</mc:Choice><mc:Fallback>%s</mc:Fallback></mc:AlternateContent>' % ((shape("", "A note in a box"),) * 2), ["The roses are the oldest plants in the garden."]),
    (shape("title", "How to water") + shape("body", ("Fill the can", NUMBER), ("Water the roots", NUMBER), ("Wait an hour", NUMBER))
     + '<p:graphicFrame><p:nvGraphicFramePr/><a:graphic><a:graphicData><a:tbl>%s</a:tbl></a:graphicData></a:graphic></p:graphicFrame>'
     % "".join("<a:tr>%s</a:tr>" % "".join("<a:tc><a:txBody><a:p><a:r><a:t>%s</a:t></a:r></a:p></a:txBody></a:tc>" % c for c in row) for row in (("Plant", "Water"), ("Rose", "2 l"), ("Herbs", "1 l"))), []),
    (PICTURE, []),
    (shape("title", "The year") + '<p:graphicFrame><p:nvGraphicFramePr/><a:graphic><a:graphicData><dgm:relIds r:dm="rId7"/></a:graphicData></a:graphic></p:graphicFrame>', []),
]
DIAGRAM = '<dgm:dataModel %s><dgm:ptLst>%s<dgm:pt type="pres"><dgm:t><a:p><a:r><a:t>never shown</a:t></a:r></a:p></dgm:t></dgm:pt></dgm:ptLst></dgm:dataModel>' % (
    NS, "".join("<dgm:pt><dgm:t><a:p><a:r><a:t>%s</a:t></a:r></a:p></dgm:t></dgm:pt>" % s for s in ("Spring: sow", "Summer: water", "Autumn: harvest")))


def presentation(path, slides=SLIDES):
    def rels(*rows):
        return '<Relationships>%s</Relationships>' % "".join('<Relationship Id="%s" Type="%s" Target="%s"%s/>' % (i, REL + t, to, ' TargetMode="External"' if "://" in to else "") for i, t, to in rows)
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("[Content_Types].xml", "<Types/>")
        z.writestr("docProps/core.xml", '<x xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>PowerPoint Presentation</dc:title></x>')
        z.writestr("ppt/presentation.xml", "<p:presentation %s><p:sldIdLst>%s</p:sldIdLst></p:presentation>" % (NS, "".join('<p:sldId r:id="rId%d"/>' % i for i in range(1, len(slides) + 1))))
        z.writestr("ppt/_rels/presentation.xml.rels", rels(*(("rId%d" % i, "slide", "slides/slide%d.xml" % i) for i in range(1, len(slides) + 1))))
        bullets = "".join('<a:lvl%dpPr><a:buChar char="•"/></a:lvl%dpPr>' % (i, i) for i in range(1, 6))
        z.writestr("ppt/slideMasters/slideMaster1.xml", "<p:sldMaster %s><p:cSld><p:spTree/></p:cSld><p:txStyles><p:titleStyle><a:lvl1pPr><a:buNone/></a:lvl1pPr></p:titleStyle><p:bodyStyle>%s</p:bodyStyle>"
                   "<p:otherStyle/></p:txStyles></p:sldMaster>" % (NS, bullets))
        z.writestr("ppt/slideLayouts/slideLayout1.xml", "<p:sldLayout %s><p:cSld><p:spTree>%s</p:spTree></p:cSld></p:sldLayout>" % (NS, shape("body", "Click to edit")))
        z.writestr("ppt/slideLayouts/_rels/slideLayout1.xml.rels", rels(("rId1", "slideMaster", "../slideMasters/slideMaster1.xml")))
        z.writestr("ppt/diagrams/data1.xml", DIAGRAM)
        for i, (body, notes) in enumerate(slides, 1):
            z.writestr("ppt/slides/slide%d.xml" % i, "<p:sld %s><p:cSld><p:spTree>%s</p:spTree></p:cSld></p:sld>" % (NS, body))
            z.writestr("ppt/slides/_rels/slide%d.xml.rels" % i, rels(("rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"), ("rId7", "diagramData", "../diagrams/data1.xml"),
                                                                     ("rId8", "hyperlink", "https://example.org/herbs"),
                                                                     *([("rId2", "notesSlide", "../notesSlides/notesSlide%d.xml" % i)] if notes else [])))
            if notes:
                z.writestr("ppt/notesSlides/notesSlide%d.xml" % i, "<p:notes %s><p:cSld><p:spTree>%s</p:spTree></p:cSld></p:notes>" % (
                    NS, shape("sldImg", "") + shape("body", *notes).replace('<p:ph idx="1"/>', '<p:ph type="body" idx="1"/>') + shape("sldNum", str(i))))


ODT = """<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
 xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"
 xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink"><office:automatic-styles>
<style:style style:name="T1" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>
<text:list-style style:name="L1"><text:list-level-style-bullet text:level="1"/></text:list-style><text:list-style style:name="L2"><text:list-level-style-number text:level="1"/></text:list-style>
</office:automatic-styles><office:body><office:text>
<text:table-of-content><text:index-body><text:p>El jardín 1</text:p><text:p>Las plantas 2</text:p></text:index-body></text:table-of-content>
<text:h text:outline-level="1">El jardín pequeño</text:h><text:p>Por la mañana el jardín está <text:span text:style-name="T1">muy tranquilo</text:span>.<text:note><text:note-citation>1</text:note-citation>
<text:note-body><text:p>Escrito solo para una prueba.</text:p></text:note-body></text:note> Hay <text:a xlink:href="https://example.org/plantas">una lista de plantas</text:a>.</text:p>
<text:h text:outline-level="2">Las plantas</text:h><text:list text:style-name="L1"><text:list-item><text:p>un manzano</text:p></text:list-item><text:list-item><text:p>dos rosales</text:p></text:list-item></text:list>
<text:h text:outline-level="2">El riego</text:h><text:list text:style-name="L2"><text:list-item><text:p>Llenar la regadera</text:p></text:list-item><text:list-item><text:p>Regar despacio</text:p></text:list-item></text:list>
<table:table><table:table-row><table:table-cell><text:p>Planta</text:p></table:table-cell><table:table-cell><text:p>Agua</text:p></table:table-cell></table:table-row>
<table:table-row><table:table-cell><text:p>Rosal</text:p></table:table-cell><table:table-cell><text:p>2 litros</text:p></table:table-cell></table:table-row></table:table>
<text:p>Por la tarde vuelve la calma.<draw:frame><draw:text-box><text:p>Un cuadro de texto al lado.</text:p></draw:text-box></draw:frame></text:p></office:text></office:body></office:document-content>"""


def opendocument(path, locked=False):
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("mimetype", "application/vnd.oasis.opendocument.text")
        z.writestr("META-INF/manifest.xml", '<m:manifest xmlns:m="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><m:file-entry m:full-path="content.xml">%s</m:file-entry></m:manifest>'
                   % ("<m:encryption-data/>" if locked else ""))
        z.writestr("content.xml", "scrambled" if locked else ODT)


def turkish(text):
    """as Word for Windows writes it: the letters of the code page as \\'xx"""
    return "".join(c if ord(c) < 128 else "\\'%02x" % c.encode("cp1254")[0] for c in text)


RTF = (r"{\rtf1\ansi\ansicpg1254\uc1\deff0{\fonttbl{\f0\fswiss\fcharset162 Calibri;}{\f2\fnil\fcharset2 Symbol;}}{\stylesheet{\ql \snext0 Normal;}{\s1\outlinelevel0 heading 1;}{\s2\outlinelevel1 heading 2;}"
       r"{\*\cs15 Ba\'fel\'fdk 2 Char;}}{\*\listtable{\list{\listlevel}}}{\header\pard gizli\par}" + "\n"
       r"\pard\plain\s1\outlinelevel0\b\f0 " + turkish("Küçük bahçe") + r"\par" + "\n"
       r"\pard\plain\f0 " + turkish("Sabahleyin bahçe ") + r"{\b " + turkish("çok sessizdir") + r"}." + r"{\super\chftn}{\footnote\pard\plain\f0{\super\chftn} " + turkish("Yalnız bir deneme için yazıldı.") +
       r"} \u350?oför " .replace("ö", r"\'f6") + turkish("kapıda bekliyor. ") + r'{\field{\*\fldinst{HYPERLINK "https://example.org/bitki"}}{\fldrslt{' + turkish("Bitkilerin listesi") + r"}}} burada.\par" + "\n"
       r"\pard\plain\s2\outlinelevel1\b\f0 " + turkish("Ağaçlar") + r"\par" + "\n"
       r"{\listtext\f2\'b7\tab}\pard\plain\ls1\f0 bir elma a" + turkish("ğacı") + r"\par{\listtext\f2\'b7\tab}iki g" + turkish("ül fidanı") + r"\par" + "\n"
       r"\pard\plain\s2\outlinelevel1\b\f0 Sulama\par" + "\n"
       r"{\listtext 1.\tab}\pard\plain\ls2\f0 Kovay" + turkish("ı doldurun") + r"\par{\listtext 2.\tab}" + turkish("Yavaşça sulayın") + r"\par" + "\n"
       r"\trowd\cellx2000\cellx4000\pard\plain\intbl\f0 Bitki\cell Su\cell\row\trowd\cellx2000\cellx4000\pard\plain\intbl\f0 G" + turkish("ül") + r"\cell 2 litre\cell\row" + "\n"
       r"\pard\plain\f0 " + turkish("Akşam bahçe yine sessizdir.") + r"\par}")


def make(folder):
    at = lambda name: os.path.join(folder, name)
    book(at("book.epub"))
    book(at("book-drm.epub"), ("http://www.w3.org/2001/04/xmlenc#aes128-cbc", "OEBPS/c1.xhtml"))
    book(at("book-fonts.epub"), ("http://www.idpf.org/2008/embedding", "OEBPS/font.otf"))
    book(at("book-part-missing.epub"), without=("c2",))
    book(at("book-pictures.epub"), chapters={"cover": CHAPTERS["cover"], "c1": '<div><img src="1.png" alt="Seite 1"/></div>'}, contents=[("c1", "Seite 1", [])])
    presentation(at("slides.pptx"))
    presentation(at("slides-pictures.pptx"), [(PICTURE, []), (PICTURE, [])])
    presentation(at("slides-empty.pptx"), [("", [])])
    opendocument(at("text.odt")); opendocument(at("text-locked.odt"), locked=True)
    with open(at("text.rtf"), "wb") as f:
        f.write(RTF.encode("ascii"))


if __name__ == "__main__":
    os.makedirs(sys.argv[1], exist_ok=True)
    make(sys.argv[1])
