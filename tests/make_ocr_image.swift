// make_ocr_image.swift - test image for OCR: a large heading and two paragraphs. Usage: swift make_ocr_image.swift OUT.png "Heading" "para 1" "para 2"
import AppKit
let a = CommandLine.arguments
let W: CGFloat = 1400, H: CGFloat = 700
let img = NSImage(size: NSSize(width: W, height: H))
img.lockFocus()
NSColor.white.setFill(); NSRect(x: 0, y: 0, width: W, height: H).fill()
let st = NSMutableParagraphStyle(); st.lineSpacing = 6
func draw(_ s: String, _ size: CGFloat, _ y: CGFloat, _ h: CGFloat, bold: Bool = false) {
  let f = bold ? NSFont.boldSystemFont(ofSize: size) : NSFont.systemFont(ofSize: size)
  (s as NSString).draw(in: NSRect(x: 60, y: H - y - h, width: W - 120, height: h), withAttributes: [.font: f, .paragraphStyle: st, .foregroundColor: NSColor.black])
}
draw(a[2], 48, 40, 70, bold: true)
draw(a[3], 28, 150, 220)
draw(a[4], 28, 420, 220)
img.unlockFocus()
let rep = NSBitmapImageRep(data: img.tiffRepresentation!)!
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[1]))
