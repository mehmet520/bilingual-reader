// note-here.js - S without marked text: at which line the note is added

// S without a selection (ÖNERİ-526 a): the line under the mouse pointer; the pointer not over the text: the line where the reader last
// clicked (while it is in sight); else the paragraph with the focus, else the line being read (a third down the window, below the bar)
var lastClick = null,
  hover = null;
document.addEventListener(
  'pointerdown',
  function (e) {
    if (e.button || !e.isPrimary) return;
    var t = e.target;
    if (!t || !t.closest || t.closest(SKIP) || !scopeEl().contains(t)) {
      return;
    }
    lastClick = caretAt(e.clientX, e.clientY);
  },
  true
);
document.addEventListener(
  'pointermove',
  function (e) {
    hover = e.pointerType === 'touch' ? null : { x: e.clientX, y: e.clientY };
  },
  { passive: true, capture: true }
);
root.addEventListener('mouseleave', function () {
  hover = null;
});
function textAt(x, y) {
  // the paragraph under a window point (not a panel, a mark or the "+" over it)
  if (layer) layer.style.visibility = 'hidden';
  var e = document.elementFromPoint(x, y);
  if (layer) layer.style.visibility = '';
  return e && !(e.closest && e.closest(OWN)) ? blockAt(e) : null;
}
function readTop() {
  var hd = document.querySelector(cfg.bar || 'header');
  return hd ? Math.max(0, hd.getBoundingClientRect().bottom) : 0;
}
function noteHere() {
  if (selRange()) return add();
  var ln = null,
    b,
    y;
  if (hover && (b = textAt(hover.x, hover.y))) ln = lineAt(b, hover.y);
  if (!ln && lastClick && (y = caretY(lastClick)) != null && y >= readTop() && y <= innerHeight) {
    b = blockAt(lastClick.node.nodeType === 1 ? lastClick.node : lastClick.node.parentElement);
    if (b) ln = lineAt(b, y);
  }
  if (ln) return add(ln.range, '', ln.quote);
  var f = document.activeElement,
    fb = f && f !== document.body && blockAt(f);
  if (fb) return addAtBlock(fb);
  var top = readTop(),
    yr = top + (innerHeight - top) / 3;
  var bs = Array.prototype.filter.call(scopeEl().querySelectorAll(BLOCK), function (x) {
    return blockAt(x) === x;
  });
  for (var i = 0; i < bs.length; i++) {
    var rb = bs[i].getBoundingClientRect();
    if (rb.height && rb.bottom > yr) {
      var l2 = lineAt(bs[i], Math.max(yr, rb.top));
      return l2 ? add(l2.range, '', l2.quote) : addAtBlock(bs[i]);
    }
  }
  return null;
}
