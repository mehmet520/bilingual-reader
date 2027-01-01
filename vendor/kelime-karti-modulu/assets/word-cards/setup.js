// setup.js - one list: its storage, its keys, the texts

cfg = cfg || {};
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
};
var key = cfg.key || KEY + '@' + (PC ? PC.pagePath() : location.pathname || ''),
  old = cfg.key || !PC || !PC.oldPath() ? '' : KEY + '@' + PC.oldPath(); // old: the key as an older version wrote it, read once
// the host's translator, else the module's own table in the page's language (the page core's), else the English text
var T =
  cfg.t ||
  function (s, o) {
    return PC
      ? PC.T(TEXT, s, o)
      : String(s).replace(/\{(\w+)\}/g, function (m, k) {
          return o && k in o ? o[k] : m;
        });
  };
