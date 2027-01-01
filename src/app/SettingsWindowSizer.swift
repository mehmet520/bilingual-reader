// SettingsWindowSizer.swift - the size of the Settings window: each tab at its full height.
import SwiftUI
import os

/// The Settings window: each tab opens at its full content height, measured from the tab itself (an off-screen hosting view,
/// fixedSize) at the window's width; a size the user dragged larger is kept (UserDefaults settingsSize.<tab>, the width for
/// all tabs). The window never extends off the screen: its size is clamped to the screen's visible frame (also maxSize, so a
/// drag cannot pass it either) and it is moved inside; a tab taller than the screen scrolls inside the window.
struct SettingsWindowSizer: NSViewRepresentable {
  let tab: String
  final class Coordinator { var observers: [NSObjectProtocol] = []; var tab = ""; var shownTab = "" }
  func makeCoordinator() -> Coordinator { Coordinator() }
  func makeNSView(context: Context) -> NSView { NSView() }
  func updateNSView(_ v: NSView, context: Context) {
    let c = context.coordinator; c.tab = tab
    DispatchQueue.main.async {
      guard let w = v.window, c.shownTab != tab else { return }
      c.shownTab = tab
      w.styleMask.insert(.resizable)
      if c.observers.isEmpty {
        c.observers.append(NotificationCenter.default.addObserver(forName: NSWindow.didEndLiveResizeNotification, object: w, queue: .main) { _ in
          UserDefaults.standard.set(Double(v.bounds.height), forKey: "settingsSize.\(c.tab)")
          UserDefaults.standard.set(Double(v.bounds.width), forKey: "settingsWidth")
        })
        // moved to another screen (or the screen changed): clamp again
        c.observers.append(NotificationCenter.default.addObserver(forName: NSWindow.didChangeScreenNotification, object: w, queue: .main) { _ in
          SettingsWindowSizer.place(w, view: v, height: v.bounds.height, width: v.bounds.width)
        })
      }
      let d = UserDefaults.standard
      let width = d.double(forKey: "settingsWidth") > 0 ? CGFloat(d.double(forKey: "settingsWidth")) : 680
      let height = max(SettingsWindowSizer.contentHeight(tab, width: width), CGFloat(d.double(forKey: "settingsSize.\(tab)")))
      SettingsWindowSizer.place(w, view: v, height: height, width: width)
    }
  }

  /// The tab's full content height at this width (the same view the window shows)
  static func contentHeight(_ tab: String, width: CGFloat) -> CGFloat {
    let host = NSHostingView(rootView: SettingsView.content(tab).frame(width: width).fixedSize(horizontal: false, vertical: true))
    host.layoutSubtreeIfNeeded()
    return max(240, host.fittingSize.height)
  }

  /// Sets the window so the settings view (v) gets width × height, clamped to the screen's visible frame
  static func place(_ w: NSWindow, view v: NSView, height: CGFloat, width: CGFloat) {
    guard let visible = (w.screen ?? NSScreen.main)?.visibleFrame else { return }
    let extra = NSSize(width: w.frame.width - v.bounds.width, height: w.frame.height - v.bounds.height)   // title bar, tabs
    w.maxSize = visible.size
    w.setFrame(frame(size: NSSize(width: width + extra.width, height: height + extra.height), current: w.frame, visible: visible),
               display: true, animate: false)
    // the log shows whether the tab got its whole height and the window stayed on the screen (GUI check: settings-tabs)
    DispatchQueue.main.async {
      let f = w.frame
      Logger(subsystem: AppPaths.appID, category: "settings").notice("settings: wanted \(Int(height), privacy: .public), view \(Int(v.bounds.height), privacy: .public), frame \(Int(f.minX), privacy: .public),\(Int(f.minY), privacy: .public) \(Int(f.width), privacy: .public)x\(Int(f.height), privacy: .public), visible \(Int(visible.minX), privacy: .public),\(Int(visible.minY), privacy: .public) \(Int(visible.width), privacy: .public)x\(Int(visible.height), privacy: .public), inside \(visible.contains(f), privacy: .public)")
    }
  }

  /// The window frame for a wanted size: at most the visible frame, the top-left corner kept where it fits, else moved inside
  static func frame(size: NSSize, current: NSRect, visible: NSRect) -> NSRect {
    let wd = min(size.width, visible.width), ht = min(size.height, visible.height)
    var top = min(current.maxY, visible.maxY)
    if top - ht < visible.minY { top = visible.minY + ht }
    let x = max(visible.minX, min(current.minX, visible.maxX - wd))
    return NSRect(x: x, y: top - ht, width: wd, height: ht)
  }
}
