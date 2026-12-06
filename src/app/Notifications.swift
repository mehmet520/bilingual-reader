// Notifications.swift - the app posts its own notifications (UNUserNotificationCenter), so they show as banners under
// "Bilingual Reader" in System Settings > Notifications. The worker reports through its events; without the app it still
// notifies with osascript. Actions: Open and Show in Finder (a finished file), Open Log (an error); macOS puts them in the
// notification's Options menu (measured).
import AppKit
import UserNotifications

final class Notifier: NSObject, UNUserNotificationCenterDelegate {
  static let shared = Notifier()
  private var asked = false

  /// Categories and the delegate; called at launch, before a click on an old notification arrives
  func setUp() {
    let c = UNUserNotificationCenter.current()
    c.delegate = self
    c.setNotificationCategories([
      UNNotificationCategory(identifier: "done", actions: [
        UNNotificationAction(identifier: "open", title: L("Open")),
        UNNotificationAction(identifier: "reveal", title: L("Show in Finder"))], intentIdentifiers: []),
      UNNotificationCategory(identifier: "failed", actions: [
        UNNotificationAction(identifier: "log", title: L("Open Log"))], intentIdentifiers: []),
    ])
  }

  /// What a finished job says: title, body, category and the paths the actions need
  static func content(for w: Worker) -> UNMutableNotificationContent {
    let n = UNMutableNotificationContent()
    if w.phase == .done {
      n.title = L("Reading file ready")
      n.body = (w.resultHTML as NSString).lastPathComponent + "\n" + w.resultFolder
      n.categoryIdentifier = "done"
      n.userInfo = ["html": w.resultHTML]
    } else {
      n.title = L("The reading file could not be made")
      n.body = w.error.isEmpty ? L("The worker stopped without a result.") : w.error
      n.categoryIdentifier = "failed"
      n.userInfo = ["log": AppPaths.log(script: Store.shared.workerScript)]
    }
    n.sound = .default
    return n
  }

  /// Asks for permission once (the first time a notification is needed), then posts
  func post(_ w: Worker) {
    let c = UNUserNotificationCenter.current(), content = Notifier.content(for: w)
    let send = { c.add(UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)) }
    if asked { send(); return }
    asked = true
    c.requestAuthorization(options: [.alert, .sound]) { _, _ in send() }
  }

  /// A short note (no actions): the hotkey found no selected text
  func say(_ title: String, _ body: String) {
    let n = UNMutableNotificationContent(); n.title = title; n.body = body; n.sound = .default
    let c = UNUserNotificationCenter.current()
    let send = { c.add(UNNotificationRequest(identifier: UUID().uuidString, content: n, trigger: nil)) }
    if asked { send(); return }
    asked = true
    c.requestAuthorization(options: [.alert, .sound]) { _, _ in send() }
  }

  /// A banner also while the app is in front
  func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                              withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) {
    done([.banner, .sound])
  }

  func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                              withCompletionHandler done: @escaping () -> Void) {
    let info = response.notification.request.content.userInfo
    DispatchQueue.main.async {
      if let h = info["html"] as? String {
        if response.actionIdentifier == "reveal" { NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: h)]) }
        else { NSWorkspace.shared.open(URL(fileURLWithPath: h)) }          // Open and a click on the banner
      } else if let l = info["log"] as? String {
        NSWorkspace.shared.open(URL(fileURLWithPath: l))
      }
      ServiceProvider.quitIfStartedForService()             // a click that started the app opens nothing else
      done()
    }
  }
}
