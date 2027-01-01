// api.js - what the host may ask for (README.md)

var api = {
  tab: tab,
  group: group,
  row: row,
  get: get,
  set: function (k, v) {
    return set(k, v, 'api');
  },
  values: values,
  printLook: printLook,
  look: look, // {size, font, …}: the look of the text by its names
  on: on,
  open: open,
  close: function () {
    return close(false);
  },
  toggle: function (t) {
    return isOpen ? close(false) : open(t);
  },
  isOpen: function () {
    return isOpen;
  },
  notify: notify,
  key: key,
  shortcuts: shortcuts,
  reset: reset,
  confirmReset: confirmReset,
  lang: lang,
  setLang: setLang,
  onLang: function (f) {
    langHooks.push(f);
    return api;
  },
  text: mt,
  refresh: function () {
    if (built) render();
    return api;
  },
  element: function () {
    build();
    return el;
  },
  // for the print module: the attribute the theme stands in and the reader's edit of a theme ({token: colour} or null)
  themeAttr: function () {
    var r = themeRow();
    return r ? r.attr || 'data-theme-name' : '';
  },
  themeEdit: function (id) {
    var r = themeRow();
    return r ? storedEdit(themeKey(r), id) : null;
  },
  storageKey: function (k) {
    return byKey[k] ? skey(byKey[k]) : null;
  },
  button: function (b) {
    cfg.button = b;
    wireButton();
    return api;
  },
  resetKeys: function (ks) {
    cfg.resetKeys = (cfg.resetKeys || []).concat(ks || []);
    return api;
  }, // another module's keys for Reset All Settings…
  panels: panels,
  clearPage: clearPage,
  confirmClearPage: confirmClearPage,
  pageKeys: pageKeys,
  pageData: pageDataAdd,
  showShortcuts: showShortcuts,
  shortcutsList: shortcutsList,
  migrate: migrate,
};
