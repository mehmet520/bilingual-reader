// setup.js - the options, what the topics share, the storage, the widths

cfg = cfg || {};
var root = document.documentElement,
  P = cfg.key || 'contents',
  uid = 'cpm' + ++N;
var PAGE = cfg.page || PC.pagePath();
if (!cfg.page) PC.carryPageKeys(P);
var SP = cfg.settings || null; // a SettingsPanel instance (ayarlar-modulu), when the page has one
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
    } catch (e) {}
  },
  remove: function (k) {
    try {
      localStorage.removeItem(k);
    } catch (e) {}
  },
};
var NARROW = cfg.narrowAt || 720,
  PHONE = 600;
var el = null,
  body = null,
  btn = null,
  built = false,
  state = '',
  view = 'toc',
  views = {},
  extra = [];
var tree = [],
  cur = null,
  back = null,
  focusAfter = null,
  keptTop = 0;
// KEEPK: the mode (📌 pressed: beside the text); OPENK: a kept panel closed by the reader stays closed on the next page (ÖNERİ-522 A)
var FOLDK = P + '@' + PAGE + '.contentsFold',
  KEEPK = P + '.contentsKeep',
  OPENK = P + '.contentsOpen',
  WIDK = P + '.contentsWidth',
  autoN = 0;
// the panel's width, set by dragging its edge (WAI-ARIA window splitter; ÖNERİ-498): remembered for every page of the tool; below
// CLOSE_BELOW px the drag closes the panel (Finder's sidebar) and it opens again at the default width; the text keeps at least MIN_TEXT
// px (cfg.minText, a number or a function: e.g. two languages side by side need more than one column); double-click: the default width (DEF_W)
var CLOSE_BELOW = cfg.closeBelow || 160,
  DEF_W = cfg.defaultWidth || 300,
  split = null; // ÖNERİ-507
function minText() {
  return +(typeof cfg.minText === 'function' ? cfg.minText() : cfg.minText) || 320;
}
// no kept panel in a narrow window, nor where the text beside it would get less than minText: the panel goes away by itself and comes back
// when there is room (Apple HIG, Sidebars: "automatically hiding and revealing a sidebar when its container window resizes", as Mail does)
function isNarrow() {
  return innerWidth < NARROW || innerWidth - DEF_W < minText();
}
if (SP && SP.resetKeys) SP.resetKeys([WIDK]);
var folded = {};
try {
  (JSON.parse(store.get(FOLDK) || '[]') || []).forEach(function (id) {
    folded[id] = 1;
  });
} catch (e) {}
