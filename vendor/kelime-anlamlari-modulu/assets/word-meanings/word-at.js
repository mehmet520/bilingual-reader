// word-at.js - the word under the pointer

// Any word of a segment (cfg.requests): the word at a point, for a word that is not marked. -> {w, node, i, lang} or null: the text's caret there
// widened to the word (Intl.Segmenter in the text's language), and the point on the word (a caret beside a line snaps to its last word)
// Under an invisible part of a formula (KaTeX's struts reach over the lines beside it and take the pointer) it is the word drawn at the point
wm.wordAt = function (x, y) {
  var n = null,
    o = 0,
    c,
    w = null;
  if (document.caretPositionFromPoint) {
    c = document.caretPositionFromPoint(x, y);
    if (c) {
      n = c.offsetNode;
      o = c.offset;
    }
  } else if (document.caretRangeFromPoint) {
    c = document.caretRangeFromPoint(x, y);
    if (c) {
      n = c.startContainer;
      o = c.startOffset;
    }
  }
  if (n && n.nodeType === 3 && n.parentElement)
    w = wordsIn(n).filter(function (g) {
      return o >= g.i && o <= g.i + g.w.length;
    })[0];
  if (w && drawnAt(n, w.i, w.i + w.w.length, x, y, 6))
    return Object.assign(w, { node: n, lang: langAt(n.parentElement) });
  return wordUnder(x, y);
};
// the word of an element drawn at a point, not one of a formula or code. For a button: the browser may give no text caret in it
function wordDrawn(el, x, y) {
  var tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT),
    t;
  while ((t = tw.nextNode())) {
    var q = t.parentElement.closest(cskip);
    if (!t.nodeValue.trim() || (q && q !== el && el.contains(q)) || !drawnAt(t, 0, t.nodeValue.length, x, y, 2))
      continue;
    var w = wordsIn(t).filter(function (g) {
      return drawnAt(t, g.i, g.i + g.w.length, x, y, 2);
    })[0];
    if (w) return Object.assign(w, { node: t, lang: langAt(t.parentElement) });
  }
  return null;
}
