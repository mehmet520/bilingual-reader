import AppKit

/// The front tab of the browser in front, read with the user's own session (browser_page.py): ⌃⌥⌘R or ⌃⌥⇧T with nothing
/// selected in Safari, Edge or Chrome. Only the front tab is read; the browser is not changed.
struct BrowserPage: Equatable {
  let browser: String                            // the browser's name, for the window's line
  let url: String
  let title: String
  let file: String                               // the page's HTML in a temporary file; the worker moves it to the Trash

  static let names = ["com.apple.Safari": "Safari", "com.microsoft.edgemac": "Microsoft Edge", "com.google.Chrome": "Google Chrome"]
  static func isBrowser(_ id: String?) -> Bool { id.map { names[$0] != nil } ?? false }

  /// The page, or an error code (permission, javascript, empty, failed, unsupported) with its detail
  static func read(_ bundle: String) -> Result<BrowserPage, BrowserError> {
    let out = FileManager.default.temporaryDirectory.appendingPathComponent("okuma-page-\(UUID().uuidString).html")
    let p = Process(); let o = Pipe(); p.standardOutput = o; p.standardError = Pipe()
    p.executableURL = URL(fileURLWithPath: Store.shared.workerPython)
    p.arguments = ["-B", (Store.shared.workerScript as NSString).deletingLastPathComponent + "/browser_page.py", bundle, out.path]
    guard (try? p.run()) != nil else { return .failure(BrowserError(code: "failed", detail: "python")) }
    let d = o.fileHandleForReading.readDataToEndOfFile(); p.waitUntilExit()
    let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: String] ?? ["error": "failed"]
    if let e = j["error"] { return .failure(BrowserError(code: e, detail: j["detail"] ?? "")) }
    return .success(BrowserPage(browser: names[bundle] ?? bundle, url: j["url"] ?? "", title: j["title"] ?? "", file: out.path))
  }

  /// What went wrong, with the steps to fix it (an alert: the shortcut may have been pressed without the window)
  static func explain(_ e: BrowserError, bundle: String) {
    let name = names[bundle] ?? bundle
    let a = NSAlert()
    switch e.code {
    case "permission":
      a.messageText = LF("Bilingual Reader may not read the page in %@", name)
      a.informativeText = LF("Allow it in System Settings > Privacy & Security > Automation: under Bilingual Reader, switch on %@. Then press the shortcut again.", name)
      a.addButton(withTitle: L("Open System Settings")); a.addButton(withTitle: L("Cancel"))
    case "javascript":
      a.messageText = LF("%@ does not let apps read its pages yet", name)
      a.informativeText = LF("In %@, choose View > Developer > Allow JavaScript from Apple Events. Then press the shortcut again. Only the front tab is read.", name)
    default:
      a.messageText = LF("The page in %@ could not be read", name)
      a.informativeText = L("Select the text you want in the browser and press the shortcut again.") + (e.detail.isEmpty ? "" : "\n\n" + e.detail)
    }
    NSApp.activate()
    if a.runModal() == .alertFirstButtonReturn && e.code == "permission",
       let u = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation") { NSWorkspace.shared.open(u) }
  }
}

struct BrowserError: Error, Equatable { let code: String; let detail: String }
