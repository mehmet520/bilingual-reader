// ComponentsView.swift - Settings > Components: one row for each program, with its state and its button.
import SwiftUI

struct ComponentsView: View {
  @ObservedObject var c = Components.shared
  var header = true                                 // the Settings tab has its own label
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      if header {
        HStack(spacing: 12) {
          Image(nsImage: NSApp.applicationIconImage).resizable().frame(width: 48, height: 48)
          Text(L("Components")).font(.title2.weight(.semibold))
        }
      }
      Text(L("Bilingual Reader uses these programs. Homebrew's and the system's copies come first; the app's own downloaded copy is used only when there is none. A missing one is asked for when a reading file needs it."))
        .font(.callout).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      ScrollView {
        VStack(alignment: .leading, spacing: 14) {
          ForEach(c.all) { i in ComponentRow(info: i); Divider() }
        }
      }
    }
    .padding(20)
    .frame(minWidth: 560, idealWidth: 620, minHeight: 520)
    .onAppear { c.refresh() }
    // the list looks again whenever the app or a window comes to the front (a program installed meanwhile is found)
    .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in c.refresh() }
    .onReceive(NotificationCenter.default.publisher(for: NSWindow.didBecomeKeyNotification)) { _ in c.refresh() }
  }
}

/// One component: what it is for, its status, its button, what does not work without it
struct ComponentRow: View {
  @ObservedObject var c = Components.shared
  @ObservedObject var engines = EngineStatus.shared
  let info: ComponentInfo
  /// Just installed here and not signed in yet: the row names the next step (later Settings > Translation shows it)
  var needsLogin: Bool {
    info.id == "claude" && c.lastID == info.id && c.paths[info.id] != nil && Store.shared.claudeHost.isEmpty && engines.cli[info.id]?.state == "login"
  }
  var body: some View {
    if info.id == "arabic-font" { ArabicFontRow(info: info) } else if info.id == "level-lists" { LevelListsRow(info: info) } else { row }
  }
  var row: some View {
    VStack(alignment: .leading, spacing: 4) {
      headline
      if let p = c.paths[info.id] {
        Text((c.appCopies.contains(info.id) ? L("The app's own copy: ") : "") + p)
          .font(.system(size: 11)).foregroundStyle(Color.pathBrown).lineLimit(1).truncationMode(.middle).textSelection(.enabled)
      }
      Text(info.purpose).font(.callout).fixedSize(horizontal: false, vertical: true)
      whatIsMissing
      if needsLogin { EngineBadge(name: info.id, state: engines.cli[info.id]) }
      if c.busy == info.id { InstallProgress() }
      if !c.message.isEmpty && c.busy.isEmpty && c.lastID == info.id && (c.paths[info.id] == nil || info.id == "claude") { Warn(c.message) }
    }
  }

  /// The name, whether it is there, and the button that gets or updates it
  @ViewBuilder private var headline: some View {
    HStack(alignment: .firstTextBaseline) {
      Text(info.name).fontWeight(.semibold)
      if c.paths[info.id] != nil {
        Label(c.versions[info.id].map { LF("Found · %@", $0) } ?? L("Found"), systemImage: "checkmark.circle.fill").foregroundStyle(Color.okGreen).font(.callout)
      } else if !c.loaded {
        Text(L("Checking…")).foregroundStyle(Color.subtle).font(.callout)
      } else {
        if c.skipped.contains(info.id) { Label(L("Skipped"), systemImage: "exclamationmark.circle").foregroundStyle(Color.subtle).font(.callout) }
        else { WarnLabel(L("Missing"), symbol: "exclamationmark.circle").font(.callout) }
      }
      Spacer()
      if c.loaded && c.paths[info.id] == nil { ComponentButtons(info: info) }
      if let v = c.update(info.id) {
        Button(LF("Update to %@", v)) { c.lastID = info.id; c.install(info.id) { _ in } }.disabled(!c.busy.isEmpty)
          .help(L("Downloads the latest official release and checks its checksum; the old copy goes to the Trash"))
      }
    }
  }

  @ViewBuilder private var whatIsMissing: some View {
    if c.paths[info.id] == nil && c.loaded {
      Text(info.without).font(.callout).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      if info.id == "poppler" && c.homebrew.isEmpty {
        Note(L("Poppler is installed with Homebrew, which is missing too: Install opens Homebrew's installer first (it asks for your password)."))
      }
    }
  }
}

/// Download / Install, or the browser links: the same buttons in the Components window and in the question during a job
struct ComponentButtons: View {
  @ObservedObject var c = Components.shared
  let info: ComponentInfo
  var after: ((Bool) -> Void)? = nil
  var body: some View {
    HStack {
      if info.installable {
        Button(info.action) { c.lastID = info.id; c.install(info.id) { ok in after?(ok) } }
          .disabled(!c.busy.isEmpty)
          .help(info.actionHelp)
      } else {
        ForEach(info.links, id: \.0) { l in
          Button(L(l.0)) { NSWorkspace.shared.open(URL(string: l.1)!) }.help(LF("Opens the download page: %@", l.1))
        }
      }
    }
  }
}

/// A running download: a progress bar when its size is known (else a spinner), what it does, and Cancel
struct InstallProgress: View {
  @ObservedObject var c = Components.shared
  var body: some View {
    HStack(spacing: 8) {
      if let f = c.fraction { ProgressView(value: f).frame(maxWidth: 220).accessibilityLabel(L("Download")) }
      else { ProgressView().controlSize(.small) }
      Text(c.progress).font(.callout).foregroundStyle(Color.subtle).lineLimit(1)
      Button(L("Cancel")) { c.cancelInstall() }.controlSize(.small)
    }
  }
}
