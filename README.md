# Bilingual Reader

A macOS app that turns a document, a web text or a YouTube video into a bilingual reading file: one HTML page with the
original text and its translations, paragraph by paragraph or sentence by sentence, with language tabs, a side-by-side
view and read-aloud.

## Contents

1. [What it does](#what-it-does)
2. [Install](#install)
3. [Components](#components)
4. [Usage](#usage)
5. [Translation engines and privacy](#translation-engines-and-privacy)
6. [Build from source](#build-from-source)
7. [Project structure](#project-structure)
8. [License](#license)

---

## What it does

You give the app a source (a file, the clipboard, typed text or a YouTube link) and choose the languages. It reads the
text, detects its language, splits it into sentences, translates every sentence and builds a single HTML file that
works offline in any browser. The supported languages are German, Turkish, English, Spanish, Dutch and Arabic.

| Main window | Settings > Components |
|---|---|
| ![The main window: source, languages, engine, audio and output](assets/screenshots/main-window.png) | ![Settings > Components: the external programs and their status](assets/screenshots/components.png) |

A reading file with German on the left and the Turkish translation on the right:

![A reading file with two languages side by side](assets/screenshots/reading-file.png)

---

## Install

**Requirements:** macOS 26 or later on Apple Silicon (the app is built for arm64 only).

1. Download `Bilingual-Reader-1.0.dmg` from the [Releases](../../releases) page and open it.
   **Verify the download** (optional): `shasum -a 256 Bilingual-Reader-1.0.dmg` must print the same value as
   `Bilingual-Reader-1.0.dmg.sha256` on the Releases page.
2. macOS asks "Install this app?". Click **Install**; this copies Bilingual Reader to `/Applications` (a checkbox
   there installs it into the Applications folder of your home folder instead; the app works in both places).
3. Open the app. The first launch is blocked because the app is signed ad hoc, not notarized by Apple:
   - Open **System Settings > Privacy & Security**, scroll to the message about Bilingual Reader and click
     **Open Anyway**. Confirm once more; from then on the app opens normally.
   - Alternative in Terminal: `xattr -dr com.apple.quarantine /Applications/Bilingual-Reader.app`. This removes the
     download mark for the whole app, so macOS no longer checks it. Only do this for a copy you downloaded from this
     repository's Releases page.

On first launch the app shows which external programs it found, in a sheet with a **Done** button. The same list is
always in **Settings > Components**.

---

## Components

The app carries Python, its scripts and the reading-page builder. A few external programs are needed only for some
sources or for recorded audio. The app looks for them each time they are needed. When one is missing, it says what it is
for and offers **Download** (or **Install**) or **Skip**; nothing is installed without your click. A program installed
later is found by the next job.

| Component | What it is for | Without it |
|---|---|---|
| pandoc | reading `.docx` files | `.docx` files can't be read |
| Poppler | reading the text of PDF files | PDF files can't be read |
| yt-dlp | getting the subtitles of YouTube videos | YouTube links can't be used |
| edge-tts | recording audio with Microsoft's natural voices | the Mac voice is used |
| Node.js | recording audio into the reading file, so it can be read aloud with the screen locked | no recorded audio; the browser reads the file aloud, but not with a natural voice and not while the screen is locked |
| Chrome or Edge | recording audio (the page is read the way the browser reads it aloud) | no recorded audio, as above |
| Codex CLI | the Codex translation engine | that engine can't be used; the others work |
| Arabic font (Shaikh Hamdullah Mushaf) | the mushaf script for Arabic text in reading files | the built-in Amiri font is used |

How they are installed:

- **pandoc** and **Node.js** are downloaded from their official releases into the app's own folder in
  `~/Library/Application Support`; no administrator password is needed. The download is checked against the
  release's SHA-256 checksum.
- **yt-dlp** and **edge-tts** are installed with pip into the same folder.
- **Poppler** is installed with Homebrew (`brew install poppler`). If Homebrew is missing, the app opens Homebrew's
  official installer first; it asks for your password.
- **Chrome or Edge** and the **Codex CLI** can't be installed by the app; the window links to their download pages.
- **Shaikh Hamdullah Mushaf**: its terms allow no redistribution, so the app carries Amiri. **Get font…** downloads it
  from its publisher, Diyanet İşleri Başkanlığı, for your own use after showing its license line; **Add font file…**
  takes a `.ttf`, `.otf` or `.woff2` you already have. A copy installed with Font Book is found too. If the download
  fails, Amiri stays in use. The link is in `downloads.json`.

---

## Usage

### The window

| Setting | Choices |
|---|---|
| Source | **File** (drop or choose `.md`, `.txt`, `.docx`, `.pdf` or an image), **Clipboard** (text, a YouTube link or a screenshot), **Text** (type or paste) |
| Source language | detected automatically; can be set by hand |
| Reading file languages | the target languages; the source language is always included |
| Translation | an OpenAI-compatible API (Groq by default), Claude, Codex or Apple (see [Translation engines and privacy](#translation-engines-and-privacy)) |
| Audio | none, Mac voice (offline) or Microsoft voice (online); you can choose which languages get recorded audio |
| Output | next to the source file, in Downloads or in a folder you choose |

- **YouTube:** the captions are used: the uploader's captions first, otherwise the automatic ones. Automatic captions
  without punctuation can be punctuated first by the chosen engine or by Apple Intelligence; the words stay as spoken.
- **Images and scanned PDFs:** the text is read on the Mac with Apple Vision, including Arabic.
- **PDF pictures:** text inside pictures on pages that have text is read too; this can be turned off.
- **Use these settings for the shortcuts:** this button saves the window's current choices for ⌃⌥⇧R, ⌃⌥⇧T and the
  Services menu, which run without the window. "✓ Saved as shortcut defaults" confirms it until something in the window
  changes; a line shows what the shortcuts use, for example "Shortcuts use: DE, AR · Groq · no audio · next to the source"
  (Groq is the API engine's provider).
- **The result** stays in the window, or in the panel for shortcut jobs, with **Open** and **Show in Finder**; nothing
  opens by itself.

### Shortcuts and the Services menu

The shortcuts are the app's own macOS Services. They also appear in the Services menu and, for files, in Finder's
Quick Actions.

| Key | Service | What it does |
|---|---|---|
| ⌃⌥⇧R | Make Bilingual Reading File | makes a reading file from the files selected in Finder, without the window, with the saved defaults |
| ⌃⌥⇧T | Make Bilingual Reading File from Selection | the same for the text selected in an app that supports Services (Safari, TextEdit, Mail…) |
| ⌃⌥⌘R | Open Bilingual Reader | opens the window; in Finder, the selected files become the source |

The menu names follow the interface language (English, German, Turkish). If a shortcut does not work, check it in
**System Settings > Keyboard > Keyboard Shortcuts… > Services**: both reading-file commands are under Text, Open
Bilingual Reader under General. **Settings > Components** has a button that opens
this page.

**Jobs without the window** (⌃⌥⇧R, ⌃⌥⇧T, the Services menu) appear in a job list at the top right of the screen
right away, one row per press, also while an earlier job is still stopping. A row shows the source and its state:
**Starting…**; **Running** with one line per step (✓ done, a spinner for the current one) and **Stop**; **Stopping…**
until the process has really ended, then **Stopped**; **Queued (2nd)** with **Remove**; **Ready** with **Open** and
**Show in Finder**; **Failed** with the reason and **Open Log**. Jobs run one at a time in the order of the presses;
the same selection again marks its row instead of starting twice. **Stop all** stops the running job and empties the
queue; **Close** hides the list and clears the finished rows. The list does not take the focus from the app you work
in. A job that ends while the list is closed posts a notification. Jobs started in the window appear in the list too.
With the ⌃⌥⇧T option on, the menu-bar icon shows the number of running and queued jobs; its menu lists them, and a
click opens the list.

**No target language** is allowed: the reading file then shows the source text only and nothing is translated. Two
services can still be used: fixing the punctuation of automatic YouTube captions (with the chosen engine) and recorded
audio with the Microsoft voice (Microsoft's speech service).
New jobs start with no target; choose the languages in the window ("Use these settings for the shortcuts" keeps them for
the shortcuts).

**⌃⌥⇧T in every app.** Chrome, Edge, Warp, VS Code and many other apps don't pass the Services shortcut on (Chrome
lists the service in its Services menu, but the key never reaches the app). The option **Make reading files from
selected text in every app** (Settings > General, also offered on first launch; off by default) makes ⌃⌥⇧T a global
shortcut instead:

- it reads the selection of the app in front (its accessibility text, else a copy with ⌘C; the clipboard gets its
  previous contents back) and makes a reading file with the saved defaults;
- it needs **Device Control and Data Access** for Bilingual Reader; without it a press says so and opens that pane;
  with no text selected a notification says so;
- while it is on, a small icon stays in the menu bar, the app starts at login, and the Services entry keeps its menu
  item without the key, so one press makes one file.

### Output

- A file becomes `<name>/<name>.html` in a new folder next to the file. If that folder can't be written to, the
  output goes to `~/Downloads/<name>/`. An existing folder is never overwritten: `<name>-2`, `<name>-3` and so on.
- Selected text, typed text and YouTube links go to `~/Downloads/<name>/`; the name comes from the first line or the
  video title.
- The folder also holds the source text as Markdown (`<language>.md`) and `meta.json`, so the file can be rebuilt.
- The original file is never changed.

### The reading page

- language tabs, two languages side by side or one under the other, paragraph or sentence mode;
- read-aloud with the browser's voice, or with the recorded audio, which keeps playing with the screen locked;
  speed and repeat;
- contents, search, text size, light and dark colours;
- a flag on a sentence whose translation looks wrong, with a list to copy;
- "Mark as read" per text, and Save as PDF.

---

## Translation engines and privacy

| Engine | Where the text goes | What it needs |
|---|---|---|
| API: Groq (default), OpenAI, OpenRouter, Mistral, Gemini | sent to that provider's API | an API key of that provider, entered in **Settings > Translation** |
| API: Ollama, LM Studio | stays on this computer (a local server at `http://localhost:11434/v1` or `http://localhost:1234/v1`) | the server running with a model loaded; no key |
| API: Custom | sent to the base URL you enter | that server; a key if it asks for one |
| Claude | sent to Anthropic through the Claude Code command-line tool (`claude -p`), on this Mac or on another computer over SSH | Claude Code installed and logged in on that computer; no API key |
| Codex | sent to OpenAI through the Codex command-line tool (`codex exec`), on this Mac or on another computer over SSH | the Codex CLI installed and logged in with your ChatGPT account (`codex login`); no API key |
| Apple | stays on the Mac (Apple's Translation framework) | the language packs, installed in System Settings |

- **Settings > Translation** shows the state of Claude and Codex next to their names as soon as it opens or a computer
  is chosen: **Active**, **Login required** (with the command to run once in Terminal) or **Not installed** (with the
  install page). The check uses the tool's own login status, so it costs nothing; **Test** checks again.
- **Test** in the API section sends one tiny request and says what is wrong: the key, the model name, or a server that
  is not running.
- If the chosen engine fails, the fallback engine (Apple by default) takes over.
- API keys are stored only in the macOS Keychain (one entry per provider, `bilingual-reader-<provider>`), never in a file.
- Translated sentences are cached on the Mac, so a second run of the same text is fast; the cache can be emptied in
  Settings.
- Recorded audio with the Microsoft voice sends the text to Microsoft's speech service; the Mac voice stays on the Mac.
- Text detection, sentence splitting and OCR always run on the Mac.

---

## Build from source

Requirements:

- macOS 26 on Apple Silicon and the Xcode **Command Line Tools** (`xcode-select --install`); Xcode itself is not needed.
- Nothing else: the reading-page builder, the OCR tool's source and the shared build scripts are in `vendor/`
  (`vendor/bilingual-reader/scripts`, `vendor/icerik-cikarma/ocr.swift`, `vendor/arac-gelistirme`). `build_app.sh`
  builds from `vendor/` as it is; `bash build_app.sh --sync-vendor` first refreshes it from the agent skills it comes
  from (`~/.agent-skills`, the author's Mac; `install.sh` and `scripts/make_release.sh` pass the flag when that folder
  exists). The tests use `vendor/` too.
- Network for the first build: Python (about 27 MB from python-build-standalone) is downloaded once and kept in
  `~/Library/Caches/io.github.mehmet520.bilingual-reader`; later builds work offline.

```bash
bash install.sh              # builds the app in a temporary folder, installs it into /Applications, registers its Services
```

`install.sh` keeps one copy of the app on the Mac: the build happens in a temporary folder, which goes to the Trash after
the app is copied to `/Applications` (about 15 seconds). With a code-signing identity in the login keychain
(`BR_SIGN_IDENTITY`, else the first one found) `install.sh` signs the app with it, so privacy permissions survive the next
install; with an ad-hoc signature every install needs them again. Signing needs the unlocked keychain: run it in Terminal. `bash build_app.sh <folder>` builds into a folder of your choice
without installing; the tests use it. `bash scripts/make_release.sh 1.0` builds a release: `dist/Bilingual-Reader-1.0.dmg`
(the app, `LICENSE` and `THIRD_PARTY_LICENSES`) and its `.sha256` file.

**Developer mode.** To run the installed app with the worker scripts of your working copy (the bundled Python stays):

```bash
defaults write io.github.mehmet520.bilingual-reader devScripts /path/to/bilingual-reader
defaults delete io.github.mehmet520.bilingual-reader devScripts      # back to the bundled scripts
```

Changes to the Python scripts then take effect with the next job. Settings > Advanced shows the folder in orange while
this is on. Changes to the Swift code still need `install.sh`.

`build_app.sh`:

- compiles the SwiftUI app and the `apple-text` and `ocr` helpers with `swiftc`;
- downloads Python 3.14 from [python-build-standalone](https://github.com/astral-sh/python-build-standalone) once,
  checks it against the release's `SHA256SUMS`, removes IDLE and Tk, and puts it into the app;
- copies the scripts and `THIRD_PARTY_LICENSES`, compiles the scripts to `.pyc` and signs the app ad hoc.

`THIRD_PARTY_LICENSES` is written by `python3 make_licenses.py` (from the Python release's own license data); run it
again when the Python release in `build_app.sh` changes.

Tests:

```bash
bash test_all.sh             # prints "Passed: N   Failed: 0"
```

The suite runs in temporary folders and never touches your files. It needs pandoc, Poppler, Node.js and Microsoft Edge
(for the page tests, which run in a hidden browser), and network access for the YouTube tests. The Python path at the
top of `test_all.sh` points to the development setup; set `OKUMA_PYTHON` to another Python 3.14.

---

## Project structure

| Path | What it is |
|---|---|
| `make_reader.py` | the worker: reads the source, builds Markdown, detects the language, translates, builds the page |
| `translate_doc.py` | splits sentences, chooses the source language of each sentence, validates and caches translations |
| `translate_engines.py` | the engines: OpenAI-compatible API, Claude, Codex, Apple (and a mock engine for tests); the status and Test checks |
| `api_presets.json` | the providers of the API engine (URL, default model, key or not), read by the worker and the Settings window |
| `punctuate.py` | punctuation for automatic YouTube captions |
| `youtube_source.py` | YouTube video facts and captions |
| `voice_catalog.py` | Mac and Microsoft voices for the Settings window |
| `components.py` | status and installation of the external components |
| `app_paths.py` | where everything is: inside the app or in the development folders |
| `messages.json` | German and Turkish versions of the worker's messages |
| `apple_text.swift` | `bin/apple-text`: Apple's language detection, sentence splitting, translation, voices |
| `src/app/` | the SwiftUI app: window, settings, components, services, worker connection; `Resources/` holds the interface texts and the icon |
| `build_app.sh`, `install.sh` | build the app; install it into `/Applications` |
| `make_icon.py`, `make_menubar_icon.swift`, `assets/` | the app icon, the menu-bar icon (`swift make_menubar_icon.swift src/app/Resources`) and the screenshots |
| `vendor/` | the reading-page builder (bilingual-reader skill, without the Shaikh Hamdullah Mushaf font), the OCR tool's source and the shared build scripts (`bundle_python.sh`, `make_dmg.sh`) |
| `scripts/make_release.sh` | a release: `dist/Bilingual-Reader-<version>.dmg` and its `.sha256` |
| `downloads.json` | the publisher's link of the optional Arabic font (Components > Get font…) |
| `make_licenses.py`, `THIRD_PARTY_LICENSES`, `LICENSE` | the licenses: third-party texts and this project's own |
| `test_all.sh`, `tests/`, `make_samples.sh`, `single_lang_test.mjs` | the test suite and its samples |
| inside the app: `bilingual-reader/scripts` | the reading-page builder (HTML, CSS, JavaScript), the Amiri font and recorded audio |

---

## License

- **Bilingual Reader's own code:** all rights reserved; published for viewing only. See [LICENSE](LICENSE).
- **Third-party software in the app** (CPython and the libraries linked into it, pip, the Amiri font) keeps its own
  license; the full texts are in [THIRD_PARTY_LICENSES](THIRD_PARTY_LICENSES), which is also inside the app
  (`Contents/Resources`). It also lists the components you download yourself (pandoc, Poppler, Node.js, yt-dlp,
  edge-tts, Shaikh Hamdullah Mushaf), which are not distributed with the app.
