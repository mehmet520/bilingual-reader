// popover-show.js - P: show, place, close

// the focus goes into the box. Safari takes the marking off the page's text then: what was marked (the word of a double-click, to copy it) is marked again
function focusMarked() {
  var s = getSelection(),
    r = s && s.rangeCount && !s.isCollapsed ? s.getRangeAt(0).cloneRange() : null;
  el.focus({ preventScroll: true });
  if (r && s.isCollapsed) {
    s.removeAllRanges();
    s.addRange(r);
  }
}

var P = {
  el: el,
  POPOVER: POPSUP,
  isOpen: function () {
    return st.open;
  },
  trigger: function () {
    return st.trig;
  },
  how: function () {
    return st.how;
  },
  hovered: hoverHow,
  show: function (trigger, a, how) {
    var other = popOpen();
    if (other && other !== P) other.close('other');
    if (!el.isConnected) document.body.appendChild(el);
    if (st.open && st.trig && st.trig !== trigger && o.role === 'tooltip') st.trig.removeAttribute('aria-describedby');
    st.trig = trigger || null;
    st.how = how || 'click';
    st.anchor = a || st.anchor;
    st.side = null;
    hold(st.trig);
    clearTimeout(cT);
    if (!st.open) {
      st.open = true;
      if (POPSUP) {
        try {
          el.showPopover();
        } catch (e) {}
      } else el.hidden = false;
    }
    P.place();
    // a resized window places it again (Floating UI's autoUpdate; the page's scroll does not move it: the text under it comes out)
    var F = FUI();
    if (F && F.autoUpdate && !stopAU) {
      var first = true;
      stopAU = F.autoUpdate(
        vRect(0, 0, 0, 0, st.trig && st.trig.nodeType === 1 ? st.trig : document.body),
        el,
        function () {
          if (first) {
            first = false;
            return;
          }
          P.place();
        },
        { ancestorScroll: false, elementResize: false, layoutShift: false }
      );
    }
    if (o.role === 'tooltip' && st.trig) st.trig.setAttribute('aria-describedby', el.id);
    if (!hoverHow() && o.focus !== false && o.role !== 'tooltip') focusMarked();
    return P;
  },
  // placed again (the reader's position read at every showing); P.placed() -> a promise of the last placing (tests, hosts that
  // measure the box)
  place: function (a) {
    if (a) st.anchor = a;
    if (!st.open || !st.anchor) return P;
    var n = ++seq,
      an = typeof st.anchor === 'function' ? st.anchor() : st.anchor;
    if (o.sheet && o.sheet()) {
      sized(el, null);
      delete el.dataset.side;
      if (st.sideW !== innerWidth) {
        st.side = null;
        st.sideW = innerWidth;
      }
      st.side = placeSheet(el, an, st.side);
      done = Promise.resolve();
      return P;
    }
    delete el.dataset.sheet;
    if (an && !an.ctx && st.trig && st.trig.nodeType === 1) an.ctx = st.trig;
    st.line = lineOf(an);
    delete el.dataset.detached;
    // the last call wins: an earlier placing that ends later is not applied over it
    done = placePop(el, an, o.place ? o.place() : 'auto', function () {
      return n === seq;
    }).catch(function (e) {
      console.error(e);
    });
    return P;
  },
  placed: function () {
    return done;
  },
  // why: 'esc', 'outside', 'focus' (the focus went elsewhere), 'leave' (the pointer left), 'other' (another popover), a host's word
  close: function (why) {
    if (!st.open) return P;
    var t = st.trig,
      wasHover = hoverHow(),
      had = el.contains(document.activeElement);
    st.open = false;
    clearTimeout(cT);
    seq++;
    if (stopAU) {
      stopAU();
      stopAU = null;
    }
    if (POPSUP) {
      try {
        el.hidePopover();
      } catch (e) {}
    } else el.hidden = true;
    unhold();
    if (t && o.role === 'tooltip') t.removeAttribute('aria-describedby');
    st.trig = null;
    st.how = '';
    // the focus (the user's decision 28.12.2026, as the HTML popover and WAI-ARIA): Esc and × give it back to the opener; a click
    // outside leaves it where the reader clicked: on what the press went to when that takes the focus, else (the focus was in the
    // box) back to the opener; Tab past the box's end goes on from the opener; a hover box, a tooltip and a box the focus left take none
    if (why === 'outside') {
      var to =
        down && down.isConnected && down.closest
          ? down.closest(
              'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'
            )
          : null;
      if (to && !el.contains(to)) {
        try {
          to.focus({ preventScroll: true });
        } catch (e) {}
      } else if (had && t && t.isConnected && t.focus) t.focus({ preventScroll: true });
    } else if (
      (why === 'tab' ||
        (why === 'scroll' && had) ||
        (!wasHover && o.role !== 'tooltip' && why !== 'focus' && why !== 'other' && why !== 'scroll')) &&
      t &&
      t.isConnected &&
      t.focus
    ) {
      if (!t.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) t.tabIndex = -1;
      t.focus({ preventScroll: true });
    }
    if (o.onClose)
      try {
        o.onClose(why || '');
      } catch (e) {
        console.error(e);
      }
    return P;
  },
};
POPS.push(P);
