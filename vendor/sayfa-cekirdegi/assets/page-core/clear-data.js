// clear-data.js - Clear This File's Browser Data…

// the 'clear' event: "Clear This File's Browser Data…" (ayarlar-modulu)
// removes what this browser keeps for the page; every module that keeps the reader's data in memory listens (onClear) and empties
// it there too, drawing its part again without saving: else what stayed in memory was written back at the next save (the user's
// report 28.12.2026). clear(info) fires it; info.keys: the storage keys removed
var clearHooks = [];
function onClear(f) {
  clearHooks.push(f);
  return function () {
    var i = clearHooks.indexOf(f);
    if (i >= 0) clearHooks.splice(i, 1);
  };
}
function clear(info) {
  clearHooks.slice().forEach(function (f) {
    try {
      f(info || {});
    } catch (e) {
      console.error(e);
    }
  });
  stored();
}
// the storage keys a module keeps for this page under a name of its own (the word cards' cards@<page>, the word lists' edits):
// pageKeys.add(key or function giving keys); the settings module's Clear This File's Browser Data… removes them with the page's
// own and names them in the 'clear' event, so no host has to know a module's keys (the review's #4, 28.12.2026)
var PKEYS = [];
var pageKeys = {
  add: function (k) {
    if (k && PKEYS.indexOf(k) < 0) PKEYS.push(k);
    return pageKeys;
  },
  list: function () {
    var out = [];
    PKEYS.forEach(function (k) {
      var v = typeof k === 'function' ? k() : k;
      [].concat(v || []).forEach(function (x) {
        if (x && out.indexOf(x) < 0) out.push(String(x));
      });
    });
    return out;
  },
};
