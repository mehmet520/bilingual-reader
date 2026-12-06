// SelectionHotKey.swift - ⌃⌥⇧T in every app (Settings > General and the first-launch sheet; off by default).
// The Services shortcut reaches only apps that support macOS Services; Chrome lists the service in its Services menu,
// but the key never reaches the app there (measured with the GUI test driver), and Warp or VS Code offer no Services at
// all. While this option is on:
//   - the app registers ⌃⌥⇧T as a global hotkey (Carbon RegisterEventHotKey: no permission needed to register);
//   - a press reads the selection of the app in front (AXSelectedText of the focused element, else ⌘C and the pasteboard,
//     whose previous contents are put back) and makes a reading file with the saved defaults, like the service;
//   - without Device Control and Data Access (Accessibility) it says so and opens that pane; never silently nothing;
//   - the Services entry keeps its menu item but loses its key, so one press does not make two files;
//   - the app stays in the menu bar (an icon) without a window and starts at login (SMAppService).
// Turning it off removes all of this and gives the Services entry its key back.
import AppKit
import SwiftUI
import Carbon.HIToolbox
import ServiceManagement
import os

/// The previous contents of a pasteboard, kept while ⌘C borrows it, then put back
struct PasteboardSnapshot {
  let items: [[(NSPasteboard.PasteboardType, Data)]]
  init(_ pb: NSPasteboard) {
    items = (pb.pasteboardItems ?? []).map { i in i.types.compactMap { t in i.data(forType: t).map { (t, $0) } } }
  }
  func restore(_ pb: NSPasteboard) {
    pb.clearContents()
    let objs = items.map { d -> NSPasteboardItem in let it = NSPasteboardItem(); for (t, v) in d { it.setData(v, forType: t) }; return it }
    if !objs.isEmpty { pb.writeObjects(objs) }
  }
}

/// pbs NSServicesStatus with the selection service's key set (key "" = none); the menu item stays
func servicesStatus(_ status: [String: Any], selectionKey key: String, id: String) -> [String: Any] {
  var s = status
  let k = "\(id) - \(ServiceProvider.menu.text) - makeReadingFileFromSelection"
  var e = s[k] as? [String: Any] ?? ["presentation_modes": ["ContextMenu": true, "ServicesMenu": true, "FinderPreview": true, "TouchBar": true]]
  e["key_equivalent"] = key
  s[k] = e
  return s
}

final class SelectionHotKey: ObservableObject {
  static let shared = SelectionHotKey()
  static let log = Logger(subsystem: AppPaths.appID, category: "hotkey")
  @Published var note = ""                         // a problem the user can fix (key taken, login item not allowed)
  @Published var loginNeedsApproval = false
  private var ref: EventHotKeyRef?
  private var handler: EventHandlerRef?
  private var item: NSStatusItem?
  private var on = false

  func apply(_ enable: Bool) { enable ? self.enable() : disable() }

  func enable() {
    guard !on else { return }
    on = true; note = ""
    var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
    InstallEventHandler(GetApplicationEventTarget(), { _, _, _ in
      DispatchQueue.main.async { SelectionHotKey.shared.pressed() }
      return noErr
    }, 1, &spec, nil, &handler)
    let r = RegisterEventHotKey(UInt32(kVK_ANSI_T), UInt32(controlKey | optionKey | shiftKey),
                                EventHotKeyID(signature: OSType(0x4252_5254), id: 1), GetApplicationEventTarget(), 0, &ref)
    if r != noErr { note = L("⌃ ⌥ ⇧ T is already used by another app; the option can't work until that app gives it up.") }
    setServicesKey(on: false)
    statusIcon(true)
    login(true)
    SelectionHotKey.log.notice("hotkey on: register=\(r, privacy: .public)")
  }

  func disable() {
    guard on else { return }
    on = false; note = ""; loginNeedsApproval = false
    if let ref { UnregisterEventHotKey(ref) }; ref = nil
    if let handler { RemoveEventHandler(handler) }; handler = nil
    setServicesKey(on: true)
    statusIcon(false)
    login(false)
    SelectionHotKey.log.notice("hotkey off")
  }

  /// The option is off: the Services entry has its key and the app is no login item (a crash or another settings file
  /// with the option on could have left them changed)
  func ensureOff() {
    setServicesKey(on: true)
    let s = SMAppService.mainApp
    if s.status == .enabled || s.status == .requiresApproval { try? s.unregister() }
  }

  /// The Services entry: no key while the hotkey is on (else one press makes two files); its old key back when off
  func setServicesKey(on keyOn: Bool) {
    let id = Bundle.main.bundleIdentifier ?? AppPaths.appID, d = UserDefaults.standard
    guard let pbs = UserDefaults(suiteName: "pbs") else { return }
    let status = pbs.dictionary(forKey: "NSServicesStatus") ?? [:]
    let k = "\(id) - \(ServiceProvider.menu.text) - makeReadingFileFromSelection"
    let current = (status[k] as? [String: Any])?["key_equivalent"] as? String ?? ""
    if !keyOn && !current.isEmpty { d.set(current, forKey: "savedSelectionKey") }
    let key = keyOn ? (d.string(forKey: "savedSelectionKey") ?? "^~$t") : ""
    guard key != current else { return }
    pbs.set(servicesStatus(status, selectionKey: key, id: id), forKey: "NSServicesStatus"); pbs.synchronize()
    let u = Process(); u.executableURL = URL(fileURLWithPath: "/System/Library/CoreServices/pbs"); u.arguments = ["-update"]
    try? u.run()
  }

  /// The menu-bar icon: the app runs there without a window while the option is on
  private func statusIcon(_ show: Bool) {
    if !show { if let item { NSStatusBar.system.removeStatusItem(item) }; item = nil; return }
    guard item == nil else { return }
    let i = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    i.button?.image = NSImage(systemSymbolName: "text.book.closed", accessibilityDescription: "Bilingual Reader")
    let m = NSMenu()
    m.addItem(withTitle: L("Make Reading File from Selected Text (⌃ ⌥ ⇧ T)"), action: #selector(menuPress), keyEquivalent: "").target = self
    m.addItem(withTitle: L("Open Bilingual Reader"), action: #selector(menuOpen), keyEquivalent: "").target = self
    m.addItem(.separator())
    m.addItem(withTitle: L("Quit Bilingual Reader"), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "")
    i.menu = m
    item = i
  }
  @objc private func menuPress() { DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { self.pressed() } }   // the menu closes first
  @objc private func menuOpen() { NSApp.setActivationPolicy(.regular); ServiceProvider.openWindow() }

  /// Start at login (SMAppService); a login item macOS has not allowed yet is shown with a button to allow it
  private func login(_ enable: Bool) {
    let s = SMAppService.mainApp
    do {
      if enable { if s.status != .enabled { try s.register() } } else if s.status == .enabled || s.status == .requiresApproval { try s.unregister() }
    } catch { if enable { note = LF("It could not be added to the login items: %@", error.localizedDescription) } }
    loginNeedsApproval = enable && s.status == .requiresApproval
  }

  /// ⌃⌥⇧T: the selection of the app in front becomes a reading file
  func pressed() {
    guard AXIsProcessTrusted() else { askPermission(); return }
    let front = NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? "-"
    let ax = SelectionHotKey.axSelection()
    let text = ax ?? SelectionHotKey.copySelection()
    SelectionHotKey.log.notice("pressed in \(front, privacy: .public): \(ax != nil ? "AXSelectedText" : "copy", privacy: .public), \(text?.count ?? 0) characters")
    guard let t = text, !t.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
      Notifier.shared.say(L("No text selected"), LF("Select text in %@, then press ⌃ ⌥ ⇧ T.", NSWorkspace.shared.frontmostApplication?.localizedName ?? L("the app")))
      return
    }
    let m = ServiceProvider.modelWithDefaults(); m.kind = .text; m.typed = t
    ServiceProvider.runWithoutWindow(m)
  }

  /// The focused element's selected text (Accessibility), or nil
  static func axSelection() -> String? {
    let sys = AXUIElementCreateSystemWide()
    var f: AnyObject?
    guard AXUIElementCopyAttributeValue(sys, kAXFocusedUIElementAttribute as CFString, &f) == .success, let el = f else { return nil }
    var v: AnyObject?
    guard AXUIElementCopyAttributeValue(el as! AXUIElement, kAXSelectedTextAttribute as CFString, &v) == .success else { return nil }
    return (v as? String).flatMap { $0.isEmpty ? nil : $0 }
  }

  /// ⌘C to the app in front, the copied text, and the pasteboard's previous contents back
  static func copySelection() -> String? {
    let pb = NSPasteboard.general, saved = PasteboardSnapshot(pb), before = pb.changeCount
    let src = CGEventSource(stateID: .hidSystemState)
    for down in [true, false] {
      let e = CGEvent(keyboardEventSource: src, virtualKey: CGKeyCode(kVK_ANSI_C), keyDown: down); e?.flags = .maskCommand
      e?.post(tap: .cghidEventTap)
    }
    var copied: String?
    for _ in 0..<30 {                                   // up to 0.75 s for the app to answer ⌘C
      RunLoop.current.run(until: Date().addingTimeInterval(0.025))
      if pb.changeCount != before { copied = pb.string(forType: .string); break }
    }
    if pb.changeCount != before { saved.restore(pb) }
    return copied
  }

  /// No silent failure: without the permission the press says what is missing and opens the pane
  func askPermission() {
    NSApp.activate()
    let a = NSAlert()
    a.messageText = L("To make reading files from any app, Bilingual Reader needs Device Control and Data Access")
    a.informativeText = L("Turn on Bilingual Reader in System Settings > Privacy & Security > Device Control and Data Access, then select the text and press ⌃ ⌥ ⇧ T again.")
    a.addButton(withTitle: L("Open System Settings")); a.addButton(withTitle: L("Cancel"))
    SelectionHotKey.log.notice("pressed without permission")
    if a.runModal() == .alertFirstButtonReturn {
      _ = AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: false] as CFDictionary)
      NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")!)
    }
  }
}


/// The option in Settings > General and in the first-launch sheet
struct GlobalHotkeyRow: View {
  @ObservedObject var s = Store.shared
  @ObservedObject var h = SelectionHotKey.shared
  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Toggle(L("Make reading files from selected text in every app (⌃ ⌥ ⇧ T)"), isOn: Binding(get: { s.globalHotkey },
                                                                                      set: { s.globalHotkey = $0; s.save(); h.apply($0) }))
      Text(L("Needs Device Control and Data Access to read the selection; while on, a small icon stays in the menu bar and the app starts at login."))
        .font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
      Text(L("Without it, ⌃ ⌥ ⇧ T works only in apps that support macOS Services (Safari, TextEdit, Mail…)."))
        .font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
      if !h.note.isEmpty { Warn(h.note) }
      if h.loginNeedsApproval {
        HStack {
          Warn(L("macOS has not allowed it to start at login yet."))
          Button(L("Login Items…")) { SMAppService.openSystemSettingsLoginItems() }
        }
      }
    }
  }
}
