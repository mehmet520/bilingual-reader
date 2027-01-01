// Saving and Backup… (klasordeki-belge-modulu): what the reader makes on this page stands in files of the folder he chose for the AI, and a backup has all of
// it. The documents: the notes file (NOTES.doc, the notes module's own), the Scratchpad all pages of the folder share, and DATA, data/<title>_my data.md, with
// the read marks (RV.part()), the requested words and the changes of the word lists (WM.part()), the words picked for Word Cards (WC.part()) and the corrections
// and flags (the corrections module, doc: DATA). What a maker needs of the corrections stands beside it in
// ai/<title>_corrections.json. Uses: reading-view.js (RV), modules.js (AI, which has the folder). Used by modules.js, words.js, corrections.js, more-menu.js, settings.js.

var DATA; // (var: the word modules are made before this file and may tell of a change while they start)
// the reader changed something himself; what came from another tab was written there
function dataChanged(e) {
  if (DATA && (!e || e.own)) DATA.changed();
}
// made once the AI bridge has the folder, before the notes and the corrections; every part is added in the same step as the document (the file is read after it)
function startSaving() {
  DATA = FolderDocument.of({
    key: 'reading-page',
    name: 'data',
    page: WEBF ? PAGE : undefined,
    folder: AI.place,
    title: document.title,
    sub: 'data',
    suffix: '_my data.md',
    what: () => T('My read marks, words and corrections'),
    lang: () => UIL,
  });
  DATA.part(RV.part());
  RV.on('read', () => dataChanged());
  if (WM) DATA.part(WM.part());
  if (WC) DATA.part(WC.part());
  // Clear This File's Browser Data… names what it holds by the name of each kind
  SET.pageData({
    keys: () => (DATA.parts().some((p) => Object.keys(p.units()).length) ? [DATA.key] : []),
    label: () => '',
  });
}
// The window over every document of this page; made anew when one has come (the folder's Scratchpad is made when it is first shown)
let savingMade = null;
function saving() {
  const all = FolderDocument.documents();
  if (savingMade && savingMade.n === all.length) return savingMade.files;
  const backup = PageBackup.create({
    key: 'reading-page',
    tool: 'bilingual-reader',
    page: WEBF ? PAGE : undefined,
    title: document.title,
    documents: all,
    settings: SET,
    // what every reading file in this browser has: the edits of the themes, the palettes, the reader's own questions, answer styles and services for the AI
    shared: [
      'reading-page.themes',
      'palettes',
      'reading-page.ai.questionlist',
      'reading-page.ai.stylelist',
      'reading-page.ai.services',
    ],
    onShared: () => SettingsPanel.paintTheme({ key: 'reading-page' }),
    lang: () => UIL,
  });
  savingMade = { n: all.length, backup, files: SavedFiles.create({ documents: all, backup: backup }) };
  return savingMade.files;
}
