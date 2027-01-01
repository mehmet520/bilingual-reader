// WordsTab.swift - Settings > Words: which words get a meaning, and its menus.
import SwiftUI

/// Settings > Words: the word meanings of a reading file (word_meanings.py): on or off, which words, in which language, and how
/// many per file. The window's Words row starts from the ranges here and can change them for one file.
struct WordsTab: View {
  @ObservedObject var s: Store
  var body: some View {
    Form {
      Section {
        masterSwitch
        if s.wordMeanings && !s.chain.contains(where: { $0 != "apple" }) {   // Apple writes no word meanings
          Warn(L("Word meanings need an AI engine (Claude, Codex or an API provider) switched on in Settings > Translation."))
        }
        if s.wordMeanings { choices }
      } header: { HStack(spacing: 6) { Text(L("Word Meanings")); WordsInfo() } }
      if s.wordMeanings { numbers }
    }
    .formStyle(.grouped)
  }

  @ViewBuilder private var masterSwitch: some View {
    Toggle(isOn: Binding(get: { s.wordMeanings }, set: { s.wordMeanings = $0; s.save() })) {
      VStack(alignment: .leading, spacing: 2) {
        Text(L("Word meanings (uses AI)"))
        Text(L("The AI picks words worth learning; the reading file marks them in the text and lists them at the end, with their meaning and an example."))
          .font(.caption).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
      }
    }.toggleStyle(.switch)   // the section's master on/off (Apple HIG)
    .help(L("Lets the AI write the meaning of words worth learning into the reading file, so they work offline and on a phone; making the file takes longer."))
  }

  /// How a meaning opens, which words get one, and in which languages
  @ViewBuilder private var choices: some View {
    Picker(L("Show meaning"), selection: Binding(get: { s.wordShow }, set: { s.wordShow = $0; s.save() })) {
      Text(L("Hover")).tag("hover"); Text(L("Hover with ⌥")).tag("alt"); Text(L("Double-Click")).tag("dblclick")
    }
    .help(L("Decides how a word's meaning opens on the reading page, so that it appears only when you want it; on a phone a double tap always opens it."))
    Picker(L("Word box position"), selection: Binding(get: { s.wordPos }, set: { s.wordPos = $0; s.save() })) {
      Text(L("Auto")).tag("auto"); Text(L("Below the Word")).tag("below"); Text(L("Above the Word")).tag("above"); Text(L("Right of the Word")).tag("right")
    }
    .help(L("Decides where the box opens when a word's meaning is shown, so that it does not cover the sentence you are reading; the reading page's ⚙ Settings can change it in that browser."))
    Picker(L("Word level"), selection: Binding(get: { s.wordLevel }, set: { s.wordLevel = $0; s.save() })) {
      ForEach(wordLevelCodes, id: \.self) { Text(LF("%@ and Above", $0)).tag($0) }
    }
    .help(L("Sets only which words get a meaning; the translation's level does not change."))
    LabeledContent(L("Explanation language")) { ExplanationLangsMenu(s: s) }
      .help(L("Decides in which languages the meanings, the example's translation and a term's equivalent and explanation are written; each language more makes the AI's answer longer, so the file takes more time and can cost more."))
    LabeledContent(L("Show meanings for texts in")) { TextLangsMenu(s: s) }
      .help(L("Gives the words of more text languages a meaning, not only the source's; each language more is one more round of AI requests."))
    Picker(L("Text type"), selection: Binding(get: { s.textType }, set: { s.textType = $0; s.save() })) {
      Text(L("Auto (AI)")).tag("auto"); Text(L("Technical")).tag("technical"); Text(L("General")).tag("general")
    }
    .help(L("Decides whether specialist terms get their own explanation besides the words; Auto lets the AI judge the text, with one extra request."))
  }

  /// Each kind switched on or off, with its numbers (the reading page's Words tab has the same switches)
  @ViewBuilder private var numbers: some View {
    Section {
      // each kind switched on or off (Show meanings of selected words in the text; the reading page's Words tab has the same switches), with its numbers
      LabeledContent(L("Words")) {
        HStack(spacing: 8) {
          Toggle(L("Words"), isOn: Binding(get: { s.wordsOn }, set: { s.wordsOn = $0; s.save() })).labelsHidden().toggleStyle(.checkbox)
          RangeField(name: L("Words"), range: Binding(get: { s.wordRange }, set: { s.wordRange = $0; s.save() })).disabled(!s.wordsOn)
        }
      }
        .help(L("Decides how many words per 1000 words of text get a meaning, between the two numbers; the box in front switches words off."))
      LabeledContent(L("Technical terms")) {
        HStack(spacing: 8) {
          Toggle(L("Technical terms"), isOn: Binding(get: { s.termsOn }, set: { s.termsOn = $0; s.save() })).labelsHidden().toggleStyle(.checkbox)
          RangeField(name: L("Technical terms"), range: Binding(get: { s.termRange }, set: { s.termRange = $0; s.save() })).disabled(!s.termsOn)
        }
      }
        .disabled(s.textType == "general")         // General asks for no terms; the numbers stay for later
        .help(L("Decides how many technical terms per 1000 words get a meaning in a technical text, between the two numbers; the box in front switches terms off."))
      LabeledContent(L("Abbreviations")) {
        Toggle(L("Abbreviations"), isOn: Binding(get: { s.abbreviations }, set: { s.abbreviations = $0; s.save() })).labelsHidden().toggleStyle(.checkbox)
      }
        .help(L("Gives abbreviations a reader may not know their full form and its translation; well-known ones like EU are left out."))
      LabeledContent(L("Candidates per 1000 words")) { CandidateFields(s: s) }
        .help(L("Prepares more words than are marked, so that the reading page can mark more at once and Off-list words / Off-list terms can offer them; more takes longer and can cost more."))
    } header: { Text(L("Show Meanings of Selected Words in the Text, per 1000 Words")) }
  }
}

/// ⓘ next to Word Meanings: what the settings and the numbers do, in one box
struct WordsInfo: View {
  static var content: InfoBox {
    InfoBox(title: L("Word Meanings"), topics: [
      InfoTopicLine(name: L("Word meanings (uses AI)"), text: L("The meanings are saved in the reading file, so they work offline and on a phone. Making the file takes longer and sends more requests to the AI, which can cost more.")),
      InfoTopicLine(name: L("Show meaning"), text: L("[[Hover with ⌥]]: only while Option is held. A double-click always opens the box; on a phone, double-tap.")),
      InfoTopicLine(name: L("Word box position"), text: L("[[Auto]]: under or above the whole sentence, so the sentence stays readable. The reading page's ⚙ Settings can change it in that browser.")),
      InfoTopicLine(name: L("Word level"), text: L("Sets only which words get a meaning, not the translation's level. If too few are found, slightly easier words may be added.")),
      InfoTopicLine(name: L("Explanation language"), text: L("The languages of the meanings, of the example's translation and of a term's equivalent and explanation; the example sentence stays in the text's language, a term is explained in the text's language and in each of these. With two or more, the reading page shows the one of its display language first. Each language more makes the AI's answer longer: more time and cost. A reading file made again keeps its earlier languages and asks again for the terms that lack an explanation in them; for others, choose them under [[Explanation language]].")),
      InfoTopicLine(name: L("Show meanings for texts in"), text: L("[[Source Language]] by default. Each further text language gets its own words, terms and abbreviations, with one more round of AI requests.")),
      InfoTopicLine(name: L("Text type"), text: L("[[Technical]]: specialist terms also get a short explanation and their equivalent. [[General]]: words only. [[Auto (AI)]]: one extra AI request per file.")),
      InfoTopicLine(name: L("Abbreviations"), text: L("Only ones a reader may not know, not EU or USA; pointing at one shows its full form and translation, and a list at the end shows them all. No extra AI request.")),
      InfoTopicLine(name: L("Words"), text: L("The most useful words are marked first, up to the maximum; the main window shows and changes the same numbers. The box in front switches words, terms or abbreviations off: they are neither marked nor listed.")),
      InfoTopicLine(name: L("Technical terms"), text: L("Technical terms get a meaning only in a [[Technical]] text.")),
      InfoTopicLine(name: L("Candidates per 1000 words"), text: L("All words the AI prepares per 1000 words of text, the marked ones included; the ones not marked make the [[Off-list words]] / [[Off-list terms]] lists at the end of the reading file. Raising Words or Technical terms later up to this number takes them from there without asking the AI; raising this number asks again. More takes longer and can cost more."))])
  }
  @State private var shown = false
  var body: some View {
    Button { shown.toggle() } label: { Image(systemName: "info.circle") }
      .buttonStyle(.borderless).foregroundStyle(Color.subtle).accessibilityLabel(L("About word meanings"))
      .popover(isPresented: $shown, arrowEdge: .bottom) {
        WordsInfo.content
      }
  }
}

/// Explanation language (Settings > Words): one language by default (the first translation language, or the one chosen); more can
/// be switched on, in the order chosen ("tr,en" in wordLang, --word-lang); the reading page shows its display language's first
struct ExplanationLangsMenu: View {
  @ObservedObject var s: Store
  private var chosen: [String] { s.wordLang.split(separator: ",").map(String.init).filter { !$0.isEmpty } }
  var body: some View {
    Menu(chosen.isEmpty ? L("First Translation Language") : chosen.map(langName).joined(separator: ", ")) {
      Toggle(L("First Translation Language"), isOn: Binding(get: { chosen.isEmpty }, set: { on in if on { s.wordLang = ""; s.save() } })).toggleStyle(.checkbox)
      Divider()
      ForEach(s.languages, id: \.self) { c in
        Toggle(langName(c), isOn: Binding(get: { chosen.contains(c) }, set: { on in
          var v = chosen.filter { $0 != c }; if on { v.append(c) }
          s.wordLang = v.joined(separator: ","); s.save() })).toggleStyle(.checkbox)
      }
    }
    .fixedSize()
  }
}

/// Show meanings for texts in (Settings > Words): the source language and the translation languages, each switched on or off; at least one stays
struct TextLangsMenu: View {
  @ObservedObject var s: Store
  private var chosen: [String] { s.wordTextLangs.isEmpty ? ["src"] : s.wordTextLangs }
  private func name(_ c: String) -> String { c == "src" ? L("Source Language") : langName(c) }
  var body: some View {
    Menu(chosen.map(name).joined(separator: ", ")) {
      ForEach(["src"] + s.languages, id: \.self) { c in
        Toggle(name(c), isOn: Binding(get: { chosen.contains(c) }, set: { on in
          var v = chosen.filter { $0 != c }; if on { v.append(c) }
          if v.isEmpty { return }                         // at least one language stays marked
          s.wordTextLangs = v == ["src"] ? [] : v; s.save() })).toggleStyle(.checkbox)
      }
    }
    .fixedSize()
  }
}
