// SourceBox.swift - the form's source: typed text, the clipboard or files, with what is known about it before the job.
import SwiftUI
import UniformTypeIdentifiers

struct SourceBox: View {
  @ObservedObject var m: Model
  @State private var editError = ""
  private var noImageText: String {
    m.imageUnread ? L("The image could not be read for the preview: macOS text recognition gave no answer. It is read again when you make the reading file.") : L("No text found in the image.")
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      switch m.kind {
      case .text:
        typedText
      case .clipboard:
        clipboard
      case .file:
        files
      }
      about
    }
  }
  func choose() {
    let p = NSOpenPanel()
    p.allowsMultipleSelection = true
    p.allowedContentTypes = sourceExts.compactMap { UTType(filenameExtension: $0) } + [UTType("org.idpf.epub-folder")].compactMap { $0 }   // a book of Apple's Books is a folder
    if p.runModal() == .OK { m.files = p.urls; m.kind = .file }
  }

  @ViewBuilder private var typedText: some View {
    TextEditor(text: $m.typed).font(.body).frame(minHeight: 110, maxHeight: 180)
      .overlay(alignment: .topLeading) {
        if m.typed.isEmpty { Text(L("Type or paste text here, or drop a file")).foregroundStyle(Color.subtle).padding(6).allowsHitTesting(false) }
      }
      .overlay(RoundedRectangle(cornerRadius: 6).stroke(Color.fieldBorder))
      .overlay(alignment: .bottom) { Rectangle().fill(Color.fieldLine).frame(height: 1.5).padding(.horizontal, 3) }
  }

  /// The clipboard's text or image as it was read, and Refresh
  @ViewBuilder private var clipboard: some View {
    Group {
      if m.clipImage != nil {
        VStack(alignment: .leading, spacing: 4) {
          Label(L("Image in the clipboard; its text is read on this Mac"), systemImage: "photo").font(.callout).foregroundStyle(Color.subtle)
          if m.ocrLoading { ImageReading(m: m) }
          else if m.sample.isEmpty { Banner(.warn, noImageText) }
          else { Text(m.sample).lineLimit(2) }
        }
      }
      else if m.clip.isEmpty { Text(L("The clipboard has no text. Copy some text and press Refresh.")).foregroundStyle(Color.subtle) }
      else { Text(m.sample).lineLimit(2) }
    }
    .frame(maxWidth: .infinity, minHeight: 50, alignment: .topLeading).padding(8)
    .background(RoundedRectangle(cornerRadius: 6).fill(.quaternary.opacity(0.5)))
    Button(L("Refresh")) { m.refreshClipboard() }.help(L("Reads the clipboard again"))
  }

  /// A reading file as the source: what is kept, Edit Text… and Export Markdown…
  @ViewBuilder private var readingFileTools: some View {
    if let rf = m.readingFile {
      Note(LF("A reading file (%@). Make Reading File keeps its languages, adds the chosen ones and audio. The new file goes to: %@; the old one stays.",
              rf.langs.map { $0.uppercased() }.joined(separator: " · "), m.outputLabel))
      HStack {
        Button(L("Edit Text…")) { editError = m.editText() ?? "" }
          .help(L("Opens the text of the source language for fixing; Make Reading File then builds from it"))
        Button(L("Export Markdown…")) {
          let p = NSOpenPanel(); p.canChooseDirectories = true; p.canChooseFiles = false; p.canCreateDirectories = true
          p.prompt = L("Export"); p.directoryURL = m.files.first?.deletingLastPathComponent()
          p.message = L("Each language's text as Markdown and meta.json go into a new folder here")
          if p.runModal() == .OK, let u = p.url { editError = m.exportMarkdown(to: u) ?? "" }
        }.help(L("Saves each language's text as Markdown, with meta.json (how the file was made), into a folder you choose; nothing is translated"))
        if m.editFolder != nil {
          Label(L("Fixed text in use"), systemImage: "pencil").font(.callout).foregroundStyle(Color.okGreen)
          if m.store.editIn == "app" { Button(L("Open Editor")) { m.editorOpen = true } }
        }
      }
      if !editError.isEmpty { Warn(editError) }
    }
  }

  /// Each chosen file with its folder and ✕, then what can be said about it before the job
  @ViewBuilder private var chosenFiles: some View {
    VStack(alignment: .leading, spacing: 2) {
      ForEach(m.files, id: \.self) { u in
        HStack(alignment: .firstTextBaseline, spacing: 6) {
          VStack(alignment: .leading, spacing: 1) {
            Text(u.lastPathComponent).fontWeight(.medium)
            Text(u.deletingLastPathComponent().path).font(.system(size: 11)).foregroundStyle(Color.pathBrown)
          }
          Spacer()
          Button { m.files.removeAll { $0 == u } } label: { Image(systemName: "xmark.circle.fill") }.accessibilityLabel(LF("Remove %@", u.lastPathComponent))
            .buttonStyle(.borderless).foregroundStyle(Color.subtle)
            .help(L("Removes the file from this list; the file itself stays"))
        }
      }
      readingFileTools
      if m.documentLoading { ProgressView().controlSize(.small).padding(.top, 4) }
      else if !m.documentError.isEmpty { Banner(.warn, m.documentError).padding(.top, 4) }
      else if m.ocrLoading { ImageReading(m: m).padding(.top, 4) }
      else if !m.sample.isEmpty { Text(m.sample).lineLimit(2).foregroundStyle(Color.subtle).padding(.top, 4) }
      else if m.files.first.map(isImage) == true { Banner(.warn, noImageText).padding(.top, 4) }
    }
  }

  /// The chosen files, or the place to drop one; Choose File…
  @ViewBuilder private var files: some View {
    Group {
      if m.files.isEmpty { Text(L("Drop a file here (.pdf .docx .pptx .epub .odt .rtf .md .txt, an image or a reading file) or choose one.")).foregroundStyle(Color.subtle) }
      else {
        chosenFiles
      }
    }
    .frame(maxWidth: .infinity, minHeight: 50, alignment: .topLeading).padding(8)
    .background(RoundedRectangle(cornerRadius: 6).fill(.quaternary.opacity(0.5)))
    if m.hasPDF {
      Toggle(L("Read text in pictures"), isOn: $m.pictureText)
        .help(L("Also reads text inside pictures on PDF pages that have text, e.g. lines printed as images. Turn off for magazines with many photos: faster, and no text from signs or logos. Scanned pages are always read."))
    }
    HStack {
      Button(L("Choose File…")) { choose() }.help(L("Opens a dialog to choose a source file."))
      if m.files.count > 1 {
        Button(L("Clear All")) { m.files = [] }.help(L("Removes all files from this list; the files themselves stay"))
      }
    }
  }

  /// A link's video or page; the number of words and the language
  @ViewBuilder private var about: some View {
    if !m.ytURL.isEmpty { YouTubeBox(m: m) }
    if let p = m.pageFromBrowser {
      Text(LF("Page from %@: %@. Its main text becomes the reading file.", p.browser, p.title.isEmpty ? p.url : p.title))
        .font(.caption).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
    } else if !m.webURL.isEmpty {
      Text(LF("Web page (%@): its main text becomes the reading file; menus and adverts are left out.", URL(string: m.webURL)?.host ?? m.webURL))
        .font(.caption).foregroundStyle(Color.subtle).fixedSize(horizontal: false, vertical: true)
    }
    if m.hasInput && m.ytURL.isEmpty && m.webURL.isEmpty && !m.documentLoading && m.documentError.isEmpty {
      Text(LF("%d words", m.words) + (m.detected.isEmpty ? "" : " · " + langName(m.detected)))
        .font(.caption).foregroundStyle(Color.subtle)
    }
  }
}

/// The preview's image is being read; after 10 s the reason stands next to the spinner
struct ImageReading: View {
  @ObservedObject var m: Model
  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 8) {
      ProgressView().controlSize(.small)
      if m.imageSlow { Note(L("macOS is preparing its text recognition; this can take a few minutes.")) }
    }
  }
}
