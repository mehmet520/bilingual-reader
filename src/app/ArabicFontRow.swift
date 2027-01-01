// ArabicFontRow.swift - Settings > Components: the Arabic font.
import AppKit
import SwiftUI

/// The Arabic font: Amiri is built in; Shaikh Hamdullah Mushaf comes from its publisher (Get font…, the link is in
/// downloads.json) or from a file the user has (Add font file…), into Application Support/<id>/fonts. A copy installed
/// with Font Book is found too. Checks and copying: components.py fetch-font / add-font.
struct ArabicFontRow: View {
  @ObservedObject var c = Components.shared
  let info: ComponentInfo
  @State private var busy = false
  @State private var message = ""
  @State private var page = ""
  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack(alignment: .firstTextBaseline) {
        Text(info.name).fontWeight(.semibold)
        if let p = c.paths[info.id] {
          Label(L("Found"), systemImage: "checkmark.circle.fill").foregroundStyle(Color.okGreen).font(.callout)
          Text(p).font(.system(size: 11)).foregroundStyle(Color.pathBrown).lineLimit(1).truncationMode(.middle).textSelection(.enabled)
        } else if c.loaded {
          Label(L("Amiri in use (built in)"), systemImage: "textformat").foregroundStyle(Color.subtle).font(.callout)
        }
        Spacer()
        if busy { ProgressView().controlSize(.small) }
        Button(L("Get Font…")) { getFont() }.disabled(busy).help(L("Downloads the font from its publisher after showing its license line"))
        Button(L("Add Font File…")) { addFile() }.disabled(busy).help(L("Uses a .ttf, .otf or .woff2 file you already have"))
      }
      Text(c.paths[info.id] == nil ? info.purpose : LF("Shaikh Hamdullah Mushaf found at %@", c.paths[info.id]!))
        .font(.callout).fixedSize(horizontal: false, vertical: true)
      if !message.isEmpty { Warn(message) }
      if !page.isEmpty, let u = URL(string: page) { Link(L("Open the Publisher's Page…"), destination: u).font(.callout) }
    }
  }

  private func events(_ args: [String]) -> [[String: Any]] {
    let d = c.python(args)
    return String(decoding: d, as: UTF8.self).split(separator: "\n")
      .compactMap { (try? JSONSerialization.jsonObject(with: Data($0.utf8))) as? [String: Any] }
  }

  func getFont() {
    busy = true; message = ""; page = ""
    DispatchQueue.global().async {
      let e = self.events(["fetch-font"]).last ?? [:]
      DispatchQueue.main.async {
        self.busy = false
        guard e["event"] as? String == "license", let tmp = e["path"] as? String else {
          self.message = L("Download failed – Amiri stays in use; you can add the font file later here")
          self.page = e["page"] as? String ?? ""
          return
        }
        let a = NSAlert()
        a.messageText = L("Save Shaikh Hamdullah Mushaf?")
        a.informativeText = LF("From: %@\nLicense: %@\n\nFor your own use in reading files; it is not passed on.",
                               e["publisher"] as? String ?? "", (e["license"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? L("none given"))
        a.addButton(withTitle: L("Save")); a.addButton(withTitle: L("Cancel"))
        if a.runModal() == .alertFirstButtonReturn { self.add(tmp, confirmed: true) }
        try? FileManager.default.trashItem(at: URL(fileURLWithPath: (tmp as NSString).deletingLastPathComponent), resultingItemURL: nil)
      }
    }
  }

  func addFile() {
    let p = NSOpenPanel(); p.allowedContentTypes = [.font]; p.allowsMultipleSelection = false
    p.message = L("Choose the Shaikh Hamdullah Mushaf font file (.ttf, .otf or .woff2)")
    guard p.runModal() == .OK, let u = p.url else { return }
    add(u.path, confirmed: false)
  }

  /// add-font: copies a checked font; another family name is asked first
  func add(_ path: String, confirmed: Bool) {
    message = ""
    let e = events(["add-font", path] + (confirmed ? ["--confirm"] : [])).last ?? [:]
    switch e["event"] as? String {
    case "done": c.refresh()
    case "confirm":
      let a = NSAlert()
      a.messageText = L("Use this font for Arabic?")
      a.informativeText = LF("Its family name is \"%@\", not Shaikh Hamdullah Mushaf.", (e["family"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? L("unknown"))
      a.addButton(withTitle: L("Use It")); a.addButton(withTitle: L("Cancel"))
      if a.runModal() == .alertFirstButtonReturn { add(path, confirmed: true) }
    default: message = LF("The font could not be added: %@", e["detail"] as? String ?? "")
    }
  }
}
