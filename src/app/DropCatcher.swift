// DropCatcher.swift - what is dropped on the main window.
import SwiftUI
import os

/// Drops on the whole window, read from the drag pasteboard (AppKit). SwiftUI's onDrop lost the link of a video thumbnail
/// dragged from Edge: Edge offers public.url (the watch link) plus a promised image file (measured with a drop probe).
/// Order: Finder files, then a web link, then plain text. The text box takes its own text drops.
struct DropCatcher: NSViewRepresentable {
  let files: ([URL]) -> Void
  let text: (String) -> Void
  func makeNSView(context: Context) -> DropView { let v = DropView(); v.files = files; v.text = text; return v }
  func updateNSView(_ v: DropView, context: Context) { v.files = files; v.text = text }

  final class DropView: NSView {
    var files: ([URL]) -> Void = { _ in }
    var text: (String) -> Void = { _ in }
    private let log = Logger(subsystem: AppPaths.appID, category: "drop")
    override init(frame: NSRect) { super.init(frame: frame); registerForDraggedTypes([.fileURL, .URL, .string]) }
    required init?(coder: NSCoder) { fatalError() }
    override func draggingEntered(_ s: NSDraggingInfo) -> NSDragOperation { .copy }
    override func performDragOperation(_ s: NSDraggingInfo) -> Bool {
      let pb = s.draggingPasteboard
      let types = (pb.types ?? []).map(\.rawValue)
      log.info("drop types: \(types.joined(separator: " "), privacy: .public)")
      if types.contains(NSPasteboard.PasteboardType.fileURL.rawValue),
         let urls = pb.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL], !urls.isEmpty {
        files(urls); return true
      }
      if let s = pb.string(forType: .URL) ?? (pb.readObjects(forClasses: [NSURL.self]) as? [URL])?.first?.absoluteString,
         !s.isEmpty, !s.hasPrefix("file:") {
        log.info("drop link: \(s, privacy: .public)"); text(s); return true
      }
      if let s = pb.string(forType: .string), !s.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { text(s); return true }
      log.info("drop: nothing usable"); return false
    }
  }
}
