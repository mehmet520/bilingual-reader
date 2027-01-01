// elements.js - small questions to an element

function slice(x) {
  return Array.prototype.slice.call(x);
}
function one(x) {
  return typeof x === 'string' ? document.querySelector(x) : x || null;
}
function flat(s) {
  return String(s == null ? '' : s)
    .replace(/\s+/g, ' ')
    .trim();
}
function elOf(u) {
  return u.el;
}
function inOrder(x, y) {
  return x.compareDocumentPosition(y) & 4 ? -1 : 1;
}
// the name of a language in that language: Türkçe, Deutsch
function ownName(l) {
  try {
    var n = new Intl.DisplayNames([l], { type: 'language' }).of(l);
    return n.charAt(0).toLocaleUpperCase(l) + n.slice(1);
  } catch (e) {
    return String(l).toUpperCase();
  }
}
// the language a version is marked with: data-lang, data-v, or a class l-de
function markedLang(el) {
  if (/^(?:BUTTON|OPTION|INPUT|SELECT|A)$/.test(el.tagName)) return '';
  var c = /(?:^|\s)l-([a-z]{2,3}(?:-[A-Za-z]+)?)(?:\s|$)/.exec(el.getAttribute('class') || '');
  return el.dataset.lang || el.dataset.v || (c && c[1]) || '';
}
function getDir(el) {
  var d = el && el.closest('[dir]');
  return d && /^rtl$/i.test(d.getAttribute('dir')) ? 'rtl' : 'ltr';
}
function bare(el, k) {
  if (el.getAttribute(k) === '') el.removeAttribute(k);
}
function margins(el) {
  if (!el) return { t: 0, b: 0 };
  var s = getComputedStyle(el);
  return { t: Math.max(0, parseFloat(s.marginTop) || 0), b: Math.max(0, parseFloat(s.marginBottom) || 0) };
}
function inlinePart(v) {
  return INLINE.test(v.tagName) && !/^(?:block|flex|grid|table)/.test(getComputedStyle(v).display);
}
