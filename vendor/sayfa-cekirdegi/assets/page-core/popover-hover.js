// popover-hover.js - the pointer that rests, ⌥

var M = function () {
  return o.mode ? o.mode() : 'hover';
};
// hover (WCAG 1.4.13): after the pointer rests on a trigger (500 ms; in the ⌥ mode at once while ⌥ is held); not while text is being
// selected, a button is down or the page scrolls. Another trigger while a hover box is open: the old one closes, the new one opens
if (o.open && o.hoverTarget) {
  var hT = 0,
    hw = null,
    lastScroll = 0,
    px = 0,
    py = 0,
    alt = false,
    tap = false;
  addEventListener(
    'scroll',
    function () {
      lastScroll = Date.now();
      clearTimeout(hT);
    },
    { passive: true }
  );
  // a selection stops the hover only where the pointer is over the selected text (the reader may select to copy, the boxes go on
  // opening elsewhere; the review's L6)
  var overSel = function () {
    var s = getSelection();
    if (!s || s.isCollapsed || !String(s).trim() || !s.rangeCount) return false;
    var rs = s.getRangeAt(0).getClientRects();
    for (var i = 0; i < rs.length; i++)
      if (px >= rs[i].left && px <= rs[i].right && py >= rs[i].top && py <= rs[i].bottom) return true;
    return false;
  };
  var quiet = function () {
    return Date.now() - lastScroll > 300 && !overSel();
  };
  var how = function () {
    return M() === 'alt' ? 'alt' : 'hover';
  };
  // the host may draw a trigger anew under the resting pointer (the sticky notes redraw their icons when the page's size changes): the
  // element now under the pointer takes its place; no pointermove tells it, so ⌥ or the rest of 500 ms would open nothing
  var fresh = function () {
    if (!hw || hw.isConnected) return;
    var u = px || py ? document.elementFromPoint(px, py) : null;
    hw = hovering = (u && !el.contains(u) && o.hoverTarget(u)) || null;
  };
  // a press of ⌥ is on purpose: it opens also right after the page scrolled (a hover waits until the page is still)
  var openNow = function (key) {
    fresh();
    if (hw && (key ? !overSel() : quiet()) && (M() !== 'alt' || alt) && !st.open) o.open(how(), hw, px, py);
  };
  document.addEventListener(
    'pointermove',
    function (e) {
      if (e.pointerType === 'touch' || (M() !== 'hover' && M() !== 'alt') || (o.canHover && !o.canHover())) return;
      px = e.clientX;
      py = e.clientY;
      alt = e.altKey;
      var inPop = el.contains(e.target),
        m = o.hoverTarget(e.target);
      if (hoverHow() && st.open && m && m !== hw && !inPop) {
        clearTimeout(cT);
        P.close('leave');
        hw = m;
        if (quiet() && (M() !== 'alt' || alt)) o.open(how(), m, px, py);
        return;
      }
      if (hoverHow() && st.open) {
        if (inPop || (m && m === hw)) {
          clearTimeout(cT);
          return;
        }
        clearTimeout(cT);
        cT = setTimeout(
          function () {
            if (hoverHow()) P.close('leave');
          },
          o.sheet && o.sheet() ? 1200 : 300
        );
      }
      if (m !== hw) {
        if (held === hw && !st.open) unhold();
        hw = m;
        clearTimeout(hT);
      }
      hovering = m;
      if (!m || e.buttons || st.open) return;
      clearTimeout(hT);
      hT = setTimeout(openNow, M() === 'alt' ? (alt ? 60 : 1e9) : 500);
    },
    { passive: true }
  );
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Alt') {
      tap = false;
      return;
    }
    if ((M() === 'alt' || M() === 'hover') && (!o.canHover || o.canHover())) {
      // the pointer over a trigger, or over the box a trigger opened
      var u = px || py ? document.elementFromPoint(px, py) : null;
      if (u && ((o.hoverTarget(u) && !overSel()) || (st.open && hoverHow() && el.contains(u)))) OPTION = true;
    }
    fresh();
    if (!hw) return;
    hold(hw); // ⌥ over a trigger: its tooltip goes, only the box shows (the user's request, 28.12.2026)
    if (M() === 'alt' && !e.repeat) {
      alt = tap = true;
      clearTimeout(hT);
      hT = setTimeout(function () {
        tap = false;
        openNow(true);
      }, 60);
    }
  });
  document.documentElement.addEventListener('mouseleave', function () {
    px = py = 0;
  });
  document.addEventListener('keyup', function (e) {
    if (e.key !== 'Alt') return;
    if (tap) {
      tap = false;
      clearTimeout(hT);
      openNow(true);
    } // a short press opens too
    alt = false;
  });
}
