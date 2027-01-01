// webkit_view.swift - the engine of Safari for the page tests (webkit.mjs starts it): windows without a screen place, each with a WKWebView, driven through lines of
// JSON on standard input; answers and events come as lines of JSON on standard output. Nothing of the user's is touched: not Safari, not its data (the storage is
// in memory and shared by the views of one run), not the keyboard, the pointer or the focus (events are handed to the view itself), no permission is asked for.
//   {"id":1,"op":"open"} -> {"id":1,"tab":1}      op with "tab": navigate url, reload, eval code, script source, unscript n, size width height scale, media type,
//   dark on, bind name, mouse type x y clicks button buttons mods dx dy, key type key code mods text, insert text, shot, pdf path, front, close
//   events: {"event":"error"|"console"|"bound"|"download"|"gone", "tab":1, …}
// A few calls are WebKit's own test hooks (names with _): the page counts as seen although its window is not on a screen, and its scale is set.
import AppKit
import WebKit

setvbuf(stdout, nil, _IOLBF, 0)
func say(_ o: [String: Any]) {
  guard let d = try? JSONSerialization.data(withJSONObject: o), let s = String(data: d, encoding: .utf8) else { return }
  FileHandle.standardOutput.write((s + "\n").data(using: .utf8)!)
}

// a window that takes itself for the one in front: the page has the focus, ":focus-visible" and the caret work, the app never comes to the front
final class Pane: NSWindow {
  override var isKeyWindow: Bool { true }
  override var isMainWindow: Bool { true }
  override var canBecomeKey: Bool { true }
  override func constrainFrameRect(_ r: NSRect, to s: NSScreen?) -> NSRect { r }
}

func setHidden(_ v: NSObject, _ name: String, _ on: Bool) {
  let sel = NSSelectorFromString(name)
  guard v.responds(to: sel) else { return say(["event": "note", "text": "no \(name)"]) }
  typealias F = @convention(c) (NSObject, Selector, Bool) -> Void
  unsafeBitCast(v.method(for: sel), to: F.self)(v, sel, on)
}
func setHidden(_ v: NSObject, _ name: String, _ x: CGFloat) {
  let sel = NSSelectorFromString(name)
  guard v.responds(to: sel) else { return say(["event": "note", "text": "no \(name)"]) }
  typealias F = @convention(c) (NSObject, Selector, CGFloat) -> Void
  unsafeBitCast(v.method(for: sel), to: F.self)(v, sel, x)
}

// what a page copies goes onto a pasteboard of this program's own, never onto the user's
final class Board: NSObject {
  static let own = NSPasteboard.withUniqueName()
  @objc class func general() -> NSPasteboard { own }
  @objc class func named(_ n: NSPasteboard.Name) -> NSPasteboard { n == .general ? own : named(n) }   // after the exchange named() is AppKit's
  static func put() {
    let c: AnyClass = object_getClass(NSPasteboard.self)!, mine: AnyClass = object_getClass(Board.self)!
    _ = own
    if let a = class_getClassMethod(NSPasteboard.self, NSSelectorFromString("generalPasteboard")), let b = class_getClassMethod(Board.self, #selector(Board.general)) { method_exchangeImplementations(a, b) }
    let sel = NSSelectorFromString("pasteboardWithName:"), m = #selector(Board.named(_:))
    if let a = class_getInstanceMethod(c, sel), let b = class_getInstanceMethod(mine, m) { class_addMethod(c, m, method_getImplementation(b), method_getTypeEncoding(b)); if let n = class_getInstanceMethod(c, m) { method_exchangeImplementations(a, n) } }
  }
}
// WebKit asks the Mac's real mouse which buttons are down ("buttons" in the page) and leaves out pointerdown and pointerup when that does not fit: while the user held
// a button anywhere, a click of a test had no pointer events. The buttons are those of the test's own events
final class Mouse: NSObject {
  static var down = 0
  @objc class func pressed() -> Int { down }
  static func put() {
    if let a = class_getClassMethod(NSEvent.self, NSSelectorFromString("pressedMouseButtons")), let b = class_getClassMethod(Mouse.self, #selector(Mouse.pressed)) { method_exchangeImplementations(a, b) }
  }
}
Board.put()
Mouse.put()
let store = ProcessInfo.processInfo.environment["WK_STORE"] == "disk" ? WKWebsiteDataStore(forIdentifier: UUID()) : WKWebsiteDataStore.nonPersistent()
let EVENTS = """
addEventListener('error',e=>{if(e.error||e.message)webkit.messageHandlers.error.postMessage(String(e.error&&(e.error.name+': '+e.error.message+'\\n'+(e.error.stack||''))||e.message))});
addEventListener('unhandledrejection',e=>webkit.messageHandlers.error.postMessage('in a promise: '+(e.reason&&e.reason.stack?e.reason.name+': '+e.reason.message+'\\n'+e.reason.stack:e.reason)));
(()=>{const w=console.error;console.error=function(...a){webkit.messageHandlers.console.postMessage(a.map(x=>x&&x.stack?x.name+': '+x.message:String(x)).join(' '));return w.apply(console,a)}})();
"""

final class Tab: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKDownloadDelegate {
  let n: Int
  let window: Pane
  let view: WKWebView
  var scripts: [(Int, String)] = []
  var nextScript = 0
  var bound: [String] = []
  var folder: URL?
  var asked: [Int: () -> Void] = [:]   // questions to the page without an answer yet -> what answers them when the page is left

  init(_ n: Int, _ rules: WKContentRuleList?) {
    self.n = n
    let c = WKWebViewConfiguration()
    c.websiteDataStore = store
    c.preferences.isElementFullscreenEnabled = true
    c.mediaTypesRequiringUserActionForPlayback = []
    // Safari keeps a file:// page apart from every other file: an error in it says only "Script error." and some interfaces are missing. "errors" names them, for a look at one
    if CommandLine.arguments.contains("errors") { c.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs") }
    if let rules { c.userContentController.add(rules) }
    let r = NSRect(x: -30000, y: -30000, width: 1100, height: 770)
    view = WKWebView(frame: NSRect(origin: .zero, size: r.size), configuration: c)
    window = Pane(contentRect: r, styleMask: [.borderless], backing: .buffered, defer: false)
    super.init()
    window.isReleasedWhenClosed = false
    window.contentView = view
    view.navigationDelegate = self
    view.uiDelegate = self
    setHidden(view, "_setWindowOcclusionDetectionEnabled:", false)
    setHidden(view, "_setOverrideDeviceScaleFactor:", CGFloat(1))
    for h in ["error", "console"] { c.userContentController.add(self, name: h) }
    put()
    window.orderBack(nil)
    window.makeFirstResponder(view)
  }
  func put() {
    let u = view.configuration.userContentController
    u.removeAllUserScripts()
    let all = [EVENTS] + bound.map { "window[\"\($0)\"]=s=>webkit.messageHandlers[\"\($0)\"].postMessage(String(s));" } + scripts.map { $0.1 }
    for s in all { u.addUserScript(WKUserScript(source: s, injectionTime: .atDocumentStart, forMainFrameOnly: false)) }
  }
  func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) {
    if m.name == "error" || m.name == "console" { say(["event": m.name, "tab": n, "text": "\(m.body)"]) }
    else { say(["event": "bound", "tab": n, "name": m.name, "text": "\(m.body)"]) }
  }
  func webViewWebContentProcessDidTerminate(_ w: WKWebView) { say(["event": "gone", "tab": n]) }
  func webView(_ w: WKWebView, didFail nav: WKNavigation!, withError e: Error) { failed(e) }
  func webView(_ w: WKWebView, didFailProvisionalNavigation nav: WKNavigation!, withError e: Error) { failed(e) }
  // a page that is left never answers what it was asked at that moment (its process may be another one now): said in its place, as the DevTools protocol does it
  func webView(_ w: WKWebView, didCommit nav: WKNavigation!) {
    let old = Array(asked.keys)
    DispatchQueue.main.asyncAfter(deadline: .now() + 1) { for id in old { self.asked.removeValue(forKey: id)?() } }
  }
  func failed(_ e: Error) { let x = e as NSError; if x.code != NSURLErrorCancelled && x.code != 102 { say(["event": "error", "tab": n, "text": "the page did not load: " + x.localizedDescription]) } }
  // a link with a download attribute saves into a folder of the test
  func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler d: @escaping (WKNavigationActionPolicy) -> Void) { d(a.shouldPerformDownload ? .download : .allow) }
  func webView(_ w: WKWebView, navigationAction: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }
  func webView(_ w: WKWebView, navigationResponse: WKNavigationResponse, didBecome d: WKDownload) { d.delegate = self }
  func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename f: String, completionHandler h: @escaping (URL?) -> Void) {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("wk-downloads-\(ProcessInfo.processInfo.processIdentifier)-\(UUID().uuidString.prefix(8))")
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    folder = dir
    names[ObjectIdentifier(d)] = dir.appendingPathComponent(f)
    h(dir.appendingPathComponent(f))
  }
  var names: [ObjectIdentifier: URL] = [:]
  func downloadDidFinish(_ d: WKDownload) {
    guard let u = names[ObjectIdentifier(d)] else { return }
    say(["event": "download", "tab": n, "name": u.lastPathComponent, "text": (try? String(contentsOf: u, encoding: .utf8)) ?? ""])
    try? FileManager.default.removeItem(at: u.deletingLastPathComponent())
  }
  func download(_ d: WKDownload, didFailWithError e: Error, resumeData: Data?) { say(["event": "error", "tab": n, "text": "download: " + e.localizedDescription]) }
  func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    say(["event": "window", "tab": n, "text": a.request.url?.absoluteString ?? ""]); return nil
  }
}

var tabs: [Int: Tab] = [:], lastTab = 0, rules: WKContentRuleList?
let KEYS: [String: UInt16] = ["KeyA": 0, "KeyS": 1, "KeyD": 2, "KeyF": 3, "KeyH": 4, "KeyG": 5, "KeyZ": 6, "KeyX": 7, "KeyC": 8, "KeyV": 9, "KeyB": 11, "KeyQ": 12, "KeyW": 13, "KeyE": 14, "KeyR": 15, "KeyY": 16, "KeyT": 17,
  "Digit1": 18, "Digit2": 19, "Digit3": 20, "Digit4": 21, "Digit6": 22, "Digit5": 23, "Equal": 24, "Digit9": 25, "Digit7": 26, "Minus": 27, "Digit8": 28, "Digit0": 29, "BracketRight": 30, "KeyO": 31, "KeyU": 32, "BracketLeft": 33,
  "KeyI": 34, "KeyP": 35, "Enter": 36, "KeyL": 37, "KeyJ": 38, "Quote": 39, "KeyK": 40, "Semicolon": 41, "Backslash": 42, "Comma": 43, "Slash": 44, "KeyN": 45, "KeyM": 46, "Period": 47, "Tab": 48, "Space": 49, "Backquote": 50,
  "Backspace": 51, "Escape": 53, "MetaLeft": 55, "ShiftLeft": 56, "AltLeft": 58, "ControlLeft": 59, "F5": 96, "Home": 115, "PageUp": 116, "Delete": 117, "End": 119, "PageDown": 121, "ArrowLeft": 123, "ArrowRight": 124, "ArrowDown": 125, "ArrowUp": 126]
let CHARS: [String: Int] = ["ArrowUp": 0xF700, "ArrowDown": 0xF701, "ArrowLeft": 0xF702, "ArrowRight": 0xF703, "Delete": 0xF728, "Home": 0xF729, "End": 0xF72B, "PageUp": 0xF72C, "PageDown": 0xF72D, "Enter": 13, "Tab": 9, "Backspace": 127, "Escape": 27, "Space": 32]
func flags(_ m: Int) -> NSEvent.ModifierFlags {   // the numbers of the DevTools protocol: Alt 1, Ctrl 2, Meta 4, Shift 8
  var f: NSEvent.ModifierFlags = []
  if m & 1 != 0 { f.insert(.option) }; if m & 2 != 0 { f.insert(.control) }; if m & 4 != 0 { f.insert(.command) }; if m & 8 != 0 { f.insert(.shift) }
  return f
}
var eventNumber = 0
func handle(_ q: [String: Any]) {
  let id = q["id"] as? Int ?? 0, op = q["op"] as? String ?? ""
  func done(_ o: [String: Any] = [:]) { say(o.merging(["id": id]) { a, _ in a }) }
  func num(_ k: String) -> Double { (q[k] as? NSNumber)?.doubleValue ?? 0 }
  func str(_ k: String) -> String { q[k] as? String ?? "" }
  if op == "open" { lastTab += 1; tabs[lastTab] = Tab(lastTab, rules); return done(["tab": lastTab]) }
  guard let t = tabs[q["tab"] as? Int ?? 0] else { return done(["fault": "no such tab"]) }
  let v = t.view, h = v.bounds.height
  // what the events did in the page is done when two questions have gone there and back
  func after() { v.evaluateJavaScript("1") { _, _ in v.evaluateJavaScript("1") { _, _ in done() } } }
  switch op {
  case "navigate":
    guard let u = URL(string: str("url")) else { return done(["fault": "no address"]) }
    if u.isFileURL { v.loadFileURL(u, allowingReadAccessTo: URL(fileURLWithPath: "/")) } else { v.load(URLRequest(url: u)) }
    done()
  case "reload": v.reload(); done()
  case "eval":
    t.asked[id] = { done(["fault": "the page was left before it answered"]) }
    v.callAsyncJavaScript("try{const v=await (0,eval)(code);return JSON.stringify({v:v===undefined?null:v,u:v===undefined})}catch(e){return JSON.stringify({x:e&&e.stack!==undefined?e.name+': '+e.message+'\\n'+e.stack:String(e)})}",
      arguments: ["code": str("code")], in: nil, in: .page) { r in
      guard t.asked.removeValue(forKey: id) != nil else { return }
      switch r {
      case .success(let s): done(["json": s as? String ?? "{\"u\":true}"])
      case .failure(let e): done(["fault": (e as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String ?? e.localizedDescription])
      }
    }
  case "script": t.nextScript += 1; t.scripts.append((t.nextScript, str("source"))); t.put(); done(["n": t.nextScript])
  case "unscript": t.scripts.removeAll { $0.0 == Int(num("n")) }; t.put(); done()
  case "bind": if !t.bound.contains(str("name")) { t.bound.append(str("name")); v.configuration.userContentController.add(t, name: str("name")); t.put() }; done()
  case "size":
    t.window.setFrame(NSRect(x: -30000, y: -30000, width: num("width"), height: num("height")), display: true)
    setHidden(v, "_setOverrideDeviceScaleFactor:", CGFloat(num("scale") > 0 ? num("scale") : 1)); after()
  case "media": v.mediaType = str("type").isEmpty ? nil : str("type"); after()
  case "dark": t.window.appearance = NSAppearance(named: (q["on"] as? Bool ?? false) ? .darkAqua : .aqua); after()
  case "front": t.window.orderBack(nil); done()
  case "mouse":
    let p = NSPoint(x: num("x"), y: h - num("y")), kind = str("type"), right = str("button") == "right", held = num("buttons") > 0 || kind != "mouseMoved"
    if kind == "mouseWheel" {
      // as a trackpad does it: begun with the whole way, then ended
      for (phase, part) in [(Int64(1), 1.0), (Int64(4), 0.0)] {
        guard let c = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 2, wheel1: Int32(-num("dy") * part), wheel2: Int32(-num("dx") * part), wheel3: 0) else { return done(["fault": "no wheel"]) }
        let s = t.window.convertPoint(toScreen: p), top = NSScreen.screens.first?.frame.height ?? 0
        c.location = CGPoint(x: s.x, y: top - s.y)
        c.setIntegerValueField(.scrollWheelEventScrollPhase, value: phase)
        c.setIntegerValueField(.scrollWheelEventIsContinuous, value: 1)
        if let e = NSEvent(cgEvent: c) { v.scrollWheel(with: e) }
      }
      return after()
    }
    let type: NSEvent.EventType = kind == "mousePressed" ? (right ? .rightMouseDown : .leftMouseDown) : kind == "mouseReleased" ? (right ? .rightMouseUp : .leftMouseUp) : held ? .leftMouseDragged : .mouseMoved
    eventNumber += 1
    guard let e = NSEvent.mouseEvent(with: type, location: p, modifierFlags: flags(Int(num("mods"))), timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: t.window.windowNumber, context: nil,
      eventNumber: eventNumber, clickCount: kind == "mouseMoved" ? 0 : max(1, Int(num("clicks"))), pressure: kind == "mousePressed" ? 1 : 0) else { return done(["fault": "no event"]) }
    if kind == "mousePressed" { Mouse.down |= right ? 2 : 1 } else if kind == "mouseReleased" { Mouse.down &= right ? ~2 : ~1 }
    switch type {
    case .leftMouseDown: v.mouseDown(with: e)
    case .leftMouseUp: v.mouseUp(with: e)
    case .rightMouseDown: v.rightMouseDown(with: e)
    case .rightMouseUp: v.rightMouseUp(with: e)
    case .leftMouseDragged: v.mouseDragged(with: e)
    default:   // the plain call is ignored for a window that is not under the pointer; the page hears of it with its next frame
      let sel = NSSelectorFromString("_simulateMouseMove:")
      if v.responds(to: sel) { v.perform(sel, with: e) } else { v.mouseMoved(with: e) }
      return v.callAsyncJavaScript("await new Promise(r=>{requestAnimationFrame(()=>requestAnimationFrame(r))})", arguments: [:], in: nil, in: .defaultClient) { _ in after() }
    }
    after()
  case "key":
    let code = str("code"), down = str("type") != "keyUp", modifier = ["Alt", "Shift", "Control", "Meta"].contains(str("key"))
    var m = flags(Int(num("mods")))
    if let c = CHARS[code], c >= 0xF700 { m.insert(.function); if code.hasPrefix("Arrow") { m.insert(.numericPad) } }   // as the key itself says it: else ↓ does not scroll
    let bare = CHARS[code].map { String(UnicodeScalar(UInt16($0))!) } ?? str("key")
    if t.window.firstResponder !== v { t.window.makeFirstResponder(v) }
    guard let e = NSEvent.keyEvent(with: modifier ? .flagsChanged : down ? .keyDown : .keyUp, location: .zero, modifierFlags: m, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: t.window.windowNumber, context: nil,
      characters: modifier ? "" : bare, charactersIgnoringModifiers: modifier ? "" : bare, isARepeat: false, keyCode: KEYS[code] ?? 0) else { return done(["fault": "no event"]) }
    if modifier { v.flagsChanged(with: e) } else if down { if !(m.contains(.command) && v.performKeyEquivalent(with: e)) { v.keyDown(with: e) } } else { v.keyUp(with: e) }
    after()
  case "insert": (v as Any as? NSTextInputClient)?.insertText(str("text"), replacementRange: NSRange(location: NSNotFound, length: 0)); after()
  case "shot":
    // a part of the page, or all of it; its colours as the page writes them (sRGB), not as this Mac's screen shows them
    let part = WKSnapshotConfiguration()
    if num("w") > 0 { part.rect = NSRect(x: num("x"), y: num("y"), width: num("w"), height: num("h")) }
    v.takeSnapshot(with: part) { i, e in
      guard let i, let d = i.tiffRepresentation, let b = NSBitmapImageRep(data: d).flatMap({ $0.converting(to: .sRGB, renderingIntent: .default) ?? $0 }), let p = b.representation(using: .png, properties: [:]) else { return done(["fault": e?.localizedDescription ?? "no picture"]) }
      done(["data": p.base64EncodedString()])
    }
  case "pdf":
    let info = NSPrintInfo()
    info.jobDisposition = .save
    info.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL] = URL(fileURLWithPath: str("path"))
    info.topMargin = 36; info.bottomMargin = 36; info.leftMargin = 36; info.rightMargin = 36
    let o = v.printOperation(with: info)
    o.showsPrintPanel = false; o.showsProgressPanel = false
    o.view?.frame = NSRect(x: 0, y: 0, width: info.paperSize.width, height: info.paperSize.height)
    let w = Printed { done(["ok": $0]) }
    o.runModal(for: t.window, delegate: w, didRun: #selector(Printed.ran(_:success:context:)), contextInfo: nil)
  case "close": t.window.orderOut(nil); t.view.navigationDelegate = nil; t.window.contentView = nil; tabs[t.n] = nil; done()
  default: done(["fault": "no op " + op])
  }
}
final class Printed: NSObject {
  static var all: [Printed] = []
  let f: (Bool) -> Void
  init(_ f: @escaping (Bool) -> Void) { self.f = f; super.init(); Printed.all.append(self) }
  @objc func ran(_ o: NSPrintOperation, success: Bool, context: UnsafeMutableRawPointer?) { f(success) }
}

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
// no network: only files, and with "local" this Mac's own addresses
let local = CommandLine.arguments.contains("local")
let block = "[{\"trigger\":{\"url-filter\":\"^https?://\"" + (local ? ",\"unless-top-url\":[\"^http://127\\\\.0\\\\.0\\\\.1\"]" : "") + "},\"action\":{\"type\":\"block\"}}]"
WKContentRuleListStore(url: FileManager.default.temporaryDirectory.appendingPathComponent("wk-rules-\(ProcessInfo.processInfo.processIdentifier)"))!.compileContentRuleList(forIdentifier: "no-network", encodedContentRuleList: block) { l, e in
  rules = l
  try? FileManager.default.removeItem(at: FileManager.default.temporaryDirectory.appendingPathComponent("wk-rules-\(ProcessInfo.processInfo.processIdentifier)"))
  say(["event": "ready", "rules": l != nil, "text": e?.localizedDescription ?? "", "webkit": Bundle(for: WKWebView.self).infoDictionary?["CFBundleVersion"] as? String ?? ""])
  var rest = Data()
  FileHandle.standardInput.readabilityHandler = { f in
    let d = f.availableData
    if d.isEmpty { exit(0) }   // the test is gone
    rest.append(d)
    while let i = rest.firstIndex(of: 10) {
      let line = rest.subdata(in: rest.startIndex..<i)
      rest.removeSubrange(rest.startIndex...i)
      if let q = try? JSONSerialization.jsonObject(with: line) as? [String: Any] { DispatchQueue.main.async { handle(q) } }
    }
  }
}
app.run()
