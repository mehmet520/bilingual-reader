// make_menubar_icon.swift - draws the menu-bar icon: an open book with lines on both pages (reading two texts side by
// side), black on transparent, as a template image that macOS tints for the light and the dark menu bar.
// Usage: swift make_menubar_icon.swift src/app/Resources   -> MenuBarIcon.png (18×18) and MenuBarIcon@2x.png (36×36)
import AppKit

func openBook(_ r: NSRect) {
  let u = r.width / 18
  NSColor.black.setStroke(); NSColor.black.setFill()
  let p = NSBezierPath()
  p.move(to: NSPoint(x: r.midX, y: r.minY + 3 * u))
  p.curve(to: NSPoint(x: r.minX + 1 * u, y: r.minY + 4 * u), controlPoint1: NSPoint(x: r.midX - 3 * u, y: r.minY + 1.5 * u), controlPoint2: NSPoint(x: r.minX + 3 * u, y: r.minY + 3 * u))
  p.line(to: NSPoint(x: r.minX + 1 * u, y: r.maxY - 2.5 * u))
  p.curve(to: NSPoint(x: r.midX, y: r.maxY - 3.5 * u), controlPoint1: NSPoint(x: r.minX + 3 * u, y: r.maxY - 1.5 * u), controlPoint2: NSPoint(x: r.midX - 3 * u, y: r.maxY - 1.5 * u))
  p.curve(to: NSPoint(x: r.maxX - 1 * u, y: r.maxY - 2.5 * u), controlPoint1: NSPoint(x: r.midX + 3 * u, y: r.maxY - 1.5 * u), controlPoint2: NSPoint(x: r.maxX - 3 * u, y: r.maxY - 1.5 * u))
  p.line(to: NSPoint(x: r.maxX - 1 * u, y: r.minY + 4 * u))
  p.curve(to: NSPoint(x: r.midX, y: r.minY + 3 * u), controlPoint1: NSPoint(x: r.maxX - 3 * u, y: r.minY + 3 * u), controlPoint2: NSPoint(x: r.midX + 3 * u, y: r.minY + 1.5 * u))
  p.move(to: NSPoint(x: r.midX, y: r.minY + 3 * u)); p.line(to: NSPoint(x: r.midX, y: r.maxY - 3.5 * u))
  p.lineWidth = 1.3 * u; p.lineJoinStyle = .round; p.stroke()
  for side in [-1.0, 1.0] {
    for i in 0..<3 {
      let y = r.maxY - (6.3 + Double(i) * 2.7) * u
      let x0 = side < 0 ? r.minX + 3 * u : r.midX + 1.8 * u
      NSBezierPath(roundedRect: NSRect(x: x0, y: y, width: (i == 2 ? 3.2 : 4.2) * u, height: 1.1 * u), xRadius: 0.55 * u, yRadius: 0.55 * u).fill()
    }
  }
}

let out = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "."
for (px, name) in [(18, "MenuBarIcon.png"), (36, "MenuBarIcon@2x.png")] {
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4,
                             hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  rep.size = NSSize(width: 18, height: 18)                 // 18 pt; the @2x file has 36 pixels in it
  NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  openBook(NSRect(x: 0, y: 0, width: 18, height: 18))
  NSGraphicsContext.restoreGraphicsState()
  try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(out)/\(name)"))
  print("\(out)/\(name)")
}
