// Services.swift - the app's own macOS Services (Info.plist NSServices, written by build_app.sh; menu names in the
// interface language from ServicesMenu.strings). They replace the Automator workflows of the first version.
//   Make Bilingual Reading File                 files from Finder, no window, the saved defaults   ⌃⌥⇧R
//   Make Bilingual Reading File from Selection  selected text in any app, no window, the defaults  ⌃⌥⇧T
//   Open Bilingual Reader                       no input, any app: the window; Finder's selection    ⌃⌥⌘R
// Services in Info.plist can only carry Command (and Shift) keys, so the app writes its default keys into the user's
// Services settings (defaults domain pbs, NSServicesStatus) once; a key the user changed in System Settings stays.
import AppKit
import os

final class ServiceProvider: NSObject {
  static let launchedAt = Date()
  static var previousApp: String?                     // the app in front before this one (AppDelegate keeps it)
  static var startedForService = false
  static var jobs: [Worker] = []                      // window-less jobs that are running
  static let log = Logger(subsystem: AppPaths.appID, category: "services")
  static let menu = (file: "Make Bilingual Reading File", text: "Make Bilingual Reading File from Selection", window: "Open Bilingual Reader")
  static let keys = [("Make Bilingual Reading File", "makeReadingFile", "^~$r"),
                     ("Make Bilingual Reading File from Selection", "makeReadingFileFromSelection", "^~$t"),
                     ("Open Bilingual Reader", "openBilingualReader", "@~^r")]

  @objc func makeReadingFile(_ pb: NSPasteboard, userData: String?, error: AutoreleasingUnsafeMutablePointer<NSString?>) {
    let urls = (pb.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL]) ?? []
    JobPanel.pressedAt = Date()
    ServiceProvider.log.notice("Make Bilingual Reading File: \(urls.count) file(s)")
    guard !urls.isEmpty else { return }
    let m = ServiceProvider.modelWithDefaults(); m.files = urls; m.kind = .file
    ServiceProvider.runWithoutWindow(m)
  }

  @objc func makeReadingFileFromSelection(_ pb: NSPasteboard, userData: String?, error: AutoreleasingUnsafeMutablePointer<NSString?>) {
    JobPanel.pressedAt = Date()
    let s = pb.string(forType: .string) ?? ""
    ServiceProvider.log.notice("Make Bilingual Reading File from Selection: \(s.count) characters, types \(pb.types?.map(\.rawValue).joined(separator: ",") ?? "-", privacy: .public)")
    guard !s.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
    let m = ServiceProvider.modelWithDefaults(); m.kind = .text; m.typed = s
    ServiceProvider.runWithoutWindow(m)
  }

  @objc func openBilingualReader(_ pb: NSPasteboard, userData: String?, error: AutoreleasingUnsafeMutablePointer<NSString?>) {
    // The app that was in front: when the service starts the app, this app is already in front here, so the one recorded
    // before it became active is used (AppDelegate: at launch and on every activation of another app)
    let front = NSWorkspace.shared.frontmostApplication?.bundleIdentifier
    let from = front == nil || front == Bundle.main.bundleIdentifier ? ServiceProvider.previousApp : front
    ServiceProvider.log.notice("Open Bilingual Reader: front=\(front ?? "-", privacy: .public) from=\(from ?? "-", privacy: .public)")
    ServiceProvider.openWindow()
    // Finder's selection becomes the source (macOS asks once for Automation permission); the window may not be there yet
    if from == "com.apple.finder" { if let m = AppDelegate.model { m.takeFinderSelection() } else { AppDelegate.pendingFinder = true } }
  }

  /// The main window, opened if needed and brought to the front (the window service, the menu-bar icon)
  static func openWindow() {
    if !NSApp.windows.contains(where: { $0.identifier?.rawValue.hasPrefix("main") == true && $0.isVisible }) {
      if let open = AppDelegate.openMain { open() }       // the app was running without its main window (Settings only)
      else {
        // Started by this service: SwiftUI opens no window then (no "open application" event comes; measured: NSApp.windows
        // empty after 2 s). A reopen event to ourselves opens the main window like a click on the Dock icon.
        let c = NSWorkspace.OpenConfiguration(); c.activates = true
        NSWorkspace.shared.openApplication(at: Bundle.main.bundleURL, configuration: c)
      }
    }
    bringToFront()
  }

  /// The main window in front of every other window and key. Since macOS 14 activation is cooperative: NSApp.activate()
  /// may be refused while another app (here the one the shortcut was pressed in) stays active, and a refused activation
  /// left the window behind the others. So the window is also ordered front regardless of activation, and the activation
  /// is tried again a few times while the window is not key (it may not exist yet when the service starts the app).
  static func bringToFront(attempt: Int = 0) {
    NSApp.unhide(nil)
    NSApp.activate()
    let w = NSApp.windows.first { $0.identifier?.rawValue.hasPrefix("main") == true }
    w?.orderFrontRegardless(); w?.makeKeyAndOrderFront(nil)
    let ok = NSApp.isActive && w?.isKeyWindow == true
    if ok || attempt >= 25 {
      let all = NSApp.windows.map { "\($0.identifier?.rawValue ?? "-")/\($0.title)/\($0.isVisible ? "v" : "h")" }.joined(separator: " ")
      log.notice("window in front: active=\(NSApp.isActive, privacy: .public) key=\(w?.isKeyWindow == true, privacy: .public) tries=\(attempt + 1, privacy: .public) windows=\(all, privacy: .public)")
      return
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { bringToFront(attempt: attempt + 1) }
  }

  /// A form filled with the choices saved by "Use as default for …" (settings.json "default")
  static func modelWithDefaults() -> Model {
    let m = Model(), c = Store.shared.defaults
    m.engine = c.engine; m.audio = c.audio; m.terms = c.terms; m.output = c.output; m.targets = c.targets
    m.punctuate = c.punctuate ?? true; m.pictureText = c.pictureText ?? true; m.audioOff = Set(c.audioOff ?? [])
    return m
  }

  /// Runs the worker on its own: it notifies when the file is ready (or a component is missing) and opens the folder.
  /// If the app was started only for this service, it quits again; the worker goes on.
  /// Runs the worker through Worker (events, no window): the app posts the notification when the job ends, with Open and
  /// Show in Finder. If the app was started only for this service, it hides its window and quits after the notification.
  static var queue: [(Model, String)] = []            // window-less jobs waiting for the running one

  /// A job without the window (⌃⌥⇧R, ⌃⌥⇧T, the Services menu): one at a time, shown in the floating panel (JobPanel).
  /// The same source again while it runs is not started twice; another source waits in the queue.
  static func runWithoutWindow(_ m: Model) {
    if Date().timeIntervalSince(launchedAt) < 5 { startedForService = true; NSApp.windows.forEach { $0.orderOut(nil) } }
    let label = JobPanel.label(m)
    if !jobs.isEmpty {
      // A job that runs: the same source is not started twice, another one waits. A job that was stopped and is still
      // ending is not "working on" anything: the new press waits for its end and then runs (measured: a press right
      // after Stop was dropped as "Already working on")
      let running = jobs.contains { $0.phase == .running }
      let same = running && label == JobPanel.shared.source || queue.contains { $0.1 == label }
      if !same { queue.append((m, label)); JobPanel.shared.queued = queue.map(\.1) }
      if running || same { JobPanel.shared.alreadyWorking(on: label, queuedNow: !same) }
      return
    }
    guard let (py, args) = m.command() else { return }
    let w = Worker(); jobs.append(w)
    JobPanel.shared.begin(w, source: label)
    w.onFinish = { w in
      ServiceProvider.log.notice("job ended: \(w.phase == .done ? "done" : "failed", privacy: .public) \((w.resultHTML as NSString).lastPathComponent, privacy: .public)")
      jobs.removeAll { $0 === w }
      JobPanel.shared.finished(w)                     // the panel, or the notification when the panel was closed
      if !queue.isEmpty {
        let (next, _) = queue.removeFirst(); JobPanel.shared.queued = queue.map(\.1)
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { runWithoutWindow(next) }
      } else if JobPanel.shared.closedByUser { panelClosed() }
    }
    w.start(python: py, arguments: args, targets: m.targets)
  }

  /// The panel was closed and nothing runs: an app started only for this job quits again
  static func panelClosed() {
    guard startedForService, jobs.isEmpty, queue.isEmpty, !Store.shared.globalHotkey else { return }
    DispatchQueue.main.asyncAfter(deadline: .now() + 1) { NSApp.terminate(nil) }
  }

  /// A click on a notification that started the app: the action is done, no window is shown
  static func quitIfStartedForService() {
    guard Date().timeIntervalSince(launchedAt) < 5, jobs.isEmpty else { return }
    NSApp.windows.forEach { $0.orderOut(nil) }
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { NSApp.terminate(nil) }
  }

  /// The default keys, written once into the user's Services settings; then pbs reads the services again.
  static func registerDefaultKeys() {
    let id = Bundle.main.bundleIdentifier ?? AppPaths.appID
    guard let pbs = UserDefaults(suiteName: "pbs") else { return }
    var status = pbs.dictionary(forKey: "NSServicesStatus") ?? [:]
    var changed = false
    for (title, message, key) in keys {
      let k = "\(id) - \(title) - \(message)", old = "\(AppPaths.oldID) - \(title) - \(message)"
      if status[k] == nil {
        // a key the user set for the first version's service carries over; the old entry goes
        status[k] = status[old] ?? ["key_equivalent": key, "presentation_modes": ["ContextMenu": true, "ServicesMenu": true, "FinderPreview": true, "TouchBar": true]]
        changed = true
      }
      if status.removeValue(forKey: old) != nil { changed = true }
    }
    guard changed else { return }
    pbs.set(status, forKey: "NSServicesStatus"); pbs.synchronize()
    let u = Process(); u.executableURL = URL(fileURLWithPath: "/System/Library/CoreServices/pbs"); u.arguments = ["-update"]
    try? u.run()
  }
}
