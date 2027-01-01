// retell-texts.js - what stands on the page, in the new language

// What the modules and the host said last, and how each text reads in another language: a notice or a dialog gets finished texts and is still open when the
// display language changes. said(text, f, vars): f(language, vars, live) gives it again, vars with their own texts in that language; live: the display
// language has changed, a module with a language of its own keeps to it. inLang(text, language): null when no table gave the text
var SAID = new Map();
function said(text, f, vars) {
  SAID.delete(text);
  if (!f || !text) return text;
  var own = {};
  Object.keys(vars || {}).forEach(function (k) {
    if (typeof vars[k] === 'string' && SAID.has(vars[k])) own[k] = SAID.get(vars[k]);
  });
  SAID.set(text, function (l, live) {
    var v = vars && Object.assign({}, vars);
    Object.keys(own).forEach(function (k) {
      v[k] = own[k](l, live);
    });
    return f(l, v, live);
  });
  if (SAID.size > 500) SAID.delete(SAID.keys().next().value);
  return text;
}
function inLang(text, l) {
  var f = SAID.get(text);
  return f ? f(norm(l)) : null;
}
// keepTexts(el): the texts standing in el (and its tooltips and names) are told again in a new display language while el is in the page; what a module
// has changed since is left alone. Looked at again after the running step: a caller may still add a button
var OPEN = [];
function keepTexts(e) {
  var x = { el: e, parts: [] },
    add = function (node, attr) {
      var t = attr ? node.getAttribute(attr) : node.data,
        f = t && SAID.get(t.trim());
      if (
        f &&
        !x.parts.some(function (p) {
          return p.node === node && p.attr === attr;
        })
      )
        x.parts.push({ node: node, attr: attr, was: t, f: f });
    };
  OPEN = OPEN.filter(shownStill).concat(x);
  var look = function () {
    var w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (var n = w.nextNode(); n; n = w.nextNode())
      if (n.nodeType === 3) add(n);
      else
        ['title', 'aria-label', 'placeholder'].forEach(function (a) {
          if (n.hasAttribute(a)) add(n, a);
        });
  };
  look();
  Promise.resolve().then(look);
}
function shownStill(x) {
  return x.el.isConnected;
}
function openTexts(was) {
  OPEN = OPEN.filter(shownStill);
  OPEN.forEach(function (x) {
    x.parts.forEach(function (p) {
      if ((p.attr ? p.node.getAttribute(p.attr) : p.node.data) !== p.was) return;
      var t = p.was.trim(),
        s = p.f(lang(), true);
      SAID.set(s, p.f);
      p.was = p.was.replace(t, function () {
        return s;
      });
      if (p.attr) p.node.setAttribute(p.attr, p.was);
      else p.node.data = p.was;
    });
    if (x.parts.length && norm(x.el.getAttribute('lang') || was) === was && x.el.hasAttribute('lang'))
      x.el.setAttribute('lang', lang());
    if (x.el.classList.contains('pc-n')) fit(x.el);
  });
}
