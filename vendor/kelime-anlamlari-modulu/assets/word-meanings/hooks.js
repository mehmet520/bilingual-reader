// hooks.js - what the host gives: triggers, segments, their keys and languages; the object it gets back (wm)

// Hook 4: the triggers the host allows (defaults); double-click "select" leaves the browser's selection (a host that uses
// double-click itself), "open" opens the box
var trig = Object.assign({ hover: true, alt: true, dblclick: 'open', touch: true, keyboard: true }, cfg.triggers || {});
var byId = function (i) {
  return document.getElementById(i);
};
// Hook 3: the segments: elOf(key) -> element, keyOf(el) -> key; a segment's language is its lang attribute (or cfg.langOf)
var hostElOf =
  cfg.elOf ||
  function (k) {
    return document.querySelector('[data-wm-key="' + CSS.escape(k) + '"]');
  };
// A segment's element and text are looked up once (a long page has hundreds; every list, count and mark needs them)
var segEl = new Map(),
  segText = new Map(),
  segWords = new Map();
var elOf = function (k) {
  var e = segEl.get(k);
  if (e && e.isConnected) return e;
  e = hostElOf(k);
  if (e) segEl.set(k, e);
  else segEl.delete(k);
  segText.delete(k);
  segWords.delete(k);
  return e;
};
// cfg.partsOf(el) -> [elements]: where a segment's text stands now, for a page that puts parts of it into another segment (a translation under each sentence);
// cfg.foreign: a selector of such parts, no text of the segment they stand in
var partsOf = function (p) {
  var L = cfg.partsOf && cfg.partsOf(p);
  return L && L.length ? L : [p];
};
var textOf = function (k) {
  var p = elOf(k);
  if (!p) return '';
  var t = segText.get(k);
  if (t == null) {
    t = partsOf(p)
      .map(function (e) {
        return window.PageCore.readText(e);
      })
      .join(' ');
    segText.set(k, t);
  } // a formula once, without buttons and the page's own marks (PageCore.textRules)
  return t;
};
var keyOf =
  cfg.keyOf ||
  function (el) {
    var s = el && el.closest('[data-wm-key]');
    return s ? s.dataset.wmKey : null;
  };
var langAt =
  cfg.langOf ||
  function (el) {
    var l = el && el.closest('[lang]');
    return l ? l.lang : D.src || '';
  };
var skip = SKIP + (cfg.skip ? ',' + cfg.skip : '');
// A segment's words (the base of the numbers per 1000 words): the words a reader reads in it, not the places never marked
// (formulas with their MathML and TeX, code, figure labels: skip) and not a segment inside it (a task box, a part in another
// language: counted under its own key); a left-out place stands for a space. segs: the elements of every segment
var cskip = skip
  .split(',')
  .filter(function (s) {
    return s !== '.wm' && s !== '.gl';
  })
  .join(',');
var wordsOf = function (k, segs) {
  var p = elOf(k);
  if (!p) return 0;
  var n = segWords.get(k);
  if (n != null) return n;
  var buf = [],
    from = partsOf(p),
    t;
  from.forEach(function (root) {
    buf.push(' ');
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: function (x) {
        if (x.nodeType === 3) return NodeFilter.FILTER_ACCEPT;
        if (segs.has(x) || x.matches(cskip) || (cfg.foreign && x.matches(cfg.foreign))) {
          buf.push(' ');
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_SKIP;
      },
    });
    while ((t = tw.nextNode())) buf.push(t.nodeValue);
  });
  n = (buf.join('').match(/[\p{L}\p{N}]+/gu) || []).length;
  segWords.set(k, n);
  return n;
};
var scope = cfg.scope || 'main';
var note =
  cfg.note ||
  function (t) {
    window.PageCore.notify(t, { lang: uiLang() });
  }; // the page core's notice, or the host's own
var wm = {
  data: D,
  T: T,
  store: store,
  langs: function () {
    return langsOf(D);
  },
};
