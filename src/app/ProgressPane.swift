// ProgressPane.swift - the main window while a job runs: its steps, a provider's limit, Stop.
import SwiftUI

struct ProgressPane: View {
  @ObservedObject var m: Model
  @ObservedObject var w: Worker
  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      headline
      if !w.source.isEmpty { Text(w.source).foregroundStyle(Color.subtle).lineLimit(1).truncationMode(.middle) }
      let reading = ["", "split"].contains(w.stage)     // a wait of the reading step (text recognition) stands under that step
      if !w.waiting.isEmpty && !reading { WaitBanner(w: w) }
      captionSteps
      StepRow(title: L("Reading the text and finding sentences"),
              state: w.stage == "split" ? .active : (["", "captions", "punctuate"].contains(w.stage) ? (m.ytURL.isEmpty ? .active : .waiting) : .done))
      if !w.waiting.isEmpty && reading { WaitBanner(w: w).padding(.leading, 26) }
      languageSteps
      StepRow(title: L("Checking the structure"), state: w.stage == "check" ? .active : (w.stage == "page" ? .done : .waiting))
      StepRow(title: m.audio == "none" ? L("Building the page") : L("Building the page and recording audio"),
              state: w.stage == "page" ? .active : .waiting)
      ForEach(w.warnings, id: \.self) { Warn($0) }
      Spacer()
      stopBar
    }
    .padding(24)
  }

  /// The title and the time so far
  @ViewBuilder private var headline: some View {
    HStack(alignment: .firstTextBaseline) {
      Text(L("Making the reading file…")).font(.title3.weight(.semibold))
      Spacer()
      TimelineView(.periodic(from: w.startedAt, by: 1)) { c in
        Text(Duration.seconds(c.date.timeIntervalSince(w.startedAt)).formatted(.time(pattern: .minuteSecond)))
          .monospacedDigit().foregroundStyle(Color.subtle).accessibilityLabel(L("Time so far"))
      }
    }
  }

  /// A YouTube link: its captions, and their punctuation
  @ViewBuilder private var captionSteps: some View {
    if !m.ytURL.isEmpty {
      StepRow(title: L("Getting the captions from YouTube"), state: w.stage.isEmpty || w.stage == "captions" ? .active : .done)
      if m.yt?.captions == "auto" && m.punctuate, let e = m.punctuationEngine {
        StepRow(title: w.punctSkipped ? L("Punctuation: YouTube had already punctuated the captions; skipped") : LF("Fixing punctuation · %@", e),
                state: w.punctSkipped ? .done : (w.stage == "punctuate" ? .active : (["", "captions"].contains(w.stage) ? .waiting : .done)),
                detail: w.punctTotal > 0 ? "\(w.punctDone)/\(w.punctTotal)" : "")
      }
    }
  }

  @ViewBuilder private var languageSteps: some View {
    ForEach(w.langOrder, id: \.self) { l in
      let p = w.langs[l] ?? LangProgress(id: l)
      VStack(alignment: .leading, spacing: 4) {
        StepRow(title: LF("Translating into %@", langName(l)) + (p.engine.isEmpty ? "" : " · \(p.engine)"),
                state: p.total > 0 && p.done >= p.total ? .done : (w.stage == "translate" ? .active : .waiting),
                detail: p.total > 0 ? "\(p.done)/\(p.total)" : "")
        if p.total > 0 { ProgressView(value: Double(p.done), total: Double(max(p.total, 1))).padding(.leading, 26) }
      }
    }
  }

  @ViewBuilder private var stopBar: some View {
    HStack {
      Spacer()
      if w.stopping { ProgressView().controlSize(.small); Text(L("Stopping…")).foregroundStyle(Color.subtle) }
      Button(L("Stop")) { w.stop() }.controlSize(.large).disabled(w.stopping)
        .help(L("Stops the work; nothing is left behind (⌘ .)")).keyboardShortcut(".", modifiers: .command)
    }
  }
}

enum StepState { case waiting, active, done }

struct StepRow: View {
  let title: String; let state: StepState; var detail = ""
  var body: some View {
    HStack(spacing: 10) {
      Group {
        switch state {
        case .waiting: Image(systemName: "circle").foregroundStyle(Color.pendingStep)
        case .active: ProgressView().controlSize(.small)
        case .done: Image(systemName: "checkmark.circle.fill").foregroundStyle(Color.okGreen)
        }
      }.frame(width: 16)
      Text(title).foregroundStyle(state == .waiting ? Color.subtle : Color.primary)
      Spacer()
      Text(detail).monospacedDigit().foregroundStyle(Color.subtle)
    }
  }
}

/// A provider's limit makes the job wait (ÖNERİ-275): "Continue with <engine>" for each engine after it sends the rest to
/// that engine at once; "Wait" keeps waiting. Without a press the job waits, then goes on as before.
struct WaitBanner: View {
  @ObservedObject var w: Worker
  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      Banner(.warn, w.waiting, symbol: "hourglass")
      if !w.waitNext.isEmpty && !w.waitChosen {
        HStack(spacing: 8) {
          ForEach(w.waitNext) { e in
            Button(LF("Continue with %@", e.label)) { w.continueWith(e.name) }
              .help(LF("Sends the remaining parts to %@ now instead of waiting", e.label))
          }
          Button(L("Wait")) { w.keepWaiting() }.help(L("Keeps waiting for the limit; the job goes on by itself"))
        }
      }
    }
  }
}
