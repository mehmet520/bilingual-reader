// popover-box.js - the element, its state, the trigger's tooltip

o = o || {};
var el = o.el || document.createElement('div'),
  st = { open: false, trig: null, how: '', anchor: null, line: null },
  held = null,
  cT = 0,
  seq = 0,
  done = Promise.resolve(),
  stopAU = null,
  hovering = null,
  down = null;
el.classList.add('pc-pop');
if (o.className)
  o.className.split(/\s+/).forEach(function (c) {
    if (c) el.classList.add(c);
  });
el.setAttribute('role', o.role || 'dialog');
if (o.role !== 'tooltip' && !el.hasAttribute('tabindex')) el.tabIndex = -1;
if (o.label) el.setAttribute('aria-label', o.label);
if (POPSUP) el.setAttribute('popover', 'manual');
else el.hidden = true;
if (!el.id) el.id = 'pc-pop-' + ++PN;
// the trigger's title held back while the box is open (and when ⌥ is pressed over it), so the browser's tooltip never covers it
function hold(t) {
  if (held && held !== t) unhold();
  if (t && t.nodeType === 1 && t.hasAttribute('title')) {
    t.dataset.pcTitle = t.getAttribute('title');
    t.removeAttribute('title');
    held = t;
  } else if (t && t.dataset && t.dataset.pcTitle != null) held = t;
}
function unhold() {
  var t = held;
  held = null;
  if (t && t.dataset && t.dataset.pcTitle != null) {
    if (!t.hasAttribute('title')) t.setAttribute('title', t.dataset.pcTitle);
    delete t.dataset.pcTitle;
  }
}
var hoverHow = function () {
  return st.how === 'hover' || st.how === 'alt';
};
