// line-at.js - the visual line of a paragraph at a height of the window

// the visual line of a paragraph at a window height y (between two lines: the next one; above or below the text: the first or the
// last): its range and its text as the quote (at most 80 characters, cut at a word). The characters of a paragraph go down the page
// in order, so two binary searches find the line's first and last character (ÖNERİ-531, 526 a)
function lineAt(b, y) {
  if (!b) return null;
  var I = index(b),
    n = I.s.length;
  if (n < 2) return null;
  var box = function (i) {
    var m = I.map[i],
      r = document.createRange();
    r.setStart(m[0], m[1]);
    r.setEnd(m[0], m[1] + 1);
    var rs = r.getClientRects();
    return rs.length ? rs[rs.length - 1] : r.getBoundingClientRect();
  };
  var mid = function (i) {
    var q = box(i);
    return (q.top + q.bottom) / 2;
  };
  var lo = 0,
    hi = n - 1,
    k = -1;
  while (lo <= hi) {
    var m = (lo + hi) >> 1,
      q = box(m);
    if (y < q.top) hi = m - 1;
    else if (y >= q.bottom) lo = m + 1;
    else {
      k = m;
      break;
    }
  }
  if (k < 0) k = Math.max(0, Math.min(n - 1, lo));
  var q0 = box(k),
    T = q0.top,
    B = q0.bottom,
    a = 0,
    z = k;
  while (a < z) {
    var m2 = (a + z) >> 1;
    if (mid(m2) >= T) z = m2;
    else a = m2 + 1;
  }
  var s0 = a;
  a = k;
  z = n - 1;
  while (a < z) {
    var m3 = (a + z + 1) >> 1;
    if (mid(m3) <= B) a = m3;
    else z = m3 - 1;
  }
  var e0 = a;
  while (s0 <= e0 && I.s[s0] === ' ') s0++;
  while (e0 >= s0 && I.s[e0] === ' ') e0--;
  if (e0 - s0 + 1 < 2) return null;
  var t = I.s.slice(s0, e0 + 1),
    qt = t.length > 80 ? t.slice(0, 80).replace(/\s\S*$/, '') : t;
  return { range: rangeAt(I, s0, qt.length), quote: qt };
}
function caretAt(x, y) {
  // the text position at a window point
  try {
    if (document.caretPositionFromPoint) {
      var c = document.caretPositionFromPoint(x, y);
      return c && c.offsetNode ? { node: c.offsetNode, off: c.offset } : null;
    }
    if (document.caretRangeFromPoint) {
      var r = document.caretRangeFromPoint(x, y);
      return r ? { node: r.startContainer, off: r.startOffset } : null;
    }
  } catch (e) {}
  return null;
}
function caretY(c) {
  // the middle of a text position's line in the window, or null
  if (!c || !c.node || !c.node.isConnected) return null;
  var r = document.createRange();
  try {
    r.setStart(c.node, c.off);
    r.collapse(true);
  } catch (e) {
    return null;
  }
  var b = r.getClientRects()[0];
  if ((!b || !b.height) && c.node.nodeType === 3 && c.node.nodeValue.length) {
    try {
      r.setStart(c.node, Math.min(c.off, c.node.nodeValue.length - 1));
      r.setEnd(c.node, Math.min(c.off, c.node.nodeValue.length - 1) + 1);
      b = r.getBoundingClientRect();
    } catch (e) {}
  }
  if (!b || !b.height) {
    var el = c.node.nodeType === 1 ? c.node : c.node.parentElement;
    b = el && el.getBoundingClientRect();
  }
  return b && b.height ? (b.top + b.bottom) / 2 : null;
}
