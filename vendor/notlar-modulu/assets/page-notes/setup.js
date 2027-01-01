// setup.js - the options, the storage, the text the notes belong to

cfg = cfg || {};
var root = document.documentElement,
  P = cfg.key || 'notes',
  PAGE = cfg.page || PC.pagePath();
if (!cfg.page) PC.carryPageKeys(P); // keys of the older path form (not NFC) carried over once (Claude L18)
var SP = cfg.settings || null,
  CP = cfg.contents || null,
  PR = cfg.print || null,
  AI = cfg.ai || null;
var KEY = P + '@' + PAGE + '.notes',
  WINK = P + '.noteWindow';
var file = NotesFile.of({
    key: P,
    page: PAGE,
    id: cfg.id,
    title: cfg.title,
    fileName: cfg.fileName,
    folder: cfg.folder,
    ai: AI,
    settings: SP,
    files: cfg.files,
    lang: cfg.lang,
  }),
  doc = file.doc();
var store = cfg.store || {
  get: function (k) {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  },
  set: function (k, v) {
    try {
      localStorage.setItem(k, v);
      return true;
    } catch (e) {
      return false;
    }
  },
  remove: function (k) {
    try {
      localStorage.removeItem(k);
      return true;
    } catch (e) {
      return false;
    }
  },
};
var mt = PC.texts(TEXT, cfg),
  lang = mt.lang;
var clearing = false,
  notes = [],
  ranges = {},
  layer = null,
  fly = null,
  plus = null,
  dlg = null,
  lists = [];
var OWNSKIP = '[data-notes-skip], .pnt-layer, .pnt-list, .psc-panel' + (cfg.skip ? ', ' + cfg.skip : ''),
  SKIP = PC.FURNITURE + ', ' + OWNSKIP; // the page's furniture is the core's list
function scopeEl() {
  return (
    (typeof cfg.scope === 'string' ? document.querySelector(cfg.scope) : cfg.scope) ||
    document.querySelector('main') ||
    document.body
  );
}
function dateStr(t) {
  try {
    return new Date(t).toLocaleString(lang(), { dateStyle: 'medium', timeStyle: 'short' });
  } catch (e) {
    return new Date(t).toISOString();
  }
}
