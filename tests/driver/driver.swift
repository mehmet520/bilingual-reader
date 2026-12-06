// driver.swift - BR Test Driver: runs a GUI test scenario for Bilingual Reader in the user's login session and writes a
// JSON result plus screenshots. Keys are posted with CGEvent, menus and buttons are read and pressed through the
// Accessibility API, screenshots come from screencapture. It needs Device Control and Data Access (named Accessibility
// before macOS 27.2) and Screen & System Audio Recording, granted once to
// this helper only (not to Terminal). It never clicks a permission prompt, Gatekeeper's Open Anyway or a password
// dialog: it stops and reports "needs the user".
//
// Usage: open -W -n -a BR-Test-Driver.app --args <scenario.json> <result folder> [--no-prompt]
//        BR-Test-Driver --check <scenario.json>        validates a scenario without running it
//
// Scenario: {"name": "...", "steps": [{"do": "<action>", ...}, ...]}
//   reveal path                 Finder shows and selects the file
//   open path [app]             opens a file (in an app, e.g. com.apple.TextEdit or com.apple.Safari)
//   launch app [env {K: V}]     starts an app (a new instance) with environment variables
//   activate app                brings an app to the front
//   quit app                    asks an app to quit
//   keys combo                  e.g. "ctrl+opt+shift+r", "cmd+a", "cmd+,"; sent only while the app last activated is in front
//   focus app role [title]      gives keyboard focus to the first element with this role (e.g. AXWebArea: Safari's page)
//   servicesMenu app expect []  reads the app's Services menu; every expected name must be there
//   click app title [role]      presses the first button, radio button, tab or menu item with this title
//   setText app text            puts text into the first text area of the app's front window
//   waitWindow app title [timeout]   waits until a window of the app has this title (contains)
//   waitText app text [timeout] waits until the app's front window shows this text somewhere
//   waitFile glob [timeout]     waits until a file matches (* in the last parts)
//   screenshot name             saves <name>.png (the whole screen)
//   sleep seconds               waits
//   trash glob                  moves matching files to the Trash (output the scenario made)
//   write path text             writes a sample file (synthetic text only)
//   closeWindow app title       closes a window with its close button
// A step with "optional": true may fail without ending the scenario.
import AppKit
import ApplicationServices

struct StepResult: Codable { let step: Int; let action: String; let ok: Bool; let detail: String }
struct Result: Codable { var scenario = ""; var ok = false; var needsUser = ""; var permissions: [String: Bool] = [:]; var steps: [StepResult] = [] }

let knownActions: Set<String> = ["reveal", "open", "launch", "activate", "quit", "keys", "servicesMenu", "click", "setText", "focus",
                                 "waitWindow", "waitText", "waitFile", "screenshot", "sleep", "trash", "write", "closeWindow"]
/// Apps that show the dialogs only a person may answer: privacy prompts, Gatekeeper, passwords
let humanOnly = ["com.apple.UserNotificationCenter", "com.apple.coreservices.uiagent", "com.apple.SecurityAgent",
                 "com.apple.accessibility.universalAccessAuthWarn", "com.apple.TCC"]

func loadSteps(_ path: String) throws -> (String, [[String: Any]]) {
  let o = try JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: path))) as? [String: Any] ?? [:]
  let steps = o["steps"] as? [[String: Any]] ?? []
  for (i, s) in steps.enumerated() {
    guard let a = s["do"] as? String, knownActions.contains(a) else { throw NSError(domain: "scenario", code: 1, userInfo: [NSLocalizedDescriptionKey: "step \(i + 1): unknown action \(s["do"] ?? "-")"]) }
  }
  guard !steps.isEmpty else { throw NSError(domain: "scenario", code: 2, userInfo: [NSLocalizedDescriptionKey: "no steps"]) }
  return (o["name"] as? String ?? (path as NSString).lastPathComponent, steps)
}

// MARK: - Accessibility helpers

func app(_ id: String) -> NSRunningApplication? { NSRunningApplication.runningApplications(withBundleIdentifier: id).first }
func ax(_ e: AXUIElement, _ a: String) -> AnyObject? { var v: AnyObject?; AXUIElementCopyAttributeValue(e, a as CFString, &v); return v }
func children(_ e: AXUIElement) -> [AXUIElement] { (ax(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [] }
func title(_ e: AXUIElement) -> String { (ax(e, kAXTitleAttribute) as? String) ?? (ax(e, kAXDescriptionAttribute) as? String) ?? "" }
func role(_ e: AXUIElement) -> String { (ax(e, kAXRoleAttribute) as? String) ?? "" }
func value(_ e: AXUIElement) -> String { (ax(e, kAXValueAttribute) as? String) ?? "" }

/// Breadth-first search below an element
func find(_ root: AXUIElement, depth: Int = 12, _ match: (AXUIElement) -> Bool) -> AXUIElement? {
  var level = [root]
  for _ in 0..<depth {
    var next: [AXUIElement] = []
    for e in level { if match(e) { return e }; next += children(e) }
    if next.isEmpty { return nil }
    level = next
  }
  return nil
}
func allText(_ root: AXUIElement, depth: Int = 14) -> String {
  var out: [String] = [], level = [root]
  for _ in 0..<depth {
    var next: [AXUIElement] = []
    for e in level { let t = title(e), v = value(e); if !t.isEmpty { out.append(t) }; if !v.isEmpty { out.append(v) }; next += children(e) }
    if next.isEmpty { break }
    level = next
  }
  return out.joined(separator: "\n")
}
func appElement(_ id: String) -> AXUIElement? { app(id).map { AXUIElementCreateApplication($0.processIdentifier) } }
func windows(_ id: String) -> [AXUIElement] { appElement(id).flatMap { ax($0, kAXWindowsAttribute) as? [AXUIElement] } ?? [] }

func servicesItems(_ id: String) -> [String] {
  guard let a = appElement(id), let bar = ax(a, kAXMenuBarAttribute) as! AXUIElement?,
        // Services is in the app menu, which is not the first menu bar item (that is the Apple menu): search every menu
        let services = children(bar).lazy.compactMap({ children($0).first }).flatMap({ children($0) })
          .first(where: { ["Services", "Dienste", "Hizmetler"].contains(title($0)) }),
        let sub = children(services).first else { return [] }
  return children(sub).map(title).filter { !$0.isEmpty }
}

// MARK: - Keys

let keyCodes: [String: CGKeyCode] = ["a": 0, "s": 1, "d": 2, "f": 3, "h": 4, "g": 5, "z": 6, "x": 7, "c": 8, "v": 9, "b": 11, "q": 12,
  "w": 13, "e": 14, "r": 15, "y": 16, "t": 17, "o": 31, "u": 32, "i": 34, "p": 35, "l": 37, "j": 38, "k": 40, "n": 45, "m": 46,
  ",": 43, ".": 47, "return": 36, "tab": 48, "space": 49, "escape": 53, "down": 125, "up": 126]
func press(_ combo: String) -> Bool {
  let parts = combo.lowercased().split(separator: "+").map(String.init)
  guard let key = parts.last, let code = keyCodes[key] else { return false }
  var flags: CGEventFlags = []
  for m in parts.dropLast() {
    switch m { case "cmd": flags.insert(.maskCommand); case "ctrl": flags.insert(.maskControl)
    case "opt", "alt": flags.insert(.maskAlternate); case "shift": flags.insert(.maskShift); default: return false }
  }
  let src = CGEventSource(stateID: .hidSystemState)
  for down in [true, false] {
    let e = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: down); e?.flags = flags; e?.post(tap: .cghidEventTap)
    usleep(40_000)
  }
  return true
}

// MARK: - Run

func wait(_ timeout: Double, _ ok: () -> Bool) -> Bool {
  let end = Date().addingTimeInterval(timeout)
  while Date() < end { if ok() { return true }; RunLoop.current.run(until: Date().addingTimeInterval(0.3)) }
  return ok()
}
func glob(_ pattern: String) -> [String] {
  let p = (pattern as NSString).expandingTildeInPath
  var g = glob_t(); defer { globfree(&g) }
  guard Darwin.glob(p, 0, nil, &g) == 0 else { return [] }
  return (0..<Int(g.gl_pathc)).compactMap { g.gl_pathv[$0].flatMap { String(cString: $0) } }
}
func shot(_ dir: String, _ name: String) -> Bool {
  let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture"); p.arguments = ["-x", "\(dir)/\(name).png"]
  try? p.run(); p.waitUntilExit()
  return FileManager.default.fileExists(atPath: "\(dir)/\(name).png")
}
func humanDialog() -> String? {
  for id in humanOnly where !(windows(id).isEmpty) { return id }
  return nil
}

/// The app a scenario brought to the front: keys go only to it. If the user moved to another app meanwhile, the keys
/// would land in the user's own work, so the step fails instead.
var activated = ""

func runStep(_ s: [String: Any], dir: String) -> (Bool, String) {
  let a = s["do"] as! String, id = s["app"] as? String ?? "", t = s["timeout"] as? Double ?? 20
  switch a {
  case "reveal":
    let u = URL(fileURLWithPath: ((s["path"] as? String ?? "") as NSString).expandingTildeInPath)
    NSWorkspace.shared.activateFileViewerSelecting([u]); usleep(800_000)
    return (FileManager.default.fileExists(atPath: u.path), u.path)
  case "open":
    let u = URL(fileURLWithPath: ((s["path"] as? String ?? "") as NSString).expandingTildeInPath)
    if !id.isEmpty, let appURL = NSWorkspace.shared.urlForApplication(withBundleIdentifier: id) {
      let done = DispatchSemaphore(value: 0)
      NSWorkspace.shared.open([u], withApplicationAt: appURL, configuration: NSWorkspace.OpenConfiguration()) { _, _ in done.signal() }
      _ = done.wait(timeout: .now() + 15)
    } else { NSWorkspace.shared.open(u) }
    return (wait(15) { app(id.isEmpty ? "com.apple.finder" : id) != nil }, u.path)
  case "launch":
    guard let appURL = NSWorkspace.shared.urlForApplication(withBundleIdentifier: id) else { return (false, "not installed: \(id)") }
    let c = NSWorkspace.OpenConfiguration(); c.createsNewApplicationInstance = true
    c.environment = (s["env"] as? [String: String]) ?? [:]
    let done = DispatchSemaphore(value: 0)
    NSWorkspace.shared.openApplication(at: appURL, configuration: c) { _, _ in done.signal() }
    _ = done.wait(timeout: .now() + 20)
    return (wait(t) { app(id) != nil }, appURL.path)
  case "activate":
    guard let r = app(id) else { return (false, "not running: \(id)") }
    r.activate(); activated = id
    return (wait(5) { NSWorkspace.shared.frontmostApplication?.bundleIdentifier == id }, "front: \(NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? "-")")
  case "quit":
    app(id)?.terminate()
    return (wait(t) { app(id) == nil }, id)
  case "keys":
    let c = s["combo"] as? String ?? "", front = NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? "-"
    if !activated.isEmpty && front != activated { return (false, "not sent: \(front) is in front, not \(activated)") }
    return (press(c), c)
  case "focus":
    let r = s["role"] as? String ?? "", name = s["title"] as? String
    var hit: AXUIElement?
    _ = wait(t) { hit = windows(id).lazy.compactMap { w in find(w) { role($0) == r && (name == nil || title($0) == name) } }.first; return hit != nil }
    guard let e = hit else { return (false, "no \(r)") }
    return (AXUIElementSetAttributeValue(e, kAXFocusedAttribute as CFString, kCFBooleanTrue) == .success, r)
  case "servicesMenu":
    let items = servicesItems(id), want = s["expect"] as? [String] ?? []
    return (!items.isEmpty && want.allSatisfy(items.contains), items.joined(separator: " | "))
  case "click":
    let name = s["title"] as? String ?? "", roles = (s["role"] as? String).map { [$0] } ?? ["AXButton", "AXRadioButton", "AXTab", "AXMenuItem", "AXCheckBox"]
    var hit: AXUIElement?
    _ = wait(t) { hit = windows(id).lazy.compactMap { w in find(w) { roles.contains(role($0)) && title($0) == name } }.first; return hit != nil }
    guard let e = hit else { return (false, "no \(name)") }
    return (AXUIElementPerformAction(e, kAXPressAction as CFString) == .success, name)
  case "setText":
    guard let w = windows(id).first, let e = find(w, { role($0) == "AXTextArea" }) else { return (false, "no text area") }
    return (AXUIElementSetAttributeValue(e, kAXValueAttribute as CFString, (s["text"] as? String ?? "") as CFString) == .success, "")
  case "waitWindow":
    let name = s["title"] as? String ?? ""
    return (wait(t) { windows(id).contains { title($0).contains(name) } }, windows(id).map(title).joined(separator: " | "))
  case "waitText":
    let text = s["text"] as? String ?? ""
    return (wait(t) { windows(id).contains { allText($0).contains(text) } }, text)
  case "waitFile":
    let g = s["glob"] as? String ?? ""
    return (wait(t) { !glob(g).isEmpty }, glob(g).joined(separator: " | "))
  case "screenshot":
    let n = s["name"] as? String ?? "shot"
    return (shot(dir, n), "\(n).png")
  case "sleep":
    RunLoop.current.run(until: Date().addingTimeInterval(s["seconds"] as? Double ?? 1)); return (true, "")
  case "write":
    let u = URL(fileURLWithPath: ((s["path"] as? String ?? "") as NSString).expandingTildeInPath)
    try? FileManager.default.createDirectory(at: u.deletingLastPathComponent(), withIntermediateDirectories: true)
    return ((try? (s["text"] as? String ?? "").write(to: u, atomically: true, encoding: .utf8)) != nil, u.path)
  case "closeWindow":
    let name = s["title"] as? String ?? ""
    guard let w = windows(id).first(where: { title($0).contains(name) }), let b = ax(w, kAXCloseButtonAttribute) else { return (false, "no window \(name)") }
    return (AXUIElementPerformAction(b as! AXUIElement, kAXPressAction as CFString) == .success, name)
  case "trash":
    let files = glob(s["glob"] as? String ?? "")
    for f in files { try? FileManager.default.trashItem(at: URL(fileURLWithPath: f), resultingItemURL: nil) }
    return (true, files.joined(separator: " | "))
  default: return (false, "unknown action")
  }
}

func writeResult(_ r: Result, _ dir: String) {
  let e = JSONEncoder(); e.outputFormatting = [.prettyPrinted, .sortedKeys]
  try? e.encode(r).write(to: URL(fileURLWithPath: dir + "/result.json"))
}

// MARK: - Main

let args = CommandLine.arguments
if args.count == 3 && args[1] == "--check" {
  do { let (n, s) = try loadSteps(args[2]); print("ok \(n): \(s.count) steps"); exit(0) } catch { print("error \(error.localizedDescription)"); exit(1) }
}
guard args.count >= 3 else { print("usage: BR-Test-Driver <scenario.json> <result folder> [--no-prompt] | --check <scenario.json>"); exit(2) }
let dir = args[2], prompt = !args.contains("--no-prompt")
try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
_ = NSApplication.shared
NSApp.setActivationPolicy(.accessory)
var result = Result()
do {
  let (name, steps) = try loadSteps(args[1]); result.scenario = name
  // Permissions: asked once for this helper; never worked around
  let axOK = AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: prompt] as CFDictionary)
  let screenOK = CGPreflightScreenCaptureAccess()
  result.permissions = ["accessibility": axOK, "screenRecording": screenOK]
  if !(axOK && screenOK) {
    if prompt {
      if !screenOK { _ = CGRequestScreenCaptureAccess() }
      let pane = axOK ? "Privacy_ScreenCapture" : "Privacy_Accessibility"
      NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?\(pane)")!)
    }
    result.needsUser = "Grant BR-Test-Driver in System Settings > Privacy & Security: " + [axOK ? nil : "Device Control and Data Access", screenOK ? nil : "Screen & System Audio Recording"]
      .compactMap { $0 }.joined(separator: " and ") + " (switch it on), then run the scenario again."
    writeResult(result, dir); exit(3)
  }
  // Someone is using the Mac: keys and clicks would mix with theirs. Wait up to 2 minutes for 10 s without input.
  let idle = { CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: CGEventType(rawValue: ~0)!) }
  if !wait(120, { idle() >= 10 }) {
    result.needsUser = "The Mac is in use (keyboard or mouse input in the last 10 s for 2 minutes); run the scenario when nobody is working on it."
    writeResult(result, dir); exit(3)
  }
  for (i, s) in steps.enumerated() {
    let (ok, detail) = runStep(s, dir: dir)
    result.steps.append(StepResult(step: i + 1, action: s["do"] as! String, ok: ok, detail: detail))
    if let who = humanDialog() {
      _ = shot(dir, "needs-user"); result.needsUser = "A dialog only a person may answer is open (\(who)); see needs-user.png"
      break
    }
    if !ok && (s["optional"] as? Bool) != true { _ = shot(dir, "failed-step-\(i + 1)"); break }
  }
  result.ok = result.needsUser.isEmpty && result.steps.count == steps.count && result.steps.allSatisfy { $0.ok || (steps[$0.step - 1]["optional"] as? Bool) == true }
} catch {
  result.needsUser = ""; result.steps = [StepResult(step: 0, action: "parse", ok: false, detail: error.localizedDescription)]
}
writeResult(result, dir)
exit(result.ok ? 0 : 1)
