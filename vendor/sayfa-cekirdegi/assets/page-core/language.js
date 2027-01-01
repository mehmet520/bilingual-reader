// language.js - the display language, a text in it

// the text table and the display language
// The display language: set by the settings module (its Display language row) or a host (PageCore.setLang); else <html lang>.
var LANG = null,
  langHooks = [];
function lang() {
  return LANG || norm(document.documentElement.lang || 'en');
}
function setLang(l) {
  var was = lang();
  LANG = l == null ? null : norm(l);
  if (lang() !== was)
    langHooks.slice().forEach(function (f) {
      try {
        f(lang());
      } catch (e) {
        console.error(e);
      }
    });
  if (lang() !== was) openTexts(was);
}
function onLang(f) {
  langHooks.push(f);
  return function () {
    var i = langHooks.indexOf(f);
    if (i >= 0) langHooks.splice(i, 1);
  };
}
// a string of a table [[en, tr, de]] in a language (the English text is the key), {name} filled from vars
function T(table, s, vars, l) {
  return said(
    find(table, s, vars, l || lang()),
    l && norm(l) !== lang()
      ? null
      : function (x, v) {
          return find(table, s, v, x);
        },
    vars
  );
}
function find(table, s, vars, l) {
  var i = { tr: 1, de: 2 }[norm(l)] || 0;
  for (var k = 0; k < (table || []).length; k++) if (table[k][0] === s) return fill(table[k][i] || s, vars);
  return fill(s, vars);
}
