// setup.js - the instance, its texts and prompts

cfg = cfg || {};
var B = { cfg: cfg },
  mounted = { settings: [], language: [], list: [] },
  uid = 'aib' + Math.random().toString(36).slice(2, 7); // ids per instance (Claude L20)
var rootEl = function () {
  var r = typeof cfg.root === 'function' ? cfg.root() : cfg.root;
  return r || document.querySelector('main') || document.body;
};
var lang = function () {
  var l = String((cfg.lang && cfg.lang()) || PageCore.lang() || 'en').slice(0, 2);
  return PROMPTS[l] ? l : 'en';
};
var V = PageCore.combo ? PageCore.combo('mod', 'V') : '⌘ V'; // the paste key of this computer ({v} in the texts; Gemini 41)
function T(s, v) {
  // the host's translator first, else the module's table through the page core
  if (/\{v\}/.test(s)) {
    var w = {};
    for (var k in v || {}) w[k] = v[k];
    if (w.v == null) w.v = V;
    v = w;
  }
  if (cfg.t) {
    var h = cfg.t(s, v);
    if (h != null && h !== s) return h;
  }
  return PageCore.T(TEXT, s, v, lang());
}
B.t = T;
function quoted(t, n) {
  return T('“{q}”', { q: t.length > n ? t.slice(0, n) + '…' : t });
} // in the quotation marks of the display language
// the prompts in the display language; a host may replace parts per language (cfg.prompts.tr.styles …)
function P() {
  var l = lang(),
    o = {},
    a = PROMPTS[l] || PROMPTS.en || {},
    b = (cfg.prompts && cfg.prompts[l]) || {};
  Object.keys(a).forEach(function (k) {
    o[k] = a[k];
  });
  Object.keys(b).forEach(function (k) {
    o[k] = b[k];
  });
  return o;
}
B.prompts = function () {
  var o = P();
  o.def = defText();
  return o;
};
