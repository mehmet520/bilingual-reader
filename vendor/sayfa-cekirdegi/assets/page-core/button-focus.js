// button-focus.js - a clicked button has the focus, in Safari too

// Safari gives a button no focus when it is clicked with the mouse, and takes it away from where it was: then Esc in the dialog the button opened could not give
// it back, and Enter went nowhere. The button gets it, as in the other browsers; not where the page kept the focus on purpose (a formatting button beside the
// text: its mousedown is taken), and not after a touch (the keyboard on the screen would close)
var pressed = null;
addEventListener(
  'mousedown',
  function (e) {
    pressed = e;
  },
  true
);
addEventListener(
  'click',
  function (e) {
    var p = pressed,
      b;
    pressed = null;
    if (!p || !e.detail || p.defaultPrevented || e.button || e.pointerType === 'touch' || !e.target.closest) return;
    b = e.target.closest('button,a[href],summary,input,select,[tabindex]');
    if (!b || b.disabled || b.contains(document.activeElement) || !b.contains(p.target)) return;
    b.focus({ preventScroll: true, focusVisible: false });
  },
  true
);
