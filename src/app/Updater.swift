// Updater.swift - updates inside the app (Sparkle): Check for Updates… in the app menu and an automatic check once a day.
// The feed is appcast.xml of the newest GitHub release (SUFeedURL); an update is installed only when it is signed with the
// release's EdDSA key (SUPublicEDKey, from sparkle_public_key.txt) and by the same code-signing identity. Without a public
// key in the build (or in the tests, built without the framework) there is no updater.
import SwiftUI
#if canImport(Sparkle)
import Sparkle

final class AppUpdater: ObservableObject {
  static let shared = AppUpdater()
  private let controller: SPUStandardUpdaterController?
  init() {
    let key = Bundle.main.object(forInfoDictionaryKey: "SUPublicEDKey") as? String ?? ""
    controller = key.isEmpty ? nil : SPUStandardUpdaterController(startingUpdater: true, updaterDelegate: nil, userDriverDelegate: nil)
  }
  var available: Bool { controller != nil }
  func check() { controller?.checkForUpdates(nil) }
}
#else
final class AppUpdater: ObservableObject {
  static let shared = AppUpdater()
  var available: Bool { false }
  func check() {}
}
#endif
