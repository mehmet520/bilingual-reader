// Services.swift - the app's own macOS Services (Info.plist NSServices, written by build_app.sh; menu names in the
// interface language from ServicesMenu.strings). They replace the Automator workflows of the first version.
//   Make Bilingual Reading File                 files from Finder, no window, the saved defaults   ⌃⌥⇧R
//   Make Bilingual Reading File from Selection  selected text in any app, no window, the defaults  ⌃⌥⇧T
//   Open Bilingual Reader                       the window; Finder files or another app selection    ⌃⌥⌘R
// Services in Info.plist can only carry Command (and Shift) keys, so the app writes its default keys into the user's
// Services settings (defaults domain pbs, NSServicesStatus) once; a key the user changed in System Settings stays.
import AppKit
import ApplicationServices
import os

final class ServiceProvider: NSObject {
  static let launchedAt = Date()
  static var previousApp: String?                     // the app in front before this one (AppDelegate keeps it)
  static var startedForService = false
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
    JobPanel.pressedAt = Date()
    // Another app: its selected text (or link) becomes the source, read before this app comes forward (the same way as
    // ⌃⌥⇧T: the focused text field, else ⌘C; needs the Accessibility permission, without it the window opens empty)
    var selected: String?
    if let f = from, f != "com.apple.finder", f != Bundle.main.bundleIdentifier, AXIsProcessTrusted() {
      selected = (SelectionHotKey.axSelection() ?? SelectionHotKey.copySelection())?.trimmingCharacters(in: .whitespacesAndNewlines)
      if selected?.isEmpty == true { selected = nil }
      ServiceProvider.log.notice("Open Bilingual Reader: \(selected?.count ?? 0, privacy: .public) characters selected")
    }
    // A browser with nothing selected: its front tab, with the user's session (browser_page.py)
    var page: BrowserPage?, failure: BrowserError?
    if selected == nil, let f = from, BrowserPage.isBrowser(f) {
      switch BrowserPage.read(f) { case .success(let p): page = p; case .failure(let e): failure = e }
      ServiceProvider.log.notice("Open Bilingual Reader: front tab \(page != nil ? "read" : (failure?.code ?? "-"), privacy: .public)")
    }
    ServiceProvider.openWindow()
    // nothing came from another app: the window says why it is empty
    if let f = from, f != "com.apple.finder", f != Bundle.main.bundleIdentifier, selected == nil, page == nil, failure == nil {
      let name = NSRunningApplication.runningApplications(withBundleIdentifier: f).first?.localizedName ?? f
      let note = AXIsProcessTrusted() ? LF("Nothing was selected in %@.", name)
        : LF("Text selected in %@ can't be read: allow Bilingual Reader in System Settings > Privacy & Security > %@.", name, SelectionHotKey.permission)
      if let m = AppDelegate.model { m.selectionNote = note } else { AppDelegate.pendingNote = note }
    }
    if let p = page { if let m = AppDelegate.model { m.takeBrowserPage(p) } else { AppDelegate.pendingPage = p } }
    if let e = failure, let f = from { DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { BrowserPage.explain(e, bundle: f) } }
    // Finder's selection becomes the source (macOS asks once for Automation permission); the window may not be there yet
    if from == "com.apple.finder" { if let m = AppDelegate.model { m.takeFinderSelection() } else { AppDelegate.pendingFinder = true } }
    if let t = selected { if let m = AppDelegate.model { m.takeText(t) } else { AppDelegate.pendingText = t } }
    // macOS may refuse to bring the window forward (measured: 4 of 5 presses from Finder): the Dock icon bounces once and
    // the job list says what is waiting in the window, with Open
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
      guard !NSApp.isActive else { JobQueue.shared.removeNotices(); return }
      NSApp.requestUserAttention(.informationalRequest)
      let n = AppDelegate.model?.files.count ?? 0
      JobQueue.shared.addNotice(n > 0 ? (n == 1 ? L("1 file ready in the window") : LF("%d files ready in the window", n))
                                      : L("Bilingual Reader is open"))
      JobPanel.shared.show()
      ServiceProvider.log.notice("window not in front: notice shown (\(n, privacy: .public) files)")
    }
  }

  /// The main window, opened if needed and brought to the front (the window service, the menu-bar icon)
  static func openWindow() {
    let open = NSApp.windows.contains(where: { $0.identifier?.rawValue.hasPrefix("main") == true && $0.isVisible })
    if !open, let show = AppDelegate.openMain { show() }  // the app was running without its main window (Settings only)
    // An open request to ourselves through Launch Services: started by this service, SwiftUI opens no window (no "open
    // application" event comes; measured: NSApp.windows empty after 2 s) and this opens it like a click on the Dock icon;
    // with the window open, it asks for the activation that NSApp.activate() alone was refused (cooperative activation)
    if open || AppDelegate.openMain == nil {
      let c = NSWorkspace.OpenConfiguration(); c.activates = true
      NSWorkspace.shared.openApplication(at: Bundle.main.bundleURL, configuration: c)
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
    m.level = c.level ?? ""; m.levelMode = c.levelMode ?? "translate"   // Settings > Translation > Language Level (the shortcuts' default)
    return m
  }

  /// A job without the window (⌃⌥⇧R, ⌃⌥⇧T, the Services menu): its row appears in the panel at once (JobQueue: one
  /// job at a time, the others wait in line; the same source again marks its row), then the worker starts.
  static func runWithoutWindow(_ m: Model) {
    if Date().timeIntervalSince(launchedAt) < 5 { startedForService = true; NSApp.windows.forEach { $0.orderOut(nil) } }
    JobQueue.shared.add(label: JobPanel.label(m), key: JobPanel.identity(m), command: { m.command().map { (python: $0.0, arguments: $0.1, targets: m.targets) } })
    JobPanel.shared.show()
    JobQueue.shared.pump()
  }

  /// A job run from the command line (make_reader.py: ~/.local/bin, agents) ended: it ends like a job of the app, a Ready
  /// or Failed row in the job list with Open, Show in Finder or Open Log; nothing opens by itself. d: base64url JSON
  /// {"results": [{source, html, folder}], "errors": [{source, detail}]}
  static func showFinished(_ url: URL) {
    guard let d = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "d" })?.value,
          let w = finishedWorker(d) else { return }
    if Date().timeIntervalSince(launchedAt) < 5 { startedForService = true; NSApp.windows.forEach { $0.orderOut(nil) } }
    let names = (w.results.map { ($0.source as NSString).lastPathComponent } + w.fileErrors.map { ($0.source as NSString).lastPathComponent })
    JobQueue.shared.addFinished(label: names.joined(separator: ", "), worker: w)
    log.notice("command-line job handed over: \(w.results.count) ready, \(w.fileErrors.count) failed")
    JobPanel.shared.show()
  }

  /// The handed-over result as a finished Worker (the row reads the same fields as for the app's own jobs)
  static func finishedWorker(_ b64: String) -> Worker? {
    var s = b64.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    while s.count % 4 != 0 { s += "=" }
    guard let data = Data(base64Encoded: s), let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return nil }
    let w = Worker()
    w.results = (o["results"] as? [[String: String]] ?? []).compactMap { r in
      // Open and Show in Finder act on it: a reading file and the folder it is in, whatever else the address names
      AppDelegate.readingFile(r["html"]).map { FileResult(html: $0.path, folder: $0.deletingLastPathComponent().path, source: r["source"] ?? $0.path,
                                                          langs: (r["langs"] ?? "").split(separator: ",").map(String.init)) } }
    w.fileErrors = (o["errors"] as? [[String: String]] ?? []).map { FileError(source: $0["source"] ?? "", detail: $0["detail"] ?? "") }
    guard !w.results.isEmpty || !w.fileErrors.isEmpty else { return nil }
    w.resultHTML = w.results.first?.html ?? ""; w.resultFolder = w.results.first?.folder ?? ""
    w.error = w.fileErrors.first?.detail ?? ""; w.errorCode = (o["errors"] as? [[String: String]])?.first?["code"] ?? ""
    w.phase = w.results.isEmpty ? .failed : .done
    return w
  }

  /// The panel was closed and nothing runs: an app started only for this job quits again
  static func panelClosed() {
    guard startedForService, JobQueue.shared.busy.isEmpty, !Store.shared.globalHotkey else { return }
    DispatchQueue.main.asyncAfter(deadline: .now() + 1) { NSApp.terminate(nil) }
  }

  /// A click on a notification that started the app: the action is done, no window is shown
  static func quitIfStartedForService() {
    guard Date().timeIntervalSince(launchedAt) < 5, JobQueue.shared.busy.isEmpty else { return }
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
