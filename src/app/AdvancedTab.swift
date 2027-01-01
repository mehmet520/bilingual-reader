// AdvancedTab.swift - Settings > Advanced: the cache, the log, developer mode.
import SwiftUI

struct AdvancedTab: View {
  @ObservedObject var s: Store
  let dev = AppPaths.devScripts
  @State private var cacheSize = ""
  let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
    .appendingPathComponent(AppPaths.appID + "/translations.sqlite")
  var body: some View {
    Form {
      Section(L("Translation Cache")) {
        LabeledContent(L("Size"), value: cacheSize)
        Button(L("Move Cache to Trash")) {
          try? FileManager.default.trashItem(at: cache, resultingItemURL: nil); measure()
        }.help(L("Deletes the saved translations; the next reading file asks the engine again for every sentence."))
      }
      Section(L("Log")) {
        Button(L("Open Log")) {
          NSWorkspace.shared.open(URL(fileURLWithPath: AppPaths.log(script: s.workerScript)))
        }.help(L("Opens the log of every job, with its steps and how long each one took."))
      }
      if let d = dev {                                 // developer mode (devScripts): which copy runs
        Section {
          Banner(.warn, LF("Using scripts from: %@", d))
          TextField("Python", text: $s.workerPython).onSubmit { s.save() }
          TextField(L("Script"), text: $s.workerScript).onSubmit { s.save() }
        } header: { Text(L("Developer")) } footer: {
          Note(L("Sets which Python and which copy of the scripts the app runs; for development only."))
        }
      }
    }
    .formStyle(.grouped).onAppear { measure() }
  }
  func measure() {
    let n = (try? FileManager.default.attributesOfItem(atPath: cache.path)[.size] as? Int) ?? 0
    cacheSize = ByteCountFormatter.string(fromByteCount: Int64(n), countStyle: .file)
  }
}
