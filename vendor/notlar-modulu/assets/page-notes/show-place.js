// show-place.js - a note's words marked while its icon is pointed at; going to a note's place

// the noted words marked (CSS Custom Highlight; the text is not changed) while the icon is pointed at, has the focus or shows its
// preview: the link between an icon and its words stays visible (Google Docs, Word; the review's M8)
var shownPlace = null;
function showPlace(id) {
  var r = id && ranges[id];
  if (!HL || !r) return;
  shownPlace = id;
  clearTimeout(flash.t);
  CSS.highlights.set('pnt-place', new Highlight(r));
}
function hidePlace(id) {
  if (!HL || (id && shownPlace !== id)) return;
  if (PV && PV.isOpen() && PV.trigger() && PV.trigger().dataset.id === shownPlace && id !== 'force') return;
  shownPlace = null;
  CSS.highlights.delete('pnt-place');
}
document.addEventListener('pointerover', function (e) {
  var m = e.target.closest && e.target.closest('.pnt-mark');
  if (m && layer && layer.contains(m)) showPlace(m.dataset.id);
});
document.addEventListener('pointerout', function (e) {
  var m = e.target.closest && e.target.closest('.pnt-mark');
  if (
    m &&
    layer &&
    layer.contains(m) &&
    !(e.relatedTarget && m.contains(e.relatedTarget)) &&
    document.activeElement !== m
  )
    hidePlace(m.dataset.id);
});
document.addEventListener('focusin', function (e) {
  var m = e.target.closest && e.target.closest('.pnt-mark');
  if (m && layer && layer.contains(m)) showPlace(m.dataset.id);
});
document.addEventListener('focusout', function (e) {
  var m = e.target.closest && e.target.closest('.pnt-mark');
  if (m && layer && layer.contains(m)) hidePlace(m.dataset.id);
});
function flash(id) {
  var r = ranges[id];
  if (!r) return;
  if (HL) {
    CSS.highlights.set('pnt-place', new Highlight(r));
    clearTimeout(flash.t);
    flash.t = setTimeout(function () {
      CSS.highlights.delete('pnt-place');
    }, 2400);
  }
}

// ---- going to a note's place
function go(id) {
  var r = ranges[id];
  if (!r) return false;
  if (!r.getClientRects().length) {
    // a hidden part: closed <details> open, the host shows the rest
    var node = r.startContainer.parentElement;
    for (var d = node.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true;
    if (cfg.reveal && !r.getClientRects().length)
      try {
        cfg.reveal(node);
      } catch (e) {
        console.error(e);
      }
    drawMarks();
  }
  var b = r.getBoundingClientRect(),
    hd = document.querySelector(cfg.bar || 'header'),
    top = hd ? Math.max(0, hd.getBoundingClientRect().bottom) : 0;
  PC.places.ownScroll(300);
  window.scrollBy({ top: b.top - top - (innerHeight - top) / 3, behavior: 'instant' });
  flash(id);
  drawMarks();
  var m = markOf(id);
  if (m) m.focus({ preventScroll: true });
  return true;
}
