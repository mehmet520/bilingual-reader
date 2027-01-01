// popover-double-click.js - a double-click, a double tap

// a double-click drawn on over more words selects them (the system's way): no box; the word it marked stays marked, the box opens beside it; a finger's
// double tap has its own path below
var ptype = '',
  pX = null, // null: no press was seen (a tool for accessibility sends the double-click alone), so nothing was drawn on
  pY = 0;
document.addEventListener(
  'pointerdown',
  function (e) {
    ptype = e.pointerType;
    pX = e.clientX;
    pY = e.clientY;
  },
  true
);
if (o.open && o.dblclick)
  document.addEventListener('dblclick', function (e) {
    if (/\S\s+\S/.test(String(getSelection() || '')) || (o.touch && ptype === 'touch')) return;
    if (pX !== null && Math.hypot(e.clientX - pX, e.clientY - pY) > 6) return; // drawn on, over text that cannot be marked (Safari: the text of a button)
    o.open('dblclick', e.target, e.clientX, e.clientY);
  });
if (o.open && o.touch) {
  // a press that is held is no tap: it marks the word (the system's text selection with its own menu, as in Apple Books)
  var last = null,
    tD = 0;
  document.addEventListener(
    'pointerdown',
    function (e) {
      if (e.pointerType === 'touch') tD = Date.now();
    },
    true
  );
  document.addEventListener('pointercancel', function () {
    last = null;
  });
  document.addEventListener('pointerup', function (e) {
    if (e.pointerType !== 'touch') return;
    var now = Date.now();
    if (now - tD > 350) {
      last = null;
      return;
    }
    if (last && now - last.t < 350 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 30) {
      last = null;
      if (o.open('touch', e.target, e.clientX, e.clientY)) e.preventDefault();
      return;
    }
    last = { t: now, x: e.clientX, y: e.clientY };
  });
}
