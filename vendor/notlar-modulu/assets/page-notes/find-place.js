// find-place.js - a note's place is found again

// a note's place: (1) its anchor element, the quote nearest its offset; (2) the whole text, the quote whose surroundings agree most
function resolve(n) {
  var r = (n.find && resolveBy(n, clean(n.find))) || resolveBy(n, clean(n.quote));
  if (r || n.find) return r;
  // a note of an earlier version beside a formula: its quote has the formula two or three times (its MathML and TeX too) and is not in the
  // index. It is looked up once in the page's whole text, then gets the two texts and its surroundings as a new note has them
  var sc = scopeEl();
  if (!sc.querySelector('.katex-mathml')) return null;
  var all_ = [],
    w = document.createTreeWalker(sc, NodeFilter.SHOW_TEXT),
    t;
  while ((t = w.nextNode())) if (!t.parentElement.closest('script, style, template')) all_.push(t);
  r = resolveBy(n, clean(n.quote), indexOf(all_));
  if (!r) return null;
  r = PC.wholeFormulas(r);
  var f = findText(r);
  if (f.length < 2) return null;
  var pl = placeOf(r, f);
  n.find = f;
  n.quote = readText(r).slice(0, 400);
  ['offset', 'before', 'after'].forEach(function (k) {
    n[k] = pl[k];
  });
  if (pl.anchor) n.anchor = pl.anchor;
  repaired = true;
  return resolveBy(n, f);
}
var repaired = false;
function resolveBy(n, q, whole) {
  if (!q) return null;
  var el = n.anchor && document.getElementById(n.anchor);
  if (el && !whole && scopeEl().contains(el)) {
    var A = index(el),
      occ = all(A.s, q);
    if (occ.length) {
      var best = occ.sort(function (x, y) {
        return Math.abs(x - (n.offset || 0)) - Math.abs(y - (n.offset || 0));
      })[0];
      return rangeAt(A, best, q.length);
    }
  }
  var I = whole || index(scopeEl()),
    o2 = all(I.s, q);
  if (!o2.length) return null;
  var score = function (i) {
    return (
      common(I.s.slice(Math.max(0, i - 60), i), n.before || '', true) +
      common(I.s.slice(i + q.length, i + q.length + 60), n.after || '', false)
    );
  };
  o2.sort(function (x, y) {
    return score(y) - score(x);
  });
  return rangeAt(I, o2[0], q.length);
}
function resolveAll() {
  var changed = false;
  notes.forEach(function (n) {
    var r = resolve(n);
    ranges[n.id] = r;
    var lost = !r;
    if (!!n.lost !== lost) {
      n.lost = lost;
      changed = true;
    }
  });
  if (repaired) {
    repaired = false;
    changed = true;
  }
  if (changed) {
    saveLocal();
    drawLists();
    if (CP && CP.refresh) CP.refresh();
  }
  drawMarks();
}
function headingPlace(node) {
  // the headings above the place: "2. Widerstand › Teil 2.1"
  if (cfg.placeOf)
    try {
      var p = cfg.placeOf(node);
      if (p) return p;
    } catch (e) {}
  var hs = scopeEl().querySelectorAll('h2, h3, h4'),
    path = [];
  hs.forEach(function (h) {
    if (h.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) {
      var lv = +h.tagName[1];
      while (path.length && path[path.length - 1][0] >= lv) path.pop();
      path.push([lv, readText(h).slice(0, 60)]);
    }
  });
  return path
    .map(function (x) {
      return x[1];
    })
    .join(' › ');
}
// the fields of a place from a range: quote, anchor and its offset, the text around it, the headings
function placeOf(range, q) {
  var I = index(scopeEl()),
    at = posIn(I, range, q);
  var start = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
  var anc = start.closest('[id]'),
    offset = 0;
  if (anc && scopeEl().contains(anc)) {
    var A = index(anc),
      o = posIn(A, range, q);
    offset = o < 0 ? 0 : o;
  } else anc = null;
  return {
    quote: q,
    anchor: anc ? anc.id : '',
    offset: offset,
    place: headingPlace(start),
    before: at >= 0 ? I.s.slice(Math.max(0, at - 60), at) : '',
    after: at >= 0 ? I.s.slice(at + q.length, at + q.length + 60) : '',
    range: at >= 0 ? rangeAt(I, at, q.length) : range.cloneRange(),
  };
}
// a paragraph as a place (the "+" beside it, a sticky note dragged onto it): its first words are the quote
function blockRange(b) {
  var I = index(b),
    t = clean(I.s),
    q = t.length > 80 ? t.slice(0, 80).replace(/\s\S*$/, '') : t;
  if (q.length < 2) return null;
  var i = I.s.indexOf(q);
  if (i < 0) return null;
  return { range: rangeAt(I, i, q.length), quote: q };
}
