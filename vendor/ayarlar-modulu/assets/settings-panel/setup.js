// setup.js - one panel: the page's keys and its store

cfg = cfg || {};
var root = document.documentElement,
  P = cfg.key || 'settings',
  uid = 'spm' + ++N;
var PAGE = cfg.page || PC.pagePath(); // NFC; keys of the older form carried over once (Claude L18)
if (!cfg.page) PC.carryPageKeys(P);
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
