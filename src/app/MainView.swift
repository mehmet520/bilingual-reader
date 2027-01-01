// MainView.swift - the main window: the form, the progress or the result; the toolbar; the first-launch sheet.
import SwiftUI

struct MainView: View {
  @ObservedObject var m: Model
  @ObservedObject var w: Worker
  @State private var showInfo = false
  @State private var firstLaunch = false        // the first-launch sheet (how to start), once
  @Environment(\.openWindow) private var openWindow

  /// Runs the job with the current choices (again after a missing component was added or skipped)
  func run() {
    guard let (py, args) = m.command() else { return }
    JobQueue.shared.addWindow(worker: w, label: JobPanel.label(m))   // a row in the job list and the menu-bar menu too
    w.start(python: py, arguments: args, targets: m.targets)
  }

  var body: some View {
    VStack(spacing: 0) {
      switch w.phase {
      case .idle: FormView(m: m, w: w)
      case .running: ProgressPane(m: m, w: w)
      case .done, .failed, .stopped: ResultPane(m: m, w: w, rerun: run)
      }
    }
    // Tall enough for the whole form at the default text size, audio rows included (measured with
    // RENDER_MEASURE=1 bash tests/render.sh: content to 551 pt, the bottom bar 60 pt); a saved smaller size grows to it
    .frame(minWidth: 620, idealWidth: 720, minHeight: 640, idealHeight: 760)
    .toolbar {
      ToolbarItemGroup(placement: .primaryAction) {
        Button { showInfo.toggle() } label: { Image(systemName: "info.circle") }.accessibilityLabel(L("About this tool"))
          .help(L("Shows what this tool does and where the text goes"))
          .popover(isPresented: $showInfo, arrowEdge: .bottom) {
            // opened with keyboard navigation on, the first topic got the focus ring (user's screenshot 19.12.2026 08:26):
            // nothing is focused until Tab is pressed
            InfoView().onAppear { DispatchQueue.main.async { NSApp.keyWindow?.makeFirstResponder(nil) } }
          }
        SettingsLink { Image(systemName: "gearshape") }.help(L("Opens the settings (⌘,)")).accessibilityLabel(L("Settings"))
      }
    }
    .onAppear {
      AppDelegate.openMain = { openWindow(id: "main") }
      w.onFinish = { w in if !NSApp.isActive && w.phase != .stopped { Notifier.shared.post(w) } }   // a job in the window: a banner when you are elsewhere
      Components.shared.refresh()
      if !m.store.componentsShown && !Components.shared.frozen {      // first launch: show what is there and what is missing
        m.store.componentsShown = true; m.store.save(); firstLaunch = true
      }
    }
    .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in Components.shared.refresh() }
    // back from Settings: a key was saved, a language pack downloaded
    .onReceive(NotificationCenter.default.publisher(for: NSWindow.didBecomeKeyNotification)) { _ in m.objectWillChange.send(); m.checkApple() }
    .sheet(isPresented: $firstLaunch) { FirstLaunchSheet { firstLaunch = false } }
    .background(DropCatcher(
      files: { urls in for u in urls where !m.files.contains(u) { m.files.append(u) }; m.kind = .file },
      text: { s in m.typed = youtubeLink(s) ?? s; m.kind = .text }))
  }
}
