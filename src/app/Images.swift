// Images.swift - images as the source: png jpg heic tiff webp files and an image in the clipboard (a screenshot taken
// with Control Shift Command 4). The text is read with the icerik-cikarma skill's ocr (Apple Vision); the window uses it for the
// preview and the language, the worker reads the image again and builds paragraphs.
import AppKit

let imageExts: Set<String> = ["png", "jpg", "jpeg", "heic", "heif", "tif", "tiff", "webp"]
let sourceExts: [String] = ["md", "markdown", "txt", "text", "docx", "pdf", "html", "htm"] + documentExts.sorted() + imageExts.sorted()   // .html: a reading file

func isImage(_ u: URL) -> Bool { imageExts.contains(u.pathExtension.lowercased()) }

extension Model {
  /// The shared reader of the icerik-cikarma skill (line reading, Arabic when found); the worker uses the same.
  var ocrTool: String { AppPaths.ocr }

  /// Text of an image for the preview; "" while it is being read (analyse() runs again when it is ready).
  func ocrText(_ u: URL) -> String {
    if let t = ocrCache[u.path] { return t }
    if ocrBusy.contains(u.path) || ocrUnread.contains(u.path) { return "" }
    let tool = ocrTool, path = u.path
    ocrBusy.insert(path)
    DispatchQueue.main.asyncAfter(deadline: .now() + Model.ocrSlowAfter) { if self.ocrBusy.contains(path) { self.ocrSlow.insert(path) } }   // an image is read once
    DispatchQueue.global().async {
      let p = Process(); let o = Pipe(); p.standardOutput = o; p.standardError = Pipe()
      p.executableURL = URL(fileURLWithPath: tool); p.arguments = ["--json", path]
      var text = "", unread = false
      if (try? p.run()) != nil {
        let d = o.fileHandleForReading.readDataToEndOfFile(); p.waitUntilExit(); unread = p.terminationStatus == 3   // 3: no answer, after minutes of trying
        if let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any], let pages = j["pages"] as? [[String: Any]],
           let lines = pages.first?["lines"] as? [[String: Any]] {
          text = lines.compactMap { $0["t"] as? String }.joined(separator: "\n")
        }
      }
      DispatchQueue.main.async {
        if unread { self.ocrUnread.insert(path) } else { self.ocrCache[path] = text }
        self.ocrBusy.remove(path); self.ocrSlow.remove(path)
        self.analyse()
      }
    }
    return ""
  }

  /// An image in the clipboard (and no text) is kept as a temporary PNG; written again only when the clipboard changed.
  func takeClipboardImage(_ pb: NSPasteboard) -> Bool {
    if pb.changeCount == clipChange, clipImage != nil { return true }
    guard let img = NSImage(pasteboard: pb), let tiff = img.tiffRepresentation,
          let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]) else { clipImage = nil; return false }
    let u = FileManager.default.temporaryDirectory.appendingPathComponent("okuma-clip-\(pb.changeCount).png")
    guard (try? png.write(to: u)) != nil else { clipImage = nil; return false }
    clipImage = u; clipChange = pb.changeCount
    return true
  }
}
