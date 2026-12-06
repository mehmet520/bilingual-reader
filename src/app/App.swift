// App.swift - Bilingual Reader (Bilingual-Reader.app): the main window and the Settings scene (Components is one of its tabs).
// The shortcuts are the app's own Services (Services.swift). Launch arguments: file paths. Files dropped on the Dock icon
// arrive through the app delegate.
import SwiftUI

final class AppDelegate: NSObject, NSApplicationDelegate {
  static var model: Model?
  static var pendingFinder = false              // "Open Bilingual Reader" came from Finder before the window was there
  static let services = ServiceProvider()
  static var openMain: (() -> Void)?             // opens the main window again (set by the window's view)
  func applicationWillFinishLaunching(_ n: Notification) {
    // the app in front before this one became active: "Open Bilingual Reader" from Finder needs it when it starts the app
    let me = Bundle.main.bundleIdentifier
    if let f = NSWorkspace.shared.frontmostApplication?.bundleIdentifier, f != me { ServiceProvider.previousApp = f }
    NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main) { n in
      let a = n.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication
      if let id = a?.bundleIdentifier, id != me { ServiceProvider.previousApp = id }
    }
    Notifier.shared.setUp()
  }
  func applicationDidFinishLaunching(_ n: Notification) {
    _ = ServiceProvider.launchedAt
    NSApp.servicesProvider = AppDelegate.services
    NSUpdateDynamicServices()
    ServiceProvider.registerDefaultKeys()
  }
  func application(_ sender: NSApplication, open urls: [URL]) {
    guard let m = AppDelegate.model else { return }
    m.files = urls.filter { $0.isFileURL }; m.kind = .file
  }
  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

@main
struct ReadingFileApp: App {
  @NSApplicationDelegateAdaptor(AppDelegate.self) var delegate
  @StateObject private var model = Model()
  @StateObject private var worker = Worker()

  var body: some Scene {
    Window("Bilingual Reader", id: "main") {
      MainView(m: model, w: worker)
        .onAppear {
          AppDelegate.model = model
          VoiceCatalog.shared.load()
          let a = CommandLine.arguments
          if AppDelegate.pendingFinder { AppDelegate.pendingFinder = false; model.takeFinderSelection() }
          let paths = a.dropFirst().filter { $0.hasPrefix("/") && FileManager.default.fileExists(atPath: $0) }
          if !paths.isEmpty { model.files = paths.map { URL(fileURLWithPath: $0) }; model.kind = .file }
        }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
          VoiceCatalog.shared.load()   // a voice downloaded in System Settings shows up when the user comes back
        }
    }
    .windowResizability(.contentMinSize)
    .defaultSize(width: 720, height: 760)
    .commands { CommandGroup(replacing: .newItem) {} }
    Settings { SettingsView() }
      .windowResizability(.contentMinSize)
  }
}
