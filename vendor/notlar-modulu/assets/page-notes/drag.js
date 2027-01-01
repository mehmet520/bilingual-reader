// drag.js - an icon dragged or moved by keys; a click opens the note

// the marks open their note; dragged, the icon goes where it is let go (anywhere on the page: in the text, beside a heading, in a
// margin); the note's place stays (the reader's decision, 27.12.2026). ⌥ + arrow keys move it too (WCAG 2.5.7), 8 px a step
// (⇧: 40 px); Reset Icon Position in the note window puts it back
var drag = null;
// on a touch screen a long press (450 ms) starts the drag, the icon lifts (touch-action: none on it, so the browser does not take the
// touch for scrolling); a short tap opens the note (the review's M5; Apple HIG: drag after a long press; WCAG 2.5.7 keeps ⌥ + arrows)
document.addEventListener('pointerdown', function (e) {
  var m = e.target.closest && e.target.closest('.pnt-mark');
  if (!m || !layer || !layer.contains(m) || e.button) return;
  var b0 = m.getBoundingClientRect();
  drag = {
    m: m,
    id: m.dataset.id,
    x: e.clientX,
    y: e.clientY,
    moved: false,
    l: parseFloat(m.style.left),
    t: parseFloat(m.style.top),
    cx: b0.left + b0.width / 2,
    cy: b0.top + b0.height / 2,
    touch: e.pointerType === 'touch',
    ready: e.pointerType !== 'touch',
  };
  if (drag.touch) {
    var d0 = drag;
    d0.timer = setTimeout(function () {
      if (drag === d0) {
        d0.ready = true;
        m.classList.add('pnt-dragging');
      }
    }, 450);
  }
  try {
    m.setPointerCapture(e.pointerId);
  } catch (er) {}
});
document.addEventListener('pointermove', function (e) {
  if (!drag) return;
  var dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  if (!drag.ready) {
    if (Math.abs(dx) + Math.abs(dy) > 10) {
      clearTimeout(drag.timer);
      drag = null;
    }
    return;
  } // a touch that moves before the long press: no drag
  if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
  drag.moved = true;
  drag.m.classList.add('pnt-dragging');
  drag.m.style.left = drag.l + dx + 'px';
  drag.m.style.top = drag.t + dy + 'px';
});
document.addEventListener('pointerup', function (e) {
  if (!drag) return;
  var d = drag;
  drag = null;
  clearTimeout(d.timer);
  if (!d.moved) {
    if (d.touch && d.ready) {
      d.m.classList.remove('pnt-dragging');
      dragEnd = Date.now();
    }
    return;
  }
  // the drop point from the pointer, not from the dragged element: the icons may have been drawn again meanwhile (a resize, the
  // list), and a detached element measures 0, 0 (the icon went to the page's first line)
  var n = byId(d.id);
  if (n) setIcon(n, d.cx + e.clientX - d.x, d.cy + e.clientY - d.y);
  else drawMarks();
  dragEnd = Date.now();
  var m2 = markOf(d.id);
  if (m2) m2.focus({ preventScroll: true });
});
// a touch the browser took over (a scroll) ends the drag where it began: the next press elsewhere never moves the icon (Gemini 19)
document.addEventListener('pointercancel', function () {
  if (drag) {
    drag = null;
    drawMarks();
  }
});
document.addEventListener('keydown', function (e) {
  var m = e.target && e.target.closest && e.target.closest('.pnt-mark');
  if (!m || !layer || !layer.contains(m) || !e.altKey || e.metaKey || e.ctrlKey) return;
  var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!d) return;
  e.preventDefault();
  var n = byId(m.dataset.id),
    r = m.getBoundingClientRect(),
    st = e.shiftKey ? 40 : 8;
  if (!n) return;
  var was = PV && PV.isOpen() && PV.trigger() && PV.trigger().dataset.id === n.id;
  setIcon(n, r.left + r.width / 2 + d[0] * st, r.top + r.height / 2 + d[1] * st);
  var m2 = markOf(n.id);
  if (m2) {
    m2.focus({ preventScroll: true });
    PC.places.ownScroll(300);
    if (m2.scrollIntoView) m2.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (was) preview(m2, 'key');
  } // the preview follows the icon
});
var dragEnd = 0; // the click that ends a drag does not open the note
document.addEventListener('click', function (e) {
  var m = e.target.closest && e.target.closest('.pnt-mark');
  if (m && layer && layer.contains(m) && Date.now() - dragEnd > 400) {
    if (PV) PV.close('open');
    edit(m.dataset.id);
  }
});
