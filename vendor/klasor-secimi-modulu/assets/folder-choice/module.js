// module.js - what the module shares: the texts, the page core, whether the browser can choose a folder

var TEXT = []; // [[en, tr, de]] (folder-choice-text.json, set by the host or by head())
var PC = window.PageCore,
  N = 0;
function langOf(o) {
  var l = o && o.lang;
  return (typeof l === 'function' ? l() : l) || PC.lang();
}
function tr(o) {
  // the host's translator, else the module's table in the language asked for or the page's
  if (o && o.t) return o.t;
  return function (s, v) {
    return PC.T(TEXT, s, v, langOf(o));
  };
}
var picker = function () {
  return typeof window.showDirectoryPicker === 'function';
};
