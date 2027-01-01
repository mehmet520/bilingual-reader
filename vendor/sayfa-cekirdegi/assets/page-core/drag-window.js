// drag-window.js - a window moved and resized

// dragBox(e, how, handle, o): moving (how 'move') or resizing (n, s, e, w, ne, …) a floating window with the pointer from its title bar
// or an edge; o.el the window, o.minW/o.minH, o.move({x, y, w, h}, how) on every step (the module clamps and applies), o.end(how)
function dragBox(e, how, t, o) {
  if (e.button) return false;
  e.preventDefault();
  var r0 = o.el.getBoundingClientRect(),
    x0 = e.clientX,
    y0 = e.clientY,
    mw = o.minW || 0,
    mh = o.minH || 0;
  try {
    t.setPointerCapture(e.pointerId);
  } catch (er) {}
  var mv = function (ev) {
    var dx = ev.clientX - x0,
      dy = ev.clientY - y0,
      b = { x: r0.left, y: r0.top, w: r0.width, h: r0.height };
    if (how === 'move') {
      b.x += dx;
      b.y += dy;
    } else {
      if (how.indexOf('e') >= 0) b.w = Math.max(mw, r0.width + dx);
      if (how.indexOf('s') >= 0) b.h = Math.max(mh, r0.height + dy);
      if (how.indexOf('w') >= 0) {
        b.w = Math.max(mw, r0.width - dx);
        b.x = r0.right - b.w;
      }
      if (how.indexOf('n') >= 0) {
        b.h = Math.max(mh, r0.height - dy);
        b.y = r0.bottom - b.h;
      }
    }
    o.move(b, how);
  };
  var up = function () {
    t.removeEventListener('pointermove', mv);
    t.removeEventListener('pointerup', up);
    t.removeEventListener('pointercancel', up);
    if (o.end) o.end(how);
  };
  t.addEventListener('pointermove', mv);
  t.addEventListener('pointerup', up);
  t.addEventListener('pointercancel', up);
  return true;
}
