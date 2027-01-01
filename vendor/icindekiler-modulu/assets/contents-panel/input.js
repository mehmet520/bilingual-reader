// input.js - presses, the keys inside the tree, the edge that is dragged

function go(id, a, kb) {
  var it = flat(null, []).filter(function (x) {
    return x.id === id;
  })[0];
  if (it && it.onSelect) {
    // a row that opens another view of the panel (Notes) keeps the panel open; any other closes Peek (Codex 30)
    var v0 = view;
    try {
      it.onSelect(it, api);
    } catch (e) {
      console.error(e);
    }
    if (view === v0) closeAnimated(a);
    return;
  }
  if (cfg.onNavigate && cfg.onNavigate(id, it) === true) {
    closeAnimated(a);
    return;
  }
  var t = document.getElementById(id);
  if (!t) return;
  var y = t.getBoundingClientRect().top + scrollY - barBottom() - 8;
  PC.places.ownScroll(300);
  window.scrollTo({ top: Math.max(0, y), behavior: reduce() ? 'auto' : 'instant' });
  try {
    history.replaceState(history.state, '', '#' + encodeURIComponent(id));
  } catch (e) {}
  if (state === 'peek' || kb) {
    // the focus goes to the part; behind a modal panel (phone) once the panel has closed
    if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
    if (el.getAttribute('aria-modal') === 'true') focusAfter = t;
    else t.focus({ preventScroll: true });
  }
  setTimeout(function () {
    mark(true);
  }, 30);
  closeAnimated(a);
}
function wire() {
  el.addEventListener(
    'scroll',
    function () {
      if (Math.abs(el.scrollTop - setAt) > 1) {
        setAt = el.scrollTop;
        byReader = true;
      }
    },
    { passive: true }
  );
  el.addEventListener('click', function (e) {
    var t = e.target,
      a;
    if (t.closest('.cpm-x')) {
      // ✕: a view goes back to a kept Contents; Close also ends Keep Open
      if (view !== 'toc' && state === 'kept') {
        show('toc');
        return;
      }
      if (state === 'kept') openSet(false); // the mode stays: ☰ opens it beside the text again (ÖNERİ-522 A)
      setState('');
      var f = back && back.isConnected ? back : btn;
      if (f && f.focus) f.focus();
      return;
    }
    if (t.closest('.cpm-back')) {
      show('toc');
      return;
    }
    if (t.closest('.cpm-keep')) {
      if (state === 'kept') {
        keepSet(false);
        setState('peek', false);
      } else {
        keepSet(true);
        openSet(true);
        setState('kept', false);
      }
      var k = el.querySelector('.cpm-keep');
      if (k) k.focus();
      return;
    }
    if (t.closest('.cpm-all')) {
      var open = [].some.call(el.querySelectorAll('.cpm-fold'), function (f) {
        return f.getAttribute('aria-expanded') === 'true';
      });
      foldable().forEach(function (x) {
        fold(x.id, open);
      });
      allLabel();
      return;
    }
    var fb = t.closest('.cpm-fold');
    if (fb) {
      fold(fb.dataset.id, fb.getAttribute('aria-expanded') === 'true');
      allLabel();
      return;
    }
    if ((a = t.closest('.cpm-a'))) {
      e.preventDefault();
      go(a.dataset.id, a, e.detail === 0);
    }
  });
  // tree keys: ↑ ↓ the next visible row, → opens a part, ← closes it (or goes to its part), Home End
  el.addEventListener('keydown', function (e) {
    var a = e.target.closest && e.target.closest('.cpm-a');
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (state === 'peek') {
        setState('');
      } else if (view !== 'toc') show('toc');
      else {
        var f = btn || back;
        if (f && f.focus) f.focus();
      }
      return;
    }
    if (e.key === 'Tab' && el.getAttribute('aria-modal') === 'true') {
      PC.trapTab(el, e);
      return;
    } // the core's Tab trap (ÖNERİ-523)
    if (!a) return;
    var vis = [].filter.call(el.querySelectorAll('.cpm-a'), function (x) {
        return x.offsetParent !== null;
      }),
      i = vis.indexOf(a),
      li = a.closest('.cpm-li'),
      id = a.dataset.id;
    var d = { ArrowDown: 1, ArrowUp: -1, Home: -1e3, End: 1e3 }[e.key];
    if (d) {
      e.preventDefault();
      vis[Math.max(0, Math.min(vis.length - 1, Math.abs(d) > 1 ? (d > 0 ? vis.length - 1 : 0) : i + d))].focus();
      return;
    }
    var fb2 = li.querySelector(':scope > .cpm-row > .cpm-fold'),
      ex = fb2 ? fb2.getAttribute('aria-expanded') : null;
    if (e.key === 'ArrowRight' && ex === 'false') {
      e.preventDefault();
      fold(id, false);
      allLabel();
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (ex === 'true') {
        fold(id, true);
        allLabel();
        return;
      }
      var up = li.parentNode.closest('.cpm-li');
      if (up) up.querySelector('.cpm-a').focus();
    }
  });
}
// Peek opened on purpose (☰, C) does not close when the pointer leaves it: only a chosen part, a click on the text, Esc or ✕ close it
// (Edge's Favorites flyout, Material's modal drawer; ÖNERİ-521 A)
// Light dismiss (§10.8, the page core's): with Peek open, a press that starts and ends outside only closes it; the page does not act
// on that click (wired in build())
