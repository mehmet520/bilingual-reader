// make_dmg_window.swift - draws the background of Bilingual Reader's .dmg window: the arrow from the app to Applications
// and, below it, how to open the app the first time (macOS blocks it once: it is not notarized by Apple). The app cannot
// say this itself, it does not run before. The names are Apple's own in each language (Quarantine.loctable of
// CoreServicesUIAgent.app). 640 × 460 points, 1x and 2x in one TIFF; make_dmg.sh takes the window's size from it. The text ends
// above y 340: Finder may open the image as a tab of a window that shows only about 400 points.
//   bash scripts/make_dmg_window.sh     -> assets/dmg-background.tiff
import AppKit
let W: CGFloat = 640, H: CGFloat = 460, left: CGFloat = 40
let out = CommandLine.arguments[1]
let blocks: [[String]] = [
  ["First launch: macOS blocks the app once",
   "1. Open the app. In Apple’s message click **Done**, not Move to Trash.",
   "2. System Settings > Privacy & Security: scroll to the **very bottom**, click **Open Anyway**."],
  ["İlk açılış: macOS uygulamayı bir kez engeller",
   "1. Uygulamayı açın. Apple’ın penceresinde **Bitti**’ye tıklayın, Çöp Sepeti’ne Taşı’ya değil.",
   "2. Sistem Ayarları > Gizlilik ve Güvenlik: sayfanın **en altında** **Yine de Aç**’a tıklayın."],
  ["Erster Start: macOS blockiert die App einmal",
   "1. App öffnen. In der Meldung von Apple auf **Fertig** klicken, nicht auf „In den Papierkorb legen“.",
   "2. Systemeinstellungen > Datenschutz & Sicherheit: **ganz unten** auf **Dennoch öffnen** klicken."],
]
func line(_ s: String, size: CGFloat, title: Bool) -> NSAttributedString {
  let r = NSMutableAttributedString()
  for (i, p) in s.components(separatedBy: "**").enumerated() {
    r.append(NSAttributedString(string: p, attributes: [.font: NSFont.systemFont(ofSize: size, weight: title || i % 2 == 1 ? .semibold : .regular),
                                                        .foregroundColor: NSColor(white: 0.13, alpha: 1)]))
  }
  return r
}
for scale in [1, 2] {
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(W) * scale, pixelsHigh: Int(H) * scale, bitsPerSample: 8, samplesPerPixel: 4,
                             hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  rep.size = NSSize(width: W, height: H)
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  NSColor(white: 0.97, alpha: 1).setFill(); NSRect(x: 0, y: 0, width: W, height: H).fill()
  // the arrow between the two icons (their centres at x 160 and 480, y 80 from the top: MAKE_DMG_ICON_Y)
  let y = H - 80, a = NSBezierPath(); a.lineWidth = 6; a.lineCapStyle = .round; a.lineJoinStyle = .round
  a.move(to: NSPoint(x: 262, y: y)); a.line(to: NSPoint(x: 372, y: y))
  a.move(to: NSPoint(x: 350, y: y + 22)); a.line(to: NSPoint(x: 376, y: y)); a.line(to: NSPoint(x: 350, y: y - 22))
  NSColor(white: 0.62, alpha: 1).setStroke(); a.stroke()
  var top: CGFloat = 162
  for b in blocks {
    for (i, s) in b.enumerated() {
      let t = line(s, size: 12, title: i == 0), w = t.size().width
      if w > W - 2 * left { FileHandle.standardError.write("too wide (\(w)): \(s)\n".data(using: .utf8)!); exit(1) }
      top += 17; t.draw(at: NSPoint(x: left, y: H - top))
    }
    top += 9
  }
  NSGraphicsContext.restoreGraphicsState()
  try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(out)/\(scale == 1 ? "bg.png" : "bg@2x.png")"))
}
