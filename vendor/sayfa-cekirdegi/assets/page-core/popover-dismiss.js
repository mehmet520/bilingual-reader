// popover-dismiss.js - what closes it, and a click on a trigger

document.addEventListener(
  'pointerdown',
  function (e) {
    down = e.target;
  },
  true
);
// Tab past the box's last control (⇧ Tab before its first) closes it and goes on from the opener: the focus never falls behind an
// open box (WCAG 2.4.3, 2.4.11; the review's M4)
el.addEventListener('keydown', function (e) {
  if (e.key !== 'Tab' || !st.open) return;
  var f = [].filter.call(
    el.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'
    ),
    function (x) {
      return x.getClientRects().length;
    }
  );
  var a = document.activeElement,
    first = f[0] || el,
    last = f[f.length - 1] || el;
  if ((!e.shiftKey && (a === last || (a === el && !f.length))) || (e.shiftKey && (a === first || a === el))) {
    e.preventDefault();
    P.close('tab');
  }
});
// the page scrolls under the box (the text it covered comes out; the user's decision 28.12.2026): once the trigger has moved away the
// notch goes, once it is out of the window the box closes
var sT = 0;
addEventListener(
  'scroll',
  function () {
    if (!st.open || sT) return;
    sT = requestAnimationFrame(function () {
      sT = 0;
      if (!st.open || !st.anchor || (o.sheet && o.sheet())) return;
      var an = typeof st.anchor === 'function' ? st.anchor() : null,
        L = an
          ? lineOf(an)
          : st.trig && st.trig.nodeType === 1 && st.trig.isConnected
            ? st.trig.getBoundingClientRect()
            : null;
      if (!L) return;
      if (L.bottom < 0 || L.top > innerHeight) {
        P.close('scroll');
        return;
      }
      if (st.line && (Math.abs(L.top - st.line.top) > 2 || Math.abs(L.left - st.line.left) > 2))
        el.dataset.detached = '';
      else delete el.dataset.detached;
    });
  },
  { passive: true }
);
// light dismiss (§10.8): a press outside closes it; after a box opened on purpose that click does nothing else on the page
// … except on another trigger of the same kind (o.clickTarget): the press closes this box and its click opens the next one, so going from one
// to the next takes one click (a menu bar works like this); the open box's own trigger only closes it
var next = function (e) {
  var m = o.clickTarget ? o.clickTarget(e.target) : null;
  return m && m !== st.trig ? m : null;
};
lightDismiss(
  el,
  function (e) {
    P.close(next(e) ? 'other' : 'outside');
  },
  {
    when: function () {
      return st.open;
    },
    eat: function (e) {
      return !hoverHow() && !next(e);
    },
  }
);
if (o.open && o.clickTarget)
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || el.contains(e.target)) return;
    var m = o.clickTarget(e.target);
    if (!m) return;
    if (st.open && st.trig === m) {
      P.close('esc');
      return;
    } // the keyboard's click on the open box's trigger closes it
    var r = m.getBoundingClientRect();
    o.open(
      e.detail === 0 ? 'key' : 'click',
      m,
      e.detail === 0 ? r.left + r.width / 2 : e.clientX,
      e.detail === 0 ? r.top + r.height / 2 : e.clientY
    );
  });
document.addEventListener(
  'keydown',
  function (e) {
    if (e.key === 'Escape' && st.open) {
      e.stopPropagation();
      P.close('esc');
    }
  },
  true
);
// a box opened by the keyboard closes when the focus goes elsewhere, without taking it back (it would cover what gets the focus,
// WCAG 2.4.11; Claude L21)
document.addEventListener('focusin', function (e) {
  if (st.open && st.how === 'key' && !el.contains(e.target) && !(st.trig && st.trig.contains(e.target)))
    P.close('focus');
});
