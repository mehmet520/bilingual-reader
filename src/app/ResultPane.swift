// ResultPane.swift - the main window after a job: the reading file, or why there is none.
import SwiftUI

struct ResultPane: View {
  @ObservedObject var m: Model
  @ObservedObject var w: Worker
  var rerun: () -> Void = {}
  /// Skip: a required component ends the job (its message stays); without an optional one the job runs again with less audio
  func skip(_ id: String) {
    w.missing.removeAll { $0 == id }
    if Components.shared.info(id)?.required == true || !["node", "browser", "edge-tts"].contains(id) { w.missing = []; return }
    if id == "edge-tts" { m.audio = "mac" } else { m.audio = "none"; w.missing.removeAll { ["node", "browser", "edge-tts"].contains($0) } }
    if w.missing.isEmpty { rerun() }
  }
  @Environment(\.openSettings) private var openSettings
  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      switch w.phase {
      case .done:
        finished
      case .stopped:
        Label(L("Stopped"), systemImage: "stop.circle").font(.title3.weight(.semibold))
        Note(L("Nothing was left behind. Translated sentences are kept in the cache, so a new attempt is faster."))
      case .failed where !w.missing.isEmpty && Components.shared.info(w.missing[0]) != nil:
        MissingPane(id: w.missing[0], skip: { skip(w.missing[0]) }, rerun: rerun)
      default:
        failed
      }
      Spacer()
      HStack { Spacer(); Button(L("New Reading File")) { w.phase = .idle }.controlSize(.large).help(L("Back to the form; your choices stay")) }
    }
    .padding(24)
  }

  /// The reading file, or files, and what to do with them
  @ViewBuilder private var finished: some View {
    Label(L("Reading file ready"), systemImage: "checkmark.circle.fill").font(.title3.weight(.semibold)).foregroundStyle(Color.okGreen)
    Text((w.resultHTML as NSString).lastPathComponent).fontWeight(.medium)
    if w.results.count > 1 { ResultList(w: w) }   // several sources: every reading file, each opens on a click
    Text(w.resultFolder).font(.system(size: 11)).foregroundStyle(Color.pathBrown).textSelection(.enabled)
    Text(LF("%.0f s", w.seconds)).foregroundStyle(Color.subtle)
    let by = engineSummary(w.report)
    if !by.isEmpty { Text(by).foregroundStyle(Color.subtle) }
    ForEach(w.warnings, id: \.self) { Warn($0) }
    HStack {
      Button(L("Open")) { NSWorkspace.shared.open(URL(fileURLWithPath: w.resultHTML)) }
        .buttonStyle(.borderedProminent).keyboardShortcut(.defaultAction).help(L("Opens the reading file in the browser"))
      Button(L("Show in Finder")) { NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: w.resultHTML)]) }
        .help(L("Selects the reading file in Finder"))
      ShareLink(item: URL(fileURLWithPath: w.resultHTML)) { Text(L("Share…")) }.help(L("Sends the reading file with Mail, Messages, AirDrop …"))
    }
  }

  /// The reason, Try Again, and the engine's settings when it was an engine's problem
  @ViewBuilder private var failed: some View {
    Banner(.error, w.error, title: L("The reading file could not be made"), symbol: "xmark.octagon.fill")
    ForEach(w.warnings, id: \.self) { Warn($0) }
    HStack {
      Button(L("Try Again")) { rerun() }.buttonStyle(.borderedProminent).help(L("Runs the job again with the same choices"))
      // an engine's problem (key, model, limit, no engine left): its settings are one click away
      if !m.targets.isEmpty && w.error.range(of: "key|model|limit|engine|translate|answer|busy", options: [.regularExpression, .caseInsensitive]) != nil {
        Button(L("Open Translation Settings…")) { UserDefaults.standard.set("translation", forKey: "settingsTab"); openSettings() }
      }
    }
  }
}

/// Every reading file of a job with several sources (window and panel): the name opens the file
struct ResultList: View {
  @ObservedObject var w: Worker
  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      ForEach(w.results) { r in
        Button((r.html as NSString).lastPathComponent) { NSWorkspace.shared.open(URL(fileURLWithPath: r.html)) }
          .buttonStyle(.link).font(.callout).help(r.html)
      }
      ForEach(w.fileErrors) { e in
        Banner(.error, e.detail, title: (e.source as NSString).lastPathComponent).font(.callout)
      }
    }
  }
}
