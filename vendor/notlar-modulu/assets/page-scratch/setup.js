// setup.js - the options, the scope, the file

cfg = cfg || {};
var P = cfg.key || 'notes',
  PAGE = cfg.page || PC.pagePath(),
  FOLDER = PAGE.replace(/[^/]*$/, ''),
  uid = 'psc' + Math.random().toString(36).slice(2, 7);
if (!cfg.page) PC.carryPageKeys(P); // keys of the older path form (not NFC) carried over once (Claude L18)
var SP = cfg.settings || null,
  CP = cfg.contents || null;
var mt = PC.texts(TEXT, cfg),
  lang = mt.lang;
var SCOPEK = P + '@' + PAGE + '.scratchScope';
// the setting first: without its row the settings module does not know the reader's choice, and the wrong pad was read (Gemini 25)
if (SP && SP.row)
  SP.row({
    key: 'scratchScope',
    type: 'segmented',
    tab: 'general',
    default: 'page',
    label: function () {
      return mt('Scratchpad for');
    },
    tip: function () {
      return mt(
        'Keeps one Scratchpad for this page, or one for every page in this folder (its file: notes/_folder notes.md)'
      );
    },
    options: function () {
      return [
        ['page', mt('This Page')],
        ['folder', mt('All Pages in This Folder')],
      ];
    },
  });
function scope() {
  var v = SP && SP.get ? SP.get('scratchScope') : null;
  if (!v) {
    try {
      v = localStorage.getItem(SCOPEK);
    } catch (e) {}
  }
  return v === 'folder' ? 'folder' : 'page';
}
var file = NotesFile.of({
  key: P,
  page: PAGE,
  id: cfg.id,
  title: cfg.title,
  fileName: cfg.fileName,
  folder: cfg.folder,
  ai: cfg.ai,
  settings: SP,
  files: cfg.files,
  lang: cfg.lang,
});
function doc() {
  return at.doc();
}
function K() {
  return at.rec.key;
}
var PK = P + '@' + PAGE + '.scratch';
function fresh() {
  return { notes: [{ id: 1, uid: newUid(), name: mt('Note {n}', { n: 1 }), md: '' }], cur: 1 };
} // "Note 1", short (the user's decision 28.12.2026)
var panel = null,
  ed = null,
  view = null,
  back = null;
