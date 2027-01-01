// plus.js - the + beside a line

// a note without a selection: a "+" at the line under the pointer (on touch: the line tapped), in the next free place of that
// line right of the text (right of its icons; ÖNERİ-531): a click keeps a note at that line, its icon exactly where the + was (ÖNERİ-509)
function blockAt(t) {
  var b = t && t.closest && t.closest(BLOCK);
  return b && scopeEl().contains(b) && !b.closest(SKIP) && clean(b.textContent).length >= 2 ? b : null;
}
function showPlus(b, y) {
  if (cfg.plus === false) return;
  if (!plus) {
    plus = document.createElement('button');
    plus.type = 'button';
    plus.className = 'pnt-plus';
    plus.setAttribute('data-notes-skip', '');
    document.body.appendChild(plus);
    plus.addEventListener('click', function () {
      var t = plus._b,
        near = plus.getBoundingClientRect();
      plus.hidden = true;
      if (!t || !t.isConnected) return;
      var ln = lineAt(t, plus._y - scrollY);
      if (ln) add(ln.range, '', ln.quote, near);
      else addAtBlock(t, near);
    });
  }
  var ln = b && lineAt(b, y),
    bx = ln && lineBox(ln.range);
  if (!bx) {
    plus.hidden = true;
    plus._b = null;
    return;
  }
  var S = markSize(),
    p = freeSlot(bx, lineStep(ln.range, S), slots, geom());
  plus.innerHTML = icon('plus');
  plus.setAttribute('aria-label', mt('Add a Note to This Line'));
  plus.title = mt('Keeps a note at this line');
  var po = coarse() ? (S - 22) / 2 : 0; // touch: the 22 px circle in the middle of its 44 px place (its hit area is 44 px)
  plus.style.left = p[0] + po + 'px';
  plus.style.top = p[1] + po + 'px';
  plus.hidden = false;
  plus._b = b;
  plus._y = (bx.top + bx.bottom) / 2 + scrollY;
  plus._band = [bx.top + scrollY, bx.bottom + scrollY];
}
// the pointer on its way from the line to the "+" (across the margin) keeps it: it vanished before the mouse reached it
function towardPlus(e) {
  if (!plus || plus.hidden || !plus._b || !plus._b.isConnected) return false;
  var p = plus.getBoundingClientRect(),
    b = plus._b.getBoundingClientRect();
  return (
    e.clientY >= Math.min(b.top, p.top) - 8 &&
    e.clientY <= Math.max(b.bottom, p.bottom) + 8 &&
    e.clientX >= b.left &&
    e.clientX <= p.right + 12
  );
}
function sameLine(b, e) {
  var y = e.clientY + scrollY;
  return plus && !plus.hidden && plus._b === b && plus._band && y >= plus._band[0] - 1 && y <= plus._band[1] + 1;
}
document.addEventListener(
  'pointermove',
  function (e) {
    if (e.pointerType === 'touch' || drag) return;
    if (plus && (e.target === plus || plus.contains(e.target))) return;
    var b = blockAt(e.target);
    if (!b && towardPlus(e)) return;
    if (!b) {
      if (plus && !plus.hidden) showPlus(null);
      return;
    }
    if (!sameLine(b, e)) showPlus(b, e.clientY);
  },
  { passive: true }
);
document.addEventListener('pointerup', function (e) {
  if (e.pointerType === 'touch' && !selRange()) {
    var b = blockAt(e.target);
    if (b) showPlus(b, e.clientY);
  }
});
