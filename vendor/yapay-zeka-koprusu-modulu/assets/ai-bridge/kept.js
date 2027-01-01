// kept.js - what the reader chose, in the browser

// Settings (the host may give its own store: {get(k), set(k, v)}; values are strings)
// the tool's own prefix (cfg.key; two tools on file:// share one storage: their answer styles and service stay apart; Claude L17)
var SK = (cfg.key || 'ai-bridge') + '.';
var store = cfg.store || {
  get: function (k) {
    try {
      return localStorage.getItem(SK + k);
    } catch (e) {
      return null;
    }
  },
  set: function (k, v) {
    try {
      if (v == null) localStorage.removeItem(SK + k);
      else localStorage.setItem(SK + k, v);
    } catch (e) {}
  },
};
// Reset All Settings… of the settings module resets the AI choices too; what the reader made (own services, questions, answer styles) and
// the folder stay (ui-template §4; Claude L19)
if (cfg.settings && cfg.settings.resetKeys && !cfg.store)
  cfg.settings.resetKeys(
    ['askbtn', 'answer', 'service', 'ailang'].map(function (k) {
      return SK + k;
    })
  );
function get(k, d) {
  var v = store.get(k);
  return v == null || v === '' ? d : v;
}
function set(k, v) {
  store.set(k, v);
  if (cfg.onSettings) cfg.onSettings(k, v);
  renderSettings();
}
B.get = get;
B.set = set;
var mode = function () {
  var m = get('answer', cfg.answerMode || 'html');
  return m === 'md' || m === 'chat' ? m : 'html';
};
