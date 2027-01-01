// setup.js - one page: its data, its texts, its store

var D = cfg.data || {};
var I18N = table(cfg.text || WordMeanings.TEXT);
// The interface language, read at every use: cfg.uiLang(), else cfg.lang, else <html lang>
var uiLang = function () {
  return ((cfg.uiLang ? cfg.uiLang() : cfg.lang) || document.documentElement.lang || 'en').slice(0, 2);
};
var T =
  cfg.t ||
  function (s, o) {
    var l = uiLang(),
      r = (l !== 'en' && I18N[s] && I18N[s][l]) || s;
    if (o)
      r = r.replace(/\{(\w+)\}/g, function (m, k) {
        return k in o ? o[k] : m;
      });
    return r;
  };
// Reset All Settings… of the settings module (cfg.settings) resets the Words choices; the reader's list edits stay (ui-template §4; Claude L19)
if (cfg.settings && cfg.settings.resetKeys && !cfg.store)
  cfg.settings.resetKeys(
    [
      'wordPos',
      'wordShow',
      'wordKindsOff',
      'wordLangsOff',
      'wordPrintOff',
      'wordsPer1000:word',
      'wordsPer1000:term',
    ].map(function (k) {
      return 'wm.' + k;
    })
  );
var store = cfg.store || {
  get: function (k) {
    try {
      return localStorage.getItem('wm.' + k);
    } catch (e) {
      return null;
    }
  },
  set: function (k, v) {
    try {
      if (v === '' || v == null) localStorage.removeItem('wm.' + k);
      else localStorage.setItem('wm.' + k, v);
      return true;
    } catch (e) {
      return false;
    }
  },
};
