// App.swift - Bilingual Reader (Bilingual-Reader.app): one main window + Settings scene.
// Launch arguments: --front <bundle id> (set by the ⌃⌥⌘R quick action: the app that was in front; Finder -> its
// selection becomes the source) and file paths. Files dropped on the Dock icon arrive through the app delegate.
import SwiftUI

final class AppDelegate: NSObject, NSApplicationDelegate {
  static var model: Model?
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
          if let i = a.firstIndex(of: "--front"), i + 1 < a.count, a[i + 1] == "com.apple.finder" { model.takeFinderSelection() }
          let paths = a.dropFirst().filter { $0.hasPrefix("/") && FileManager.default.fileExists(atPath: $0) }
          if !paths.isEmpty { model.files = paths.map { URL(fileURLWithPath: $0) }; model.kind = .file }
        }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
          VoiceCatalog.shared.load()   // a voice downloaded in System Settings shows up when the user comes back
        }
    }
    .windowResizability(.contentMinSize)
    .commands { CommandGroup(replacing: .newItem) {} }
    Settings { SettingsView() }
  }
}
