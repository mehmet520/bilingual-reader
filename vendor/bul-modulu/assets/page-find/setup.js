// setup.js - one page's find bar: what the topics share, the texts, where it searches

cfg = cfg || {};
var root = document.documentElement,
  SP = cfg.settings || null;
// the Contents panel, or a function giving it: asked each time, it may be made after this module
function contents() {
  return (typeof cfg.contents === 'function' ? cfg.contents() : cfg.contents) || null;
}
var bar = null,
  input = null,
  out = null,
  btn = null,
  built = false,
  open = false,
  back = null;
var index = null,
  hits = [],
  hi = -1,
  lastQ = '',
  timer = 0, // what was typed waits to be looked for
  changeT = 0, // the page changed: the same word again. Of its own, so that a change does not stop what was just typed
  counts = {},
  mo = null;
var BLOCK =
  'p, li, dt, dd, td, th, h1, h2, h3, h4, h5, h6, pre, blockquote, figcaption, caption, summary, div, section, article, main, label';

// ---- texts
var mt = PC.texts(TEXT, cfg),
  lang = mt.lang; // the page core's text table and display language
function scopes() {
  var s = cfg.scope || 'main';
  var list = typeof s === 'string' ? Array.prototype.slice.call(document.querySelectorAll(s)) : [].concat(s);
  return list.length ? list : [document.body];
}
