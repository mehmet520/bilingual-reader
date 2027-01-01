// choices.js - the reader's choices: kinds and languages shown, triggers, what is printed

var list = function (k) {
  var v = store.get(k);
  return v == null || v === '' ? null : v.split(',').filter(Boolean);
};
// The kinds shown: the data's kinds the reader has not switched off on the Words tab
wm.kinds = function () {
  var off = list('wordKindsOff') || [];
  return kindsOf(D).filter(function (k) {
    return off.indexOf(k) < 0;
  });
};
// The text languages the data marks (text_langs, else every segment's language) and those the reader shows
wm.textLangs = function () {
  if (Array.isArray(D.text_langs) && D.text_langs.length) return D.text_langs.slice();
  var c = cache();
  if (c.tl) return c.tl.slice();
  var s = {};
  Object.keys(D.items || {}).forEach(function (k) {
    var p = elOf(k);
    if (p) s[langAt(p)] = 1;
  });
  return (c.tl = Object.keys(s)).slice();
};
wm.shownLangs = function () {
  var c = cache();
  if (c.sl) return c.sl;
  var off = list('wordLangsOff') || [];
  return (c.sl = wm.textLangs().filter(function (l) {
    return off.indexOf(l) < 0;
  }));
};
// The triggers the host allows (hook 4): hover, alt (hover with ⌥), dblclick (only when double-click opens the box)
var allowed = function () {
  return [
    trig.hover && 'hover',
    trig.alt && 'alt',
    (trig.dblclick === 'open' || trig.dblclick === true) && 'dblclick',
  ].filter(Boolean);
};
wm.triggers = allowed;
// Show meaning: hover (default), alt (hover with ⌥ / Alt held) or dblclick; the reader's choice before the page's (data "show")
wm.show = function () {
  var ok = function (v) {
      return allowed().indexOf(v) >= 0;
    },
    u = store.get('wordShow'),
    v = D && D.show,
    a = allowed();
  return ok(u) ? u : ok(v) ? v : a[0] || 'hover';
};
wm.pos = function () {
  var ok = function (v) {
      return v === 'auto' || v === 'below' || v === 'above' || v === 'right';
    },
    u = store.get('wordPos'),
    v = D && D.pos;
  return ok(u) ? u : ok(v) ? v : 'auto';
};
// The marked lists that go into print and PDF (the print options; default all)
wm.printKinds = function () {
  if (PRW)
    return wm.kinds().filter(function (k) {
      return PRW.isOn('words-wl-' + k);
    });
  var off = list('wordPrintOff') || [];
  return wm.kinds().filter(function (k) {
    return off.indexOf(k) < 0;
  });
};
