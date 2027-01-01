// LevelListsRow.swift - Settings > Components: the level lists of the word meanings.
import AppKit
import SwiftUI

/// The level lists of the word meanings module (its levels.py): CEFR-J comes with the app; the Oxford 3000/5000 (English) and the
/// Goethe-Zertifikat word lists A1–B1 (German) are fetched from their publishers (Download) or converted from the PDF files the
/// user downloaded (Choose Files…), with Poppler, into one folder per Mac that every tool using the module reads. Remove moves
/// them to the Trash. components.py levels download / add / remove; the status comes with components.py status ("levels").
struct LevelListsRow: View {
  @ObservedObject var c = Components.shared
  let info: ComponentInfo
  @State private var busy = false
  @State private var progress = ""
  @State private var message = ""
  @State private var page = ""
  var sources: [[String: Any]] { c.levels["sources"] as? [[String: Any]] ?? [] }
  var fetched: [[String: Any]] { sources.filter { !($0["ships"] as? Bool ?? false) } }
  var installed: [[String: Any]] { fetched.filter { $0["installed"] as? Bool ?? false } }
  var complete: Bool { !fetched.isEmpty && installed.count == fetched.count }
  func line(_ s: [String: Any]) -> String {
    let lv = s["levels"] as? [String] ?? []
    let name = [s["name"] as? String ?? "", s["version"] as? String ?? ""].filter { !$0.isEmpty }.joined(separator: " ")
    let state = (s["ships"] as? Bool ?? false) ? L("Built in") : (s["installed"] as? Bool ?? false) ? L("Found") : L("Missing")
    return "\(langName(s["lang"] as? String ?? "")): \(name), \(lv.first ?? "")–\(lv.last ?? "") · \(state)"
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      headline
      if complete, let dir = c.levels["dir"] as? String {
        Text(dir).font(.system(size: 11)).foregroundStyle(Color.pathBrown).lineLimit(1).truncationMode(.middle).textSelection(.enabled)
      }
      Text(info.purpose).font(.callout).fixedSize(horizontal: false, vertical: true)
      ForEach(Array(sources.enumerated()), id: \.offset) { _, s in
        Text(line(s)).font(.callout).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      }
      if c.loaded && !complete {
        Text(info.without).font(.callout).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
        if c.levels["poppler"] as? Bool == false { Note(L("Download needs Poppler (above): it reads the lists' PDF files.")) }
      }
      if busy && !progress.isEmpty { Text(progress).font(.callout).foregroundStyle(Color.subtle).lineLimit(1) }
      if !message.isEmpty { Warn(message) }
      byHand
    }
  }

  /// components.py levels …: progress lines while it works; an error keeps the publisher's page for Open Page… and Choose Files…
  func run(_ args: [String]) {
    busy = true; message = ""; page = ""; progress = ""
    DispatchQueue.global().async {
      var errors: [String] = [], pg = ""
      _ = self.c.python(["levels"] + args, line: { s in
        guard let e = (try? JSONSerialization.jsonObject(with: Data(s.utf8))) as? [String: Any] else { return }
        switch e["event"] as? String {
        case "progress": DispatchQueue.main.async { self.progress = e["detail"] as? String ?? "" }
        case "error":
          errors.append(e["detail"] as? String ?? "")
          if let p = e["page"] as? String, !p.isEmpty { pg = p }
        default: break
        }
      })
      DispatchQueue.main.async {
        self.busy = false; self.progress = ""
        if !errors.isEmpty { self.message = LF("Not saved: %@", errors.joined(separator: "; ")); self.page = pg }
        self.c.refresh()
      }
    }
  }

  func choose() {
    let p = NSOpenPanel(); p.allowedContentTypes = [.pdf]; p.allowsMultipleSelection = true
    p.message = L("Choose the word list PDF files you downloaded from the publishers' pages")
    guard p.runModal() == .OK, !p.urls.isEmpty else { return }
    run(["add"] + p.urls.map(\.path))
  }

  /// The name, whether the lists are there, Download and Remove
  @ViewBuilder private var headline: some View {
    HStack(alignment: .firstTextBaseline) {
      Text(info.name).fontWeight(.semibold)
      if complete {
        let size = installed.reduce(0) { $0 + ($1["size"] as? Int ?? 0) }
        Label(LF("Found · %@", ByteCountFormatter.string(fromByteCount: Int64(size), countStyle: .file)), systemImage: "checkmark.circle.fill")
          .foregroundStyle(Color.okGreen).font(.callout)
      } else if !c.loaded {
        Text(L("Checking…")).foregroundStyle(Color.subtle).font(.callout)
      } else {
        WarnLabel(installed.isEmpty ? L("Missing") : L("Partly found"), symbol: "exclamationmark.circle").font(.callout)
      }
      Spacer()
      if busy { ProgressView().controlSize(.small) }
      if c.loaded && !complete {
        Button(L("Download")) { run(["download"]) }.disabled(busy)
          .help(L("Fetches the English lists from Oxford University Press and the German lists from the Goethe-Institut (about 3 MB), turns them into word lists on this Mac and keeps them for your own use"))
      }
      if !installed.isEmpty {
        Button(L("Remove")) { run(["remove"]) }.disabled(busy)
          .help(L("Moves the fetched lists to the Trash; English words are then checked only against CEFR-J and German words not at all"))
      }
    }
  }

  /// After a download that failed: the publisher's page, and the files the user took from there
  @ViewBuilder private var byHand: some View {
    if !page.isEmpty, let u = URL(string: page) {
      HStack {
        Button(L("Open Page…")) { NSWorkspace.shared.open(u) }.help(LF("Opens the download page: %@", page))
        Button(L("Choose Files…")) { choose() }
          .help(L("Uses the PDF files you downloaded from the publishers' pages; each file is recognized by its content"))
      }
    }
  }
}
