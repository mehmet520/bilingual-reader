// page-text.js - the page's text as one string, with the way back to its nodes

function index(rootEl) {
  return indexOf(PC.textNodes(rootEl, { skip: OWNSKIP }));
}
function indexOf(nodes) {
  var S = [],
    map = [],
    last = ' ';
  nodes.forEach(function (t) {
    for (var v = t.nodeValue, o = 0; o < v.length; o++) {
      var c = v[o];
      if (WS.test(c)) {
        if (last === ' ') continue;
        c = ' ';
      }
      S.push(c);
      map.push([t, o]);
      last = c;
    }
  });
  return { s: S.join(''), map: map };
}
// a range's text as the index has it (a formula by its drawn letters): what the note is found again by (n.find). What the reader sees is
// n.quote, the core's plainText (0 < b < a); the two differ only where a formula stands
function findText(range) {
  var c = range.commonAncestorContainer;
  c = c.nodeType === 1 ? c : c.parentElement;
  if (!scopeEl().contains(c)) c = scopeEl();
  var I = index(c),
    n = I.map.length,
    first = function (past, d) {
      var a = 0,
        z = n;
      while (a < z) {
        var m = (a + z) >> 1,
          x = I.map[m],
          q = 1;
        try {
          q = range.comparePoint(x[0], x[1] + d);
        } catch (e) {}
        if (past ? q > 0 : q >= 0) z = m;
        else a = m + 1;
      }
      return a;
    };
  return clean(I.s.slice(first(false, 0), first(true, 1)));
}
function readText(range) {
  var o = { flat: true, skip: OWNSKIP };
  return PC.readText(range, o) || PC.plainText(range, o);
} // the second: a selection inside a part the page leaves out (a result mark)
function clean(s) {
  return String(s).replace(/\s+/g, ' ').trim();
}
function rangeAt(I, i, len) {
  var r = document.createRange(),
    a = I.map[i],
    z = I.map[i + len - 1];
  r.setStart(a[0], a[1]);
  r.setEnd(z[0], z[1] + 1);
  return r;
}
function all(s, q) {
  var out = [],
    i = s.indexOf(q);
  while (i >= 0) {
    out.push(i);
    i = s.indexOf(q, i + 1);
  }
  return out;
}
function common(a, b, fromEnd) {
  var n = 0;
  while (n < a.length && n < b.length && (fromEnd ? a[a.length - 1 - n] === b[b.length - 1 - n] : a[n] === b[n])) n++;
  return n;
}
// the index position of a range's start inside an index (the occurrence the reader marked, not the first one; Codex 5)
function posIn(I, range, q) {
  var occ = all(I.s, q);
  for (var k = 0; k < occ.length; k++) {
    var m = I.map[occ[k]];
    try {
      if (range.comparePoint(m[0], m[1]) === 0) return occ[k];
    } catch (e) {}
  }
  return occ.length ? occ[0] : -1;
}
