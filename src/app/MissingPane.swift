// MissingPane.swift - the question when a job finds a component missing.
import SwiftUI

/// During a job: a component is missing. Download (or Install) runs the job again; Skip goes on without it when it can.
struct MissingPane: View {
  @ObservedObject var c = Components.shared
  let id: String
  let skip: () -> Void
  let rerun: () -> Void
  var body: some View {
    let info = c.info(id)!
    VStack(alignment: .leading, spacing: 10) {
      WarnLabel(LF("%@ is missing", info.name), symbol: "puzzlepiece.extension").font(.title3.weight(.semibold))
      Text(info.purpose).fixedSize(horizontal: false, vertical: true)
      Text(info.without).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      if info.id == "poppler" && c.homebrew.isEmpty {
        Note(L("Poppler is installed with Homebrew, which is missing too: Install opens Homebrew's installer first (it asks for your password)."))
      }
      if c.busy == id { InstallProgress() }
      if !c.message.isEmpty && c.busy.isEmpty { Warn(c.message) }
      HStack {
        ComponentButtons(info: info) { ok in if ok { rerun() } }
        Button(["node", "browser", "edge-tts"].contains(id) ? L("Continue Without Audio") : L("Skip")) { c.skip(id); skip() }.disabled(!c.busy.isEmpty)
          .help(info.required || !["node", "browser", "edge-tts"].contains(id) ? L("This file can't be made without it") : L("Makes the reading file without it"))
      }
    }
    // a program installed outside the app (Chrome, Edge, Codex) is found when the user comes back: the job runs again
    .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
      if !info.installable { c.refresh { if c.paths[id] != nil { rerun() } } }
    }
  }
}
