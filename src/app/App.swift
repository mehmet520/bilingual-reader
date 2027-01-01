// App.swift - Bilingual Reader (Bilingual-Reader.app): the main window and the Settings scene (Components is one of its tabs).
// The shortcuts are the app's own Services (Services.swift). Launch arguments: file paths. Files dropped on the Dock icon
// arrive through the app delegate.
import SwiftUI

final class AppDelegate: NSObject, NSApplicationDelegate {
  static var model: Model?
  static var pendingFinder = false              // "Open Bilingual Reader" came from Finder before the window was there
  static var pendingRetranslate: RetranslateRequest?   // bilingual-reader://retranslate came before the window was there
  static var pendingCards: WordCardsRequest?           // bilingual-reader://cards came before the window was there
  static var pendingNote: String?                // ⌃⌥⌘R in another app with nothing selected, before the window was there
  static var pendingOpen: URL?                   // bilingual-reader://open?file=… came before the window was there
  static var pendingText: String?                // ⌃⌥⌘R in another app: its selection, before the window was there
  static var pendingPage: BrowserPage?           // ⌃⌥⌘R in a browser with nothing selected: its front tab
  static let services = ServiceProvider()
  static var openMain: (() -> Void)?             // opens the main window again (set by the window's view)
  static var launchedAtLogin = false             // started as a login item (the ⌃⌥⇧T option): no window
  func applicationWillFinishLaunching(_ n: Notification) {
    // the app in front before this one became active: "Open Bilingual Reader" from Finder needs it when it starts the app
    let me = Bundle.main.bundleIdentifier
    if let f = NSWorkspace.shared.frontmostApplication?.bundleIdentifier, f != me { ServiceProvider.previousApp = f }
    NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main) { n in
      let a = n.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication
      if let id = a?.bundleIdentifier, id != me { ServiceProvider.previousApp = id }
    }
    Notifier.shared.setUp()
    let e = NSAppleEventManager.shared().currentAppleEvent
    AppDelegate.launchedAtLogin = e?.eventID == AEEventID(kAEOpenApplication)
      && e?.paramDescriptor(forKeyword: AEKeyword(keyAEPropData))?.enumCodeValue == OSType(keyAELaunchedAsLogInItem)
  }
  func applicationDidFinishLaunching(_ n: Notification) {
    _ = ServiceProvider.launchedAt
    Store.shared.makeBRFolderOncePerVersion()      // the default output folder: at the first launch of each version (install, update)
    NSApp.servicesProvider = AppDelegate.services
    JobQueue.shared.onReady = { Store.shared.addRecent($0.worker.results) }
    _ = AppUpdater.shared                          // Sparkle's daily check starts with the app
    NSUpdateDynamicServices()
    ServiceProvider.registerDefaultKeys()
    if !Store.shared.globalHotkey { SelectionHotKey.shared.ensureOff() }   // what a crash with the option on left behind
    if Store.shared.globalHotkey {
      SelectionHotKey.shared.enable()
      if AppDelegate.launchedAtLogin {               // at login only the menu-bar icon: the window is closed again
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
          NSApp.windows.filter { $0.identifier?.rawValue.hasPrefix("main") == true }.forEach { $0.close() }
          NSApp.setActivationPolicy(.accessory)
        }
      }
    }
    // With the ⌃⌥⇧T option the app stays in the menu bar when its window closes, and shows in the Dock while it is open
    NotificationCenter.default.addObserver(forName: NSWindow.willCloseNotification, object: nil, queue: .main) { n in
      guard Store.shared.globalHotkey, (n.object as? NSWindow)?.identifier?.rawValue.hasPrefix("main") == true else { return }
      NSApp.setActivationPolicy(.accessory)
    }
    NotificationCenter.default.addObserver(forName: NSWindow.didBecomeKeyNotification, object: nil, queue: .main) { n in
      if (n.object as? NSWindow)?.identifier?.rawValue.hasPrefix("main") == true { NSApp.setActivationPolicy(.regular); JobQueue.shared.removeNotices() }
    }
  }
  /// A path from an address of this app (any web page can open one): only an HTML file that exists
  static func readingFile(_ path: String?) -> URL? {
    guard let path, ["html", "htm"].contains((path as NSString).pathExtension.lowercased()) else { return nil }
    var folder: ObjCBool = false
    guard FileManager.default.fileExists(atPath: path, isDirectory: &folder), !folder.boolValue else { return nil }
    return URL(fileURLWithPath: path)
  }
  /// bilingual-reader://open?file=<path of a reading file that exists> -> the file
  static func openFile(_ u: URL) -> URL? {
    guard u.scheme == "bilingual-reader", u.host == "open",
          let q = URLComponents(url: u, resolvingAgainstBaseURL: false)?.queryItems else { return nil }
    return readingFile(q.first { $0.name == "file" }?.value)
  }
  func application(_ sender: NSApplication, open urls: [URL]) {
    // bilingual-reader://finished?d=…: a job run from the command line ended; its row goes to the job list
    // bilingual-reader://retranslate?file=…&paras=…, check?file=…&keys=…, edit?file=…&edits=…: the page's Retranslate,
    // Check and Apply in Bilingual Reader; the window shows the sheet (Retranslate.swift)
    // bilingual-reader://open?file=…: the page's ⋯ More > Open in Bilingual Reader; the file becomes the source
    for u in urls where u.scheme == "bilingual-reader" {
      if let url = AppDelegate.openFile(u) {
        // the page's ⋯ More > Open in Bilingual Reader: this reading file as the source, its settings in the window
        ServiceProvider.openWindow()
        if let m = AppDelegate.model { m.files = [url]; m.kind = .file } else { AppDelegate.pendingOpen = url }
      } else if let c = WordCardsRequest.from(u) {
        // the page's ⋯ More > Word Cards > Add to Word Cards in Bilingual Reader
        ServiceProvider.openWindow()
        if let m = AppDelegate.model { m.cards = c } else { AppDelegate.pendingCards = c }
      } else if let r = RetranslateRequest.from(u) {
        ServiceProvider.openWindow()
        if let m = AppDelegate.model { m.retranslate = r } else { AppDelegate.pendingRetranslate = r }
      } else { ServiceProvider.showFinished(u) }
    }
    guard let m = AppDelegate.model, urls.contains(where: { $0.isFileURL }) else { return }
    m.files = urls.filter { $0.isFileURL }; m.kind = .file
  }
  /// Quit (also Restart Now) while a reading file is being made: Keep Working or Stop and Quit; never a silent loss
  func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
    let q = JobQueue.shared
    guard !q.busy.isEmpty else { return .terminateNow }
    let a = NSAlert()
    a.messageText = L("A reading file is being made")
    a.informativeText = q.busy.count == 1 ? LF("%@ is not finished yet.", q.busy[0].label)
                                          : LF("%d jobs are running or waiting.", q.busy.count)
    a.addButton(withTitle: L("Keep Working")); a.addButton(withTitle: L("Stop and Quit"))
    guard a.runModal() == .alertSecondButtonReturn else { return .terminateCancel }
    q.stopAll()
    // the processes end and clean up (temporary files) before the app goes; at most 10 s
    let end = Date().addingTimeInterval(10)
    func wait() {
      if q.jobs.allSatisfy({ !$0.state.active }) || Date() > end { NSApp.reply(toApplicationShouldTerminate: true); return }
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { wait() }
    }
    wait()
    return .terminateLater
  }
  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { !Store.shared.globalHotkey }
}

@main
struct ReadingFileApp: App {
  @NSApplicationDelegateAdaptor(AppDelegate.self) var delegate
  @StateObject private var model = Model()
  @StateObject private var worker = Worker()
  @StateObject private var lang = UILang.shared  // Settings > Languages > Display language: everything drawn again at once

  var body: some Scene {
    Window("Bilingual Reader", id: "main") {
      MainView(m: model, w: worker)
        .id(lang.version)
        .onAppear {
          AppDelegate.model = model
          model.followOrder()
          VoiceCatalog.shared.load()
          let a = CommandLine.arguments
          if AppDelegate.pendingFinder { AppDelegate.pendingFinder = false; model.takeFinderSelection() }
          if let r = AppDelegate.pendingRetranslate { AppDelegate.pendingRetranslate = nil; model.retranslate = r }
          if let c = AppDelegate.pendingCards { AppDelegate.pendingCards = nil; model.cards = c }
          if let n = AppDelegate.pendingNote { AppDelegate.pendingNote = nil; model.selectionNote = n }
          if let u = AppDelegate.pendingOpen { AppDelegate.pendingOpen = nil; model.files = [u]; model.kind = .file }
          if let t = AppDelegate.pendingText { AppDelegate.pendingText = nil; model.takeText(t) }
          if let p = AppDelegate.pendingPage { AppDelegate.pendingPage = nil; model.takeBrowserPage(p) }
          let paths = a.dropFirst().filter { $0.hasPrefix("/") && FileManager.default.fileExists(atPath: $0) }
          if !paths.isEmpty { model.files = paths.map { URL(fileURLWithPath: $0) }; model.kind = .file }
        }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
          VoiceCatalog.shared.load()   // a voice downloaded in System Settings shows up when the user comes back
        }
    }
    .windowResizability(.contentMinSize)
    .defaultSize(width: 720, height: 760)
    .commands {
      CommandGroup(replacing: .newItem) {}
      CommandGroup(after: .appInfo) {
        Button(L("Check for Updates…")) { AppUpdater.shared.check() }.disabled(!AppUpdater.shared.available)
      }
    }
    Settings { SettingsView().id(lang.version) }
      .windowResizability(.contentMinSize)
  }
}
