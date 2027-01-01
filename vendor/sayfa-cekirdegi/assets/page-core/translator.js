// translator.js - a module's own texts

// a module's translator: its own table, the language from its cfg (a function or a code) or the page's
function texts(table, cfg) {
  cfg = cfg || {};
  var L = function () {
    return typeof cfg.lang === 'function' ? norm(cfg.lang()) : cfg.lang ? norm(cfg.lang) : lang();
  };
  var mt = function (s, v) {
    return own(table, s, v);
  };
  function own(tb, s, v) {
    return said(
      find(tb, s, v, L()),
      function (l, v, live) {
        return find(tb, s, v, live ? L() : l);
      },
      v
    );
  }
  // a host's text: {en, tr, de}, a function of the language, a key of cfg.t or of cfg.texts ([[en, tr, de]]), else as it is
  mt.host = function (x, v) {
    if (x == null || x === false) return '';
    var k = typeof x;
    if (k !== 'function' && k !== 'object' && !cfg.t) return cfg.texts ? own(cfg.texts, x, v) : fill(x, v);
    var give = function (l, v, live) {
      if (live) l = L();
      if (k === 'function') return String(x(l));
      if (k === 'object') return fill(x[l] != null ? x[l] : x.en != null ? x.en : '', v);
      return String(cfg.t(x, v));
    };
    return said(give(L(), v), give, v);
  };
  mt.lang = L;
  return mt;
}
var ct = function (s, v) {
  return T(TEXT, s, v);
};
