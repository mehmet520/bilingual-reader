// pdfkit.js - the text of a PDF's pages through macOS's PDFKit, for a Mac without Poppler (osascript -l JavaScript pdfkit.js <file>).
// "locked", "broken" or the pages' texts as a JSON list (a text may hold any character, a form feed too). No layout: paragraph gaps are not known.
ObjC.import("Quartz");
function run(argv) {
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(argv[0]));
  if (!doc || doc.isNil()) return "broken";
  if (doc.isLocked) return "locked";
  const out = [];
  for (let i = 0; i < doc.pageCount; i++) {
    const s = doc.pageAtIndex(i).string;
    out.push(!s || s.isNil() ? "" : ObjC.unwrap(s));
  }
  return JSON.stringify(out);
}
