// Services.swift - the app's own macOS Services (Info.plist NSServices, written by build_app.sh; menu names in the
// interface language from ServicesMenu.strings). They replace the Automator workflows of the first version.
//   Make Bilingual Reading File                 files from Finder, no window, the saved defaults   ⌃⌥⇧R
//   Make Bilingual Reading File from Selection  selected text in any app, no window, the defaults  ⌃⌥⇧T
//   Open Bilingual Reader                       no input, any app: the window; Finder's selection    ⌃⌥⌘R
// Services in Info.plist can only carry Command (and Shift) keys, so the app writes its default keys into the user's
// Services settings (defaults domain pbs, NSServicesStatus) once; a key the user changed in System Settings stays.
import AppKit

final class ServiceProvider: NSObject {
  static let launchedAt = Date()
  static let menu = (file: "Make Bilingual Reading File", text: "Make Bilingual Reading File from Selection", window: "Open Bilingual Reader")
  static let keys = [("Make Bilingual Reading File", "makeReadingFile", "^~$r"),
                     ("Make Bilingual Reading File from Selection", "makeReadingFileFromSelection", "^~$t"),
                     ("Open Bilingual Reader", "openBilingualReader", "@~^r")]

  @objc func makeReadingFile(_ pb: NSPasteboard, userData: String?, error: AutoreleasingUnsafeMutablePointer<NSString?>) {
    let urls = (pb.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL]) ?? []
    guard !urls.isEmpty else { return }
    let m = ServiceProvider.modelWithDefaults(); m.files = urls; m.kind = .file
    ServiceProvider.runWithoutWindow(m)
  }

  @objc func makeReadingFileFromSelection(_ pb: NSPasteboard, userData: String?, error: AutoreleasingUnsafeMutablePointer<NSString?>) {
    guard let s = pb.string(forType: .string), !s.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
    let m = ServiceProvider.modelWithDefaults(); m.kind = .text; m.typed = s
    ServiceProvider.runWithoutWindow(m)
  }

  @objc func openBilingualReader(_ pb: NSPasteboard, userData: String?, error: AutoreleasingUnsafeMutablePointer<NSString?>) {
    let fromFinder = NSWorkspace.shared.frontmostApplication?.bundleIdentifier == "com.apple.finder"
    NSApp.activate()
    NSApp.windows.first { $0.identifier?.rawValue.hasPrefix("main") == true || $0.title == "Bilingual Reader" }?.makeKeyAndOrderFront(nil)
    // Finder's selection becomes the source (macOS asks once for Automation permission); the window may not be there yet
    if fromFinder { if let m = AppDelegate.model { m.takeFinderSelection() } else { AppDelegate.pendingFinder = true } }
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
  static func runWithoutWindow(_ m: Model) {
    guard let (py, args) = m.command() else { return }
    let p = Process(); p.executableURL = URL(fileURLWithPath: py); p.arguments = args
    var env = ProcessInfo.processInfo.environment
    env["PYTHONDONTWRITEBYTECODE"] = "1"; env.removeValue(forKey: "OKUMA_SESSIZ")
    p.environment = env; p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
    try? p.run()
    if Date().timeIntervalSince(launchedAt) < 5 {                // started for this service: no window, quit again
      NSApp.windows.forEach { $0.orderOut(nil) }
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { NSApp.terminate(nil) }
    }
  }

  /// The default keys, written once into the user's Services settings; then pbs reads the services again.
  static func registerDefaultKeys() {
    let id = Bundle.main.bundleIdentifier ?? "com.myilm.okumadosyasi"
    guard let pbs = UserDefaults(suiteName: "pbs") else { return }
    var status = pbs.dictionary(forKey: "NSServicesStatus") ?? [:]
    var changed = false
    for (title, message, key) in keys {
      let k = "\(id) - \(title) - \(message)"
      if status[k] == nil {
        status[k] = ["key_equivalent": key, "presentation_modes": ["ContextMenu": true, "ServicesMenu": true, "FinderPreview": true, "TouchBar": true]]
        changed = true
      }
    }
    guard changed else { return }
    pbs.set(status, forKey: "NSServicesStatus"); pbs.synchronize()
    let u = Process(); u.executableURL = URL(fileURLWithPath: "/System/Library/CoreServices/pbs"); u.arguments = ["-update"]
    try? u.run()
  }
}
