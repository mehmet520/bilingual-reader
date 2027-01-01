// ShortcutsTab.swift - Settings > Shortcuts: each shortcut with its keys and state.
import AppKit
import SwiftUI

/// Settings > Shortcuts: the option for selected text in every app, and every shortcut with its state, Change… and a
/// conflict with another service (Components lists only programs)
struct ShortcutsTab: View {
  var body: some View {
    Form {
      Section { GlobalHotkeyRow() }
      Section { ShortcutsBox() }
    }
    .formStyle(.grouped)
  }
}

/// Components > Shortcuts: each shortcut on its own row with its state; Turn On for one that is off; when another service
/// has the same key, its name, the problem and the way out, and only then Keyboard Shortcuts…
struct ShortcutsBox: View {
  @State private var rows: [ShortcutState] = []
  @State private var recording: String?            // the shortcut whose new key is being pressed
  @State private var monitor: Any?
  /// Change…: the next key press with Control, Option or Command becomes the shortcut's key; a conflict shows at once
  @State private var changeError = ""
  func record(_ id: String, hotkey: Bool = false) {
    stopRecording(); recording = id; changeError = ""
    monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { e in
      if e.keyCode == 53 { stopRecording(); return nil }          // Esc
      guard let k = ShortcutState.keyString(e) else { NSSound.beep(); return nil }
      // "every app": the app's own global hotkey is registered again; else the Services key in NSServicesStatus
      if hotkey { changeError = SelectionHotKey.shared.change(to: k) ?? "" } else { ShortcutState.setKey(id, k) }
      stopRecording(); load()
      return nil
    }
  }
  func stopRecording() { if let m = monitor { NSEvent.removeMonitor(m) }; monitor = nil; recording = nil }
  static var frozen: [ShortcutState]?             // the off-screen renderer sets the rows itself
  func load() {
    if let f = ShortcutsBox.frozen { rows = f; return }
    rows = ShortcutState.read(UserDefaults(suiteName: "pbs")?.dictionary(forKey: "NSServicesStatus") ?? [:],
                              id: Bundle.main.bundleIdentifier ?? AppPaths.appID, hotkey: Store.shared.globalHotkey)
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(L("Shortcuts")).fontWeight(.semibold)
      ForEach(rows) { r in
        VStack(alignment: .leading, spacing: 3) {
          state(r)
          if !r.others.isEmpty {
            Warn(LF("Another service, %@, uses %@. Open Keyboard Shortcuts… > Services and turn one of them off or give it another key.",
                    r.others.joined(separator: ", "), ShortcutState.symbols(r.key)))
          }
        }
      }
      if !changeError.isEmpty { Warn(changeError) }
      if rows.contains(where: { !$0.others.isEmpty }) {
        Button(L("Keyboard Shortcuts…")) { NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.Keyboard-Settings.extension")!) }
          .help(L("Opens System Settings > Keyboard; the Services shortcuts are under Keyboard Shortcuts"))
      }
    }
    .onAppear { load() }
    .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in load() }
  }

  /// Its keys, what it does, on or off, and Change… or Turn On
  @ViewBuilder private func state(_ r: ShortcutState) -> some View {
    HStack(alignment: .firstTextBaseline) {
      Text(ShortcutState.symbols(r.key)).font(.callout.monospaced()).frame(width: 90, alignment: .leading)
      Text(r.title).font(.callout)
      Spacer()
      if recording == r.id {
        Text(L("Press the new keys (Esc cancels)")).foregroundStyle(Color.infoBlue).font(.callout)
      } else if r.on {
        Label(r.viaHotkey ? L("On (in every app)") : L("On"), systemImage: "checkmark").foregroundStyle(Color.okGreen).font(.callout)
        Button(L("Change…")) { record(r.id, hotkey: r.viaHotkey) }.controlSize(.small).help(L("Records a new key combination for this shortcut"))
      } else {
        WarnLabel(L("Off"), symbol: "exclamationmark.circle").font(.callout)
        Button(L("Turn On")) { ShortcutState.turnOn(r); load() }.controlSize(.small)
          .help(L("Gives the service its key again in the Services settings"))
      }
    }
  }
}

/// One shortcut (a Services key of the app) and its state in the Services settings (pbs NSServicesStatus)
struct ShortcutState: Identifiable {
  let id: String                 // the service's selector
  let title: String              // what it does
  let key: String                // e.g. "^~$r"
  let on: Bool
  let viaHotkey: Bool            // ⌃⌥⇧T with the option "in every app": the global hotkey has the key, not the service
  let others: [String]           // other services in NSServicesStatus with the same key (their menu names)

  /// Two key strings name the same keys ("@~^r" and "^~@r": the modifiers in any order)
  static func same(_ a: String, _ b: String) -> Bool {
    let n = { (k: String) in k.isEmpty ? "" : String(k.dropLast().sorted()) + k.suffix(1).lowercased() }
    return !a.isEmpty && n(a) == n(b)
  }
  /// "^~$r" -> "⌃ ⌥ ⇧ R"
  static func symbols(_ k: String) -> String {
    guard let key = k.last else { return "" }
    let mods = [("^", "⌃"), ("~", "⌥"), ("$", "⇧"), ("@", "⌘")].filter { k.dropLast().contains($0.0) }.map(\.1)   // macOS order
    return (mods + [String(key).uppercased()]).joined(separator: " ")
  }

  /// The states from NSServicesStatus: on = the entry has its key; others = entries of other services with that key.
  /// Shortcuts that other apps define in their own menus are not in this list and can't be seen.
  static func read(_ status: [String: Any], id: String, hotkey: Bool, hotkeyKey: String = Store.shared.hotkeyKey) -> [ShortcutState] {
    let titles = ["makeReadingFile": L("A reading file from the files selected in Finder"),
                  "makeReadingFileFromSelection": L("A reading file from the selected text"), "openBilingualReader": L("Opens this window")]
    return ServiceProvider.keys.map { (title, message, standard) in
      let mine = (status["\(id) - \(title) - \(message)"] as? [String: Any])?["key_equivalent"] as? String ?? ""
      let via = hotkey && message == "makeReadingFileFromSelection"
      // the global hotkey's own key in "every app" mode; else the Services key the user gave it (Change…) or the app's own
      let key = via ? hotkeyKey : (mine.isEmpty ? standard : mine)
      let others = status.compactMap { (k, v) -> String? in
        guard !k.hasPrefix(id + " - ") || (via && !k.hasSuffix(" - " + message)),
              let o = (v as? [String: Any])?["key_equivalent"] as? String, same(o, key) else { return nil }
        let parts = k.components(separatedBy: " - ")
        return parts.count >= 3 ? parts[1...(parts.count - 2)].joined(separator: " - ") : k
      }.sorted()
      return ShortcutState(id: message, title: titles[message] ?? title, key: key, on: !mine.isEmpty || via, viaHotkey: via, others: others)
    }
  }

  /// Turn On: the service's entry gets its key again (as at first launch), then pbs reads the services again
  static func turnOn(_ s: ShortcutState) {
    setKey(s.id, ServiceProvider.keys.first(where: { $0.1 == s.id })?.2 ?? "")
  }

  /// A key pressed in the recorder (Change…) as a Services key: "^~$r". At least Control, Option or Command.
  static func keyString(_ e: NSEvent) -> String? {
    let f = e.modifierFlags.intersection(.deviceIndependentFlagsMask)
    guard !f.intersection([.control, .option, .command]).isEmpty,
          let ch = e.charactersIgnoringModifiers?.lowercased().first, ch.isLetter || ch.isNumber else { return nil }
    return (f.contains(.control) ? "^" : "") + (f.contains(.option) ? "~" : "") + (f.contains(.shift) ? "$" : "") + (f.contains(.command) ? "@" : "") + String(ch)
  }

  /// Writes a service's key into NSServicesStatus and lets pbs read it (Turn On, Change…)
  static func setKey(_ selector: String, _ key: String) {
    let id = Bundle.main.bundleIdentifier ?? AppPaths.appID
    guard let pbs = UserDefaults(suiteName: "pbs"), let (title, message, _) = ServiceProvider.keys.first(where: { $0.1 == selector }) else { return }
    var status = pbs.dictionary(forKey: "NSServicesStatus") ?? [:]
    let k = "\(id) - \(title) - \(message)"
    var e = status[k] as? [String: Any] ?? ["presentation_modes": ["ContextMenu": true, "ServicesMenu": true, "FinderPreview": true, "TouchBar": true]]
    e["key_equivalent"] = key
    status[k] = e
    pbs.set(status, forKey: "NSServicesStatus"); pbs.synchronize()
    for a in ["-update", "-flush"] {
      let u = Process(); u.executableURL = URL(fileURLWithPath: "/System/Library/CoreServices/pbs"); u.arguments = [a]
      try? u.run(); u.waitUntilExit()
    }
  }
}
