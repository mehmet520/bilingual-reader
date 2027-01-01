// icon-place.js - the place the reader gave an icon: kept at the letter beside it, found again, reset

// the icon put somewhere by the reader stays on the line it was let go at, whatever the window's width (the user's report
// 28.12.2026: kept as a share of the element under it, a moved icon drifted far from its line when the text reflowed). Kept as
// n.icon = {t: [id, path, off], dy, h, dx | fx}: the character of that line nearest to the drop point (the nearest element with an id,
// the child path from it to the text's element, the character's offset in that element's text), the icon's height from the middle
// of that character's line (dy, px), and its side: right of the line's block ('r', dx px from its text's right edge), left of it
// ('l', dx px from its left edge) or over the text ('f', fx a share of its width). Without text near the drop point (a picture, an
// empty margin): {id, path, fx, fy} of the element under it, as before
function elOf(id, path) {
  var e = id ? document.getElementById(id) : document.body;
  if (!e) return null;
  for (var i = 0; i < (path || []).length; i++) {
    e = e.children[path[i]];
    if (!e) return null;
  }
  return e;
}
function iconEl(ic) {
  return elOf(ic.id, ic.path);
}
function pathOf(e) {
  // [id of the nearest element with an id (not the page's root), child path from it to e]
  var anc = e.closest('[id]');
  if (anc === root) anc = null;
  var base = anc || document.body,
    path = [];
  for (var x = e; x && x !== base; x = x.parentElement)
    path.unshift(Array.prototype.indexOf.call(x.parentElement.children, x));
  return [anc ? anc.id : '', path];
}
function lineBlock(e) {
  for (var x = e; x && x !== document.body; x = x.parentElement) {
    var d = getComputedStyle(x).display;
    if (d !== 'inline' && d !== 'contents') return x;
  }
  return document.body;
}
function textCaret(x, y) {
  // [text node, offset] of the page text (not the module's own panels) at a window point
  var n = null,
    o = 0;
  if (document.caretPositionFromPoint) {
    var c = document.caretPositionFromPoint(x, y);
    if (c) {
      n = c.offsetNode;
      o = c.offset;
    }
  } else if (document.caretRangeFromPoint) {
    var r = document.caretRangeFromPoint(x, y);
    if (r) {
      n = r.startContainer;
      o = r.startOffset;
    }
  }
  return n && n.nodeType === 3 && n.parentElement && !n.parentElement.closest(OWN + ', .pnt-layer, [data-notes-skip]')
    ? [n, o]
    : null;
}
function charBox(n, i) {
  // the box of the character at i of a text node (its first box), or null
  if (i < 0 || i >= n.nodeValue.length) return null;
  var r = document.createRange();
  r.setStart(n, i);
  r.setEnd(n, i + 1);
  var rs = r.getClientRects();
  for (var k = 0; k < rs.length; k++) if (rs[k].height > 0.5) return rs[k];
  return null;
}
function lineCharAt(cx, cy) {
  // [text node, offset, its box] of a visible character on the line at cy nearest to cx, or null
  var W = document.documentElement.clientWidth,
    H = innerHeight,
    step = 12;
  var at = function (x, y) {
    var c = textCaret(Math.max(0, Math.min(W - 1, x)), Math.max(0, Math.min(H - 1, y)));
    if (!c) return null;
    var t = c[0].nodeValue,
      i = Math.min(c[1], t.length - 1);
    for (var d = 0; d < 40; d++) {
      // the nearest character that is not a space (a space at the end of a line has no box there)
      if (i - d >= 0 && /\S/.test(t[i - d])) {
        var b1 = charBox(c[0], i - d);
        if (b1 && y >= b1.top - 3 && y <= b1.bottom + 3) return [c[0], i - d, b1];
      }
      if (i + d < t.length && /\S/.test(t[i + d])) {
        var b2 = charBox(c[0], i + d);
        if (b2 && y >= b2.top - 3 && y <= b2.bottom + 3) return [c[0], i + d, b2];
      }
    }
    return null;
  };
  var offs = [0, -6, 6, -12, 12, -18, 18, -24, 24, -36, 36];
  for (var k = 0; k < offs.length; k++) {
    var y = cy + offs[k];
    for (var x = cx; x >= 0; x -= step) {
      var f = at(x, y);
      if (f) return f;
    }
    for (x = cx + step; x < W; x += step) {
      var g = at(x, y);
      if (g) return g;
    }
  }
  return null;
}
function offIn(el, node, i) {
  // the offset of (node, i) in el's text
  var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT),
    k = 0;
  while (w.nextNode()) {
    if (w.currentNode === node) return k + i;
    k += w.currentNode.nodeValue.length;
  }
  return -1;
}
function nodeAt(el, off) {
  // [text node, offset] at an offset of el's text
  var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT),
    k = 0;
  while (w.nextNode()) {
    var L = w.currentNode.nodeValue.length;
    if (off < k + L) return [w.currentNode, off - k];
    k += L;
  }
  return null;
}
function textRight(b) {
  var r = b.getBoundingClientRect(),
    cs = getComputedStyle(b);
  return [r.left + (parseFloat(cs.paddingLeft) || 0), r.right - (parseFloat(cs.paddingRight) || 0)];
}
function iconAt(n) {
  // the icon's centre on the page (document coordinates), or null (its element hidden or gone)
  var ic = n.icon;
  if (!ic) return null;
  if (ic.t) {
    var e = elOf(ic.t[0], ic.t[1]),
      at = e && nodeAt(e, ic.t[2]),
      bx = at && charBox(at[0], at[1]);
    if (!bx) return null;
    var lr = textRight(lineBlock(at[0].parentElement)),
      x =
        ic.h === 'r'
          ? lr[1] + ic.dx
          : ic.h === 'l'
            ? lr[0] + ic.dx
            : ic.dxc != null
              ? Math.max(lr[0], Math.min(lr[1], bx.left + ic.dxc))
              : lr[0] + ic.fx * (lr[1] - lr[0]);
    x = Math.max(markSize() / 2, Math.min(document.documentElement.clientWidth - markSize() / 2, x));
    return { x: x + scrollX, y: (bx.top + bx.bottom) / 2 + ic.dy + scrollY };
  }
  var el = iconEl(ic);
  if (!el || !el.getClientRects().length) return null;
  var r = el.getBoundingClientRect();
  if (ic.ox != null) return { x: r.left + scrollX + ic.ox, y: r.top + scrollY + ic.oy }; // px from the element's corner (the review's L2)
  return { x: r.left + scrollX + ic.fx * r.width, y: r.top + scrollY + ic.fy * r.height };
}
var OWN = '.pnt-dlg, .psc-panel, .spm-panel, .cpm-panel, .pc-ns, .pnt-fly, .pnt-plus, .fnd-bar, dialog';
function setIcon(n, cx, cy) {
  // cx, cy: the icon's new centre in the window
  n.icon = iconSpecAt(cx, cy);
  n.updated = stamp(n);
  save();
  drawMarks();
}
function iconSpecAt(cx, cy) {
  // the place of an icon whose centre is let go at a window point (see iconAt)
  if (layer) layer.style.visibility = 'hidden';
  var c = null;
  try {
    c = lineCharAt(cx, cy);
  } finally {
    if (layer) layer.style.visibility = '';
  }
  if (c) {
    // the character's offset in the text of the nearest element with an id (not a child path: a host that wraps or unwraps spans
    // inside it, word marks or find highlights, does not move the icon; the review's L11)
    var pe = c[0].parentElement,
      anc = pe.closest('[id]');
    if (anc === root) anc = null;
    var base = anc || document.body,
      off = offIn(base, c[0], c[1]),
      lr = textRight(lineBlock(pe));
    var spec = { t: [anc ? anc.id : '', [], off], dy: Math.round(cy - (c[2].top + c[2].bottom) / 2) };
    if (cx >= lr[1]) {
      spec.h = 'r';
      spec.dx = Math.round(cx - lr[1]);
    } else if (cx <= lr[0]) {
      spec.h = 'l';
      spec.dx = Math.round(cx - lr[0]);
    } else {
      spec.h = 'f';
      spec.fx = Math.round(((cx - lr[0]) / Math.max(1, lr[1] - lr[0])) * 1000) / 1000;
      spec.dxc = Math.round(cx - c[2].left);
    } // over a word: kept from that word (the review's L1)
    return spec;
  }
  if (layer) layer.style.visibility = 'hidden';
  var e = document.elementFromPoint(
    Math.max(0, Math.min(cx, innerWidth - 1)),
    Math.max(0, Math.min(cy, innerHeight - 1))
  );
  if (layer) layer.style.visibility = '';
  if (!e || e === root || (e.closest && e.closest(OWN))) e = document.body;
  // without text near the drop point: px from the corner of the element under it (a share of <body> moved with the page's height: the
  // list's new row put the icon 25 px lower; the review's L2)
  var q = pathOf(e),
    r = e.getBoundingClientRect();
  return { id: q[0], path: q[1], ox: Math.round(cx - r.left), oy: Math.round(cy - r.top) };
}
function resetIcon(id) {
  var n = byId(id);
  if (!n || !n.icon) return;
  delete n.icon;
  n.updated = stamp(n);
  save();
  drawMarks();
}
// Reset All Icon Positions (at the top of the Sticky Notes list): every moved icon back beside its note's place; Undo brings the
// positions back (ui-template §10.11)
function resetIcons() {
  var was = notes
    .filter(function (n) {
      return n.icon;
    })
    .map(function (n) {
      return [n, n.icon];
    });
  if (!was.length) return 0;
  was.forEach(function (w) {
    delete w[0].icon;
    w[0].updated = stamp(w[0]);
  });
  save();
  drawMarks();
  drawLists();
  PC.notify(mt('Icon positions reset ({n})', { n: was.length }), {
    lang: lang(),
    undo: function () {
      was.forEach(function (w) {
        if (notes.indexOf(w[0]) >= 0) {
          w[0].icon = w[1];
          w[0].updated = stamp(w[0]);
        }
      });
      save();
      drawMarks();
      drawLists();
    },
  });
  return was.length;
}
