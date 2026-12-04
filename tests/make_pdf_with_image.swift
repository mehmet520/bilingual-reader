// make_pdf_with_image.swift - test PDF: real (selectable) text and an image that only shows text, as in a poster where the
// Arabic lines are pictures. Usage: swift make_pdf_with_image.swift OUT.pdf IMAGE.png "text line" ...
import AppKit
let a = CommandLine.arguments
var box = CGRect(x: 0, y: 0, width: 595, height: 842)
let ctx = CGContext(URL(fileURLWithPath: a[1]) as CFURL, mediaBox: &box, nil)!
ctx.beginPDFPage(nil)
NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: false)
let img = NSImage(contentsOfFile: a[2])!
img.draw(in: NSRect(x: 40, y: 520, width: 515, height: 257))
var y: CGFloat = 470
for line in a.dropFirst(3) {
  (line as NSString).draw(at: NSPoint(x: 60, y: y), withAttributes: [.font: NSFont.systemFont(ofSize: 14)])
  y -= 22
}
NSGraphicsContext.current = nil
ctx.endPDFPage(); ctx.closePDF()
