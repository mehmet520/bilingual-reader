// setup.js - the options, what the topics share, the storage, the texts

cfg = cfg || {};
var root = document.documentElement,
  P = cfg.key || 'print',
  KEY = P + '.printParts',
  SP = cfg.settings || null,
  uid = 'prn' + Math.random().toString(36).slice(2, 7);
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
var parts = [],
  slots = [],
  dlg = null,
  btn = null,
  back = null,
  prepared = null,
  hooks = { before: [], after: [] },
  draft = {},
  handles = [];
var RKEY = P + '@' + (cfg.page || PC.pagePath()) + '.printRange',
  RNG = null,
  rdraft = null,
  live = null; // the range: chosen for each page
if (SP && SP.resetKeys) SP.resetKeys([KEY, RKEY]);
if (PC.pageKeys) PC.pageKeys.add(RKEY);

// ---- texts
var mt = PC.texts(TEXT, cfg),
  lang = mt.lang,
  ht = mt.host; // the page core's text table and display language
