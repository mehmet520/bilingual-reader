// SelectionHotKey.swift - ⌃⌥⇧T in every app (Settings > Shortcuts and the first-launch sheet; off by default).
// The Services shortcut reaches only apps that support macOS Services; Chrome lists the service in its Services menu,
// but the key never reaches the app there (measured with the GUI test driver), and Warp or VS Code offer no Services at
// all. While this option is on:
//   - the app registers ⌃⌥⇧T as a global hotkey (Carbon RegisterEventHotKey: no permission needed to register);
//   - a press reads the selection of the app in front (AXSelectedText of a focused text field or area, else ⌘C and the pasteboard,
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
  /// The permission's name in System Settings > Privacy & Security: Apple has changed it twice. macOS 26: Accessibility; 27.0 to 27.2: Device Control and Data
  /// Access; from 27.3 on that is two settings (support.apple.com/149699), and Apple does not say which of them lists an app that only reads the selection
  static func permission(_ v: OperatingSystemVersion) -> String {
    if v.majorVersion < 27 { return L("Accessibility") }
    return v.majorVersion == 27 && v.minorVersion < 3 ? L("Device Control and Data Access") : L("Accessibility or System & App Protection Override")
  }
  static var permission: String { permission(ProcessInfo.processInfo.operatingSystemVersion) }
  /// That permission, read again on every activation and while the option is shown (never cached:
  /// the user switches it in System Settings while the app runs)
  @Published var trusted = AXIsProcessTrusted()
  func refreshTrust() { let t = AXIsProcessTrusted(); if t != trusted { trusted = t } }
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
    let r = register(Store.shared.hotkeyKey)
    if r != noErr { note = LF("%@ is already used by another app; the option can't work until that app gives it up or you choose another key (Settings > Shortcuts > Change…).", ShortcutState.symbols(Store.shared.hotkeyKey)) }
    setServicesKey(on: false)
    statusIcon(true)
    login(true)
    SelectionHotKey.log.notice("hotkey on: register=\(r, privacy: .public)")
  }

  /// "^~$t" -> the Carbon key code and modifiers (letters and digits)
  static func carbon(_ key: String) -> (code: UInt32, mods: UInt32)? {
    let codes: [Character: Int] = ["a": kVK_ANSI_A, "b": kVK_ANSI_B, "c": kVK_ANSI_C, "d": kVK_ANSI_D, "e": kVK_ANSI_E, "f": kVK_ANSI_F,
      "g": kVK_ANSI_G, "h": kVK_ANSI_H, "i": kVK_ANSI_I, "j": kVK_ANSI_J, "k": kVK_ANSI_K, "l": kVK_ANSI_L, "m": kVK_ANSI_M, "n": kVK_ANSI_N,
      "o": kVK_ANSI_O, "p": kVK_ANSI_P, "q": kVK_ANSI_Q, "r": kVK_ANSI_R, "s": kVK_ANSI_S, "t": kVK_ANSI_T, "u": kVK_ANSI_U, "v": kVK_ANSI_V,
      "w": kVK_ANSI_W, "x": kVK_ANSI_X, "y": kVK_ANSI_Y, "z": kVK_ANSI_Z, "0": kVK_ANSI_0, "1": kVK_ANSI_1, "2": kVK_ANSI_2, "3": kVK_ANSI_3,
      "4": kVK_ANSI_4, "5": kVK_ANSI_5, "6": kVK_ANSI_6, "7": kVK_ANSI_7, "8": kVK_ANSI_8, "9": kVK_ANSI_9]
    guard let ch = key.last, let code = codes[Character(ch.lowercased())] else { return nil }
    let m = key.dropLast()
    let mods = (m.contains("^") ? controlKey : 0) | (m.contains("~") ? optionKey : 0) | (m.contains("$") ? shiftKey : 0) | (m.contains("@") ? cmdKey : 0)
    return (UInt32(code), UInt32(mods))
  }

  private func register(_ key: String) -> OSStatus {
    guard let c = SelectionHotKey.carbon(key) else { return OSStatus(paramErr) }
    return RegisterEventHotKey(c.code, c.mods, EventHotKeyID(signature: OSType(0x4252_5254), id: 1), GetApplicationEventTarget(), 0, &ref)
  }

  /// Change… on the ⌃⌥⇧T row in "every app" mode: the new key is registered at once; if another app holds it the old key
  /// stays and the reason comes back
  func change(to key: String) -> String? {
    guard on else { Store.shared.hotkeyKey = key; Store.shared.save(); return nil }
    let old = Store.shared.hotkeyKey
    if let r = ref { UnregisterEventHotKey(r) }; ref = nil
    if register(key) != noErr {
      _ = register(old)
      return LF("%@ is already used by another app; the shortcut stays %@.", ShortcutState.symbols(key), ShortcutState.symbols(old))
    }
    Store.shared.hotkeyKey = key; Store.shared.save(); note = ""
    menuTitle()
    SelectionHotKey.log.notice("hotkey changed to \(key, privacy: .public)")
    return nil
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
    let i = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    // An open book with lines on both pages (make_menubar_icon.swift); a template image: macOS tints it for the light and
    // the dark menu bar
    let img = NSImage(named: "MenuBarIcon") ?? NSImage(systemSymbolName: "book", accessibilityDescription: nil)
    img?.isTemplate = true; img?.size = NSSize(width: 18, height: 18); img?.accessibilityDescription = "Bilingual Reader"
    i.button?.image = img; i.button?.imagePosition = .imageLeading
    let m = NSMenu()
    let press = m.addItem(withTitle: "", action: #selector(menuPress), keyEquivalent: ""); press.target = self; press.tag = 9
    m.addItem(withTitle: L("Open Bilingual Reader"), action: #selector(menuOpen), keyEquivalent: "").target = self
    m.addItem(.separator())
    m.addItem(withTitle: L("Quit Bilingual Reader"), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "")
    i.menu = m
    i.isVisible = true
    item = i
    menuTitle()
    if !observing { observing = true; JobQueue.shared.observe { [weak self] in self?.showJobs() } }
    showJobs()
    // where macOS put it (a crowded menu bar hides items behind the notch; System Settings > Menu Bar can hide it)
    DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
      let f = i.button?.window?.frame ?? .zero, screen = i.button?.window?.screen?.frame ?? .zero
      SelectionHotKey.log.notice("menu-bar icon: visible=\(i.isVisible, privacy: .public) frame=\(Int(f.minX), privacy: .public),\(Int(f.minY), privacy: .public) \(Int(f.width), privacy: .public)x\(Int(f.height), privacy: .public) screen=\(Int(screen.width), privacy: .public) onscreen=\(i.button?.window?.isOnActiveSpace == true, privacy: .public) occluded=\(i.button?.window?.occlusionState.contains(.visible) == false, privacy: .public)")
    }
  }
  /// Jobs that run or wait: their count next to the icon, and one menu line each at the top of its menu (a click opens
  /// the job list)
  private var observing = false
  private func showJobs() {
    guard let i = item, let m = i.menu else { return }
    let q = JobQueue.shared, busy = q.busy
    i.button?.title = busy.isEmpty ? "" : " \(busy.count)"
    i.button?.toolTip = busy.isEmpty ? "Bilingual Reader" : LF("%d jobs running or queued", busy.count)
    while let first = m.items.first, first.tag == 7 { m.removeItem(first) }
    for (n, j) in busy.enumerated() {
      let it = NSMenuItem(title: "\(j.label) – \(q.stateText(j))", action: #selector(menuJobs), keyEquivalent: "")
      it.target = self; it.tag = 7
      m.insertItem(it, at: n)
    }
    if !busy.isEmpty { let s = NSMenuItem.separator(); s.tag = 7; m.insertItem(s, at: busy.count) }
  }
  @objc private func menuJobs() { JobPanel.shared.show() }
  /// The menu's first command names the current key
  private func menuTitle() {
    item?.menu?.item(withTag: 9)?.title = LF("Make Reading File from Selected Text (%@)", ShortcutState.symbols(Store.shared.hotkeyKey))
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
    JobPanel.pressedAt = Date()
    refreshTrust()
    guard trusted else { askPermission(); return }
    let front = NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? "-"
    let ax = SelectionHotKey.axSelection()
    let text = ax ?? SelectionHotKey.copySelection()
    SelectionHotKey.log.notice("pressed in \(front, privacy: .public): \(ax != nil ? "AXSelectedText" : "copy", privacy: .public), \(text?.count ?? 0) characters")
    // a browser with nothing selected: its front tab, with the user's session (browser_page.py)
    if text?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ?? true, BrowserPage.isBrowser(front) {
      switch BrowserPage.read(front) {
      case .success(let p):
        let m = ServiceProvider.modelWithDefaults(); m.takeBrowserPage(p)
        m.analyse(); ServiceProvider.runWithoutWindow(m)
      case .failure(let e): BrowserPage.explain(e, bundle: front)
      }
      return
    }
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
    // Only from a text field or text area: a web page gives its selection without the breaks between paragraphs
    // (Chrome: "Hotkey test from ChromeA short sentence.", measured); there ⌘C keeps them
    var r: AnyObject?
    AXUIElementCopyAttributeValue(el as! AXUIElement, kAXRoleAttribute as CFString, &r)
    guard ["AXTextArea", "AXTextField", "AXComboBox", "AXSearchField"].contains(r as? String ?? "") else { return nil }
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
    a.messageText = LF("To make reading files from any app, Bilingual Reader needs the permission “%@”", SelectionHotKey.permission)
    a.informativeText = LF("Turn on Bilingual Reader in System Settings > Privacy & Security > %@, then select the text and press ⌃ ⌥ ⇧ T again.", SelectionHotKey.permission)
    a.addButton(withTitle: L("Open System Settings")); a.addButton(withTitle: L("Cancel"))
    SelectionHotKey.log.notice("pressed without permission")
    // The press comes while another app is in front; activation may be refused, so the alert floats above it
    a.layout(); a.window.level = .floating; a.window.orderFrontRegardless()
    if a.runModal() == .alertFirstButtonReturn {
      _ = AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: false] as CFDictionary)
      NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")!)
    }
  }
}


/// The option in Settings > Shortcuts and in the first-launch sheet
struct GlobalHotkeyRow: View {
  @ObservedObject var s = Store.shared
  @ObservedObject var h = SelectionHotKey.shared
  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Toggle(L("Make reading files from selected text in every app (⌃ ⌥ ⇧ T)"), isOn: Binding(get: { s.globalHotkey },
                                                                                      set: { s.globalHotkey = $0; s.save(); h.apply($0) })).toggleStyle(.checkbox)
      Text(LF("Needs the permission “%@” to read the selection; while on, a small icon stays in the menu bar and the app starts at login.", SelectionHotKey.permission))
        .font(.callout).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      Text(L("Without it, ⌃ ⌥ ⇧ T works only in apps that support macOS Services (Safari, TextEdit, Mail…)."))
        .font(.callout).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      if s.globalHotkey {
        HStack(spacing: 8) {
          if h.trusted {
            Label(LF("%@: on", SelectionHotKey.permission), systemImage: "checkmark.circle.fill").foregroundStyle(Color.okGreen)
          } else {
            WarnLabel(LF("%@: off", SelectionHotKey.permission))
            Button(L("Open System Settings")) {
              _ = AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: false] as CFDictionary)
              NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")!)
            }
          }
        }.font(.callout)
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in h.refreshTrust() }
        .onReceive(Timer.publish(every: 2, on: .main, in: .common).autoconnect()) { _ in h.refreshTrust() }
      }
      if !h.note.isEmpty { Warn(h.note) }
      if h.loginNeedsApproval && s.globalHotkey {
        HStack {
          Warn(L("macOS has not allowed it to start at login yet."))
          Button(L("Login Items…")) { SMAppService.openSystemSettingsLoginItems() }
        }
      }
    }
  }
}
