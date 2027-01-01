// focus-back.js - where the focus goes when what had it is gone

// Without a place of its own the focus falls to the top of the page: who reads with the keyboard or a screen reader has lost the place. Used by the windows and the notices
var CONTROLS =
  'button, a[href], input:not([type="hidden"]), select, textarea, summary, [tabindex]:not([tabindex="-1"]), [contenteditable]:not([contenteditable="false"])';
// drawn and not inside closed <details>, whose content has a place on the page all the same
function seen(e) {
  return e.getClientRects().length > 0 && (!e.checkVisibility || e.checkVisibility({ visibilityProperty: true }));
}
function canFocus(e) {
  return !!e && e.isConnected && !e.disabled && !!e.focus && seen(e) && !e.closest('[inert]');
}
function nameIn(e) {
  return (e.getAttribute('aria-label') || e.textContent || '').trim();
}
// around(e) -> a function giving e while the focus can go there, else the same control drawn again (one of its name in the same window or section), else the control that stood after it, else the one before it (a deleted row of a list: the next row), else what stands
// in its place now (a list drawn again)
function around(e) {
  if (!e || e === document.body || !e.closest) return function () {};
  var win = e.closest('dialog, [role="dialog"]'),
    box = e.closest('dialog, [role="dialog"], aside, nav, section, main') || document.body,
    all = Array.prototype.slice.call(box.querySelectorAll(CONTROLS)),
    i = all.indexOf(e),
    near = [e].concat(all.slice(i + 1, i + 9), i > 0 ? all.slice(Math.max(0, i - 8), i).reverse() : []),
    name = nameIn(e),
    path = [];
  for (var p = e.parentElement; p && p !== document.body; p = p === (win || box) ? null : p.parentElement) path.push(p);
  return function () {
    if (canFocus(e)) return e;
    // what of its surroundings is still on the page, the nearest first
    var left = path.filter(function (p) {
      return p.isConnected;
    });
    var again =
      e.isConnected || !name || !left[0]
        ? []
        : [].filter.call(left[0].querySelectorAll(e.tagName), function (x) {
            return nameIn(x) === name;
          });
    var b = again.length === 1 && canFocus(again[0]) ? again[0] : near.find(canFocus);
    for (var k = 0; !b && k < left.length; k++) b = [].find.call(left[k].querySelectorAll(CONTROLS), canFocus);
    return b;
  };
}
// the control the reader was at before a notice: its button took the focus and goes with it. A press on the page beside every control gives the place up, as in the browser
var seat = null,
  finger = false;
document.addEventListener(
  'focusin',
  function (e) {
    if (!e.target.closest('.pc-ns')) seat = e.target;
  },
  true
);
document.addEventListener(
  'pointerdown',
  function (e) {
    finger = e.pointerType === 'touch';
    if (e.target.closest && !e.target.closest('.pc-ns, label, ' + CONTROLS)) seat = null;
  },
  true
);
// after a touch not into a field: the keyboard on the screen would open again
function toSeat() {
  if (canFocus(seat) && !(finger && editable(seat))) seat.focus({ preventScroll: true });
}
