// states.js - the states: closed, kept (beside the text), peek (over it); other views in the panel

function defWidth() {
  return DEF_W;
}
function maxWidth() {
  return Math.max(CLOSE_BELOW, innerWidth - minText());
}
function width() {
  if (innerWidth < PHONE) return innerWidth;
  var s = +store.get(WIDK);
  return s ? Math.round(Math.min(maxWidth(), Math.max(CLOSE_BELOW, s))) : Math.min(defWidth(), maxWidth());
}
function place() {
  if (!el || !state) {
    if (split) split.hidden = true;
    return;
  }
  var top = state === 'kept' ? 0 : barBottom(),
    w = width(); // kept: the whole height beside the moved page; Peek: under the bar
  el.style.top = top + 'px';
  el.style.width = w + 'px';
  root.style.setProperty('--cpm-w', w + 'px');
  root.style.setProperty('--cpm-top', top + 'px');
  placeSplit(w, top);
  tight();
}
// the divider: dragged (pointer), ← → (10 px, ⇧ 50 px), Home / End, Enter or a double-click: the default width
function placeSplit(w, top) {
  if (!split) {
    split = document.createElement('div');
    split.className = 'cpm-split';
    split.tabIndex = 0;
    split.setAttribute('role', 'separator');
    split.setAttribute('aria-orientation', 'vertical');
    split.setAttribute('aria-controls', uid);
    document.body.appendChild(split);
    var drag = null;
    split.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      e.preventDefault();
      split.setPointerCapture(e.pointerId);
      drag = { x: e.clientX, w: width() };
      split.classList.add('on');
      root.classList.add('cpm-resizing');
    });
    split.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var raw = drag.w + e.clientX - drag.x;
      drag.raw = raw;
      var w2 = Math.round(Math.min(maxWidth(), Math.max(CLOSE_BELOW, raw)));
      el.classList.toggle('cpm-will-close', raw < CLOSE_BELOW);
      setWidth(w2, true);
    });
    var end = function () {
      if (!drag) return;
      var d = drag;
      drag = null;
      split.classList.remove('on');
      root.classList.remove('cpm-resizing');
      el.classList.remove('cpm-will-close');
      if (d.raw != null && d.raw < CLOSE_BELOW) {
        store.remove(WIDK); // ☰ brings it back at the default width
        place();
        if (state === 'kept') openSet(false);
        setState('');
        if (btn) btn.focus();
        return;
      }
      if (d.raw != null) {
        store.set(WIDK, String(parseInt(el.style.width, 10)));
        place();
      }
    };
    split.addEventListener('pointerup', end);
    split.addEventListener('pointercancel', end);
    split.addEventListener('dblclick', function () {
      store.remove(WIDK);
      place();
    });
    split.addEventListener('keydown', function (e) {
      var st = e.shiftKey ? 50 : 10,
        w0 = width(),
        w2 = null;
      if (e.key === 'ArrowLeft') w2 = w0 - st;
      else if (e.key === 'ArrowRight') w2 = w0 + st;
      else if (e.key === 'Home') w2 = CLOSE_BELOW;
      else if (e.key === 'End') w2 = maxWidth();
      else if (e.key === 'Enter') {
        e.preventDefault();
        store.remove(WIDK);
        place();
        return;
      }
      if (w2 == null) return;
      e.preventDefault();
      setWidth(Math.round(Math.min(maxWidth(), Math.max(CLOSE_BELOW, w2))));
      store.set(WIDK, String(width()));
    });
  }
  split.hidden = innerWidth < PHONE;
  split.style.top = top + 'px';
  split.style.left = w - 4 + 'px';
  split.style.zIndex = state === 'kept' ? '21' : ''; // kept: just above the panel, not above the page's overlays
  splitLabel();
  split.setAttribute('aria-valuenow', String(w));
  split.setAttribute('aria-valuemin', String(CLOSE_BELOW));
  split.setAttribute('aria-valuemax', String(maxWidth()));
}
function splitLabel() {
  if (split) {
    split.setAttribute('aria-label', mt('Contents width'));
    split.title = mt('Drag to change the width of the contents; double-click: the default width (← →)');
    split.setAttribute('lang', lang());
  }
}
function chipLabel() {
  chip.textContent = mt('↩ Back');
  chip.title = mt('Goes back to where you were before the link');
  chip.setAttribute('lang', lang());
}
function setWidth(w, live) {
  if (!live) store.set(WIDK, String(w));
  else {
    el.style.width = w + 'px';
    root.style.setProperty('--cpm-w', w + 'px');
    split.style.left = w - 4 + 'px';
    split.setAttribute('aria-valuenow', String(w));
  }
  if (!live) place();
}
function modal(m) {
  // the phone's Peek: a modal dialog, the page behind it inert (the core's helper, ÖNERİ-523)
  el.setAttribute('role', m ? 'dialog' : 'navigation');
  if (m) el.setAttribute('aria-modal', 'true');
  else el.removeAttribute('aria-modal');
  PC.inertOthers(uid, m, el);
}
function setState(s, focus) {
  if (!build()) return;
  turn++;
  var was = state;
  if (s === 'kept' && isNarrow()) s = 'peek';
  if (was && view === 'toc') keptTop = el.scrollTop; // opened again, the panel comes back at the same place (§2)
  if (s === 'peek' && was !== 'peek') {
    PC.panels.closeOthers(closePeek);
    if (!el.contains(document.activeElement)) back = document.activeElement;
  }
  state = s;
  if (!s) view = 'toc'; // a closed panel opens on Contents again, whatever it showed last: ☰ is named Contents (WCAG 2.4.6, 4.1.2)
  el.classList.remove('closing', 'picked-wait');
  var splitFocus = split && document.activeElement === split;
  el.hidden = !s;
  el.classList.toggle('kept', s === 'kept');
  el.classList.toggle('peek', s === 'peek');
  if (!s && split) {
    split.hidden = true;
    split.classList.remove('on');
    root.classList.remove('cpm-resizing');
  }
  root.classList.toggle('cpm-kept', s === 'kept');
  root.classList.toggle('cpm-open', !!s);
  if (s) {
    if (!was || view === 'toc' || s !== was) render();
    place();
    if (!was && view === 'toc') {
      scrollPanel(keptTop);
      byReader = false;
      mark(true);
    }
  }
  modal(s === 'peek' && innerWidth < PHONE);
  if (btn) btn.setAttribute('aria-expanded', String(!!s));
  if (s && focus) {
    var a = el.querySelector('.cpm-a.cur') || el.querySelector('.cpm-a') || el.querySelector('h2');
    if (a) {
      a.focus({ preventScroll: true });
      if (a.classList.contains('cpm-a')) reveal(a);
    }
  }
  if (!s && was && focusAfter) {
    focusAfter.focus({ preventScroll: true });
    focusAfter = null;
  } else if (!s && was && (el.contains(document.activeElement) || splitFocus)) {
    var f = back && back.isConnected ? back : btn;
    if (f && f.focus) f.focus();
  }
  if (cfg.onState)
    try {
      cfg.onState(s, was);
    } catch (e) {
      console.error(e);
    }
  try {
    window.dispatchEvent(new Event('resize'));
  } catch (e) {} // the text column changed width: the host's own measures follow
}
// a chosen row lights up, then the panel slides away (ui-template.md §2: "kısa animasyonla"). turn: what was opened or shown in the meantime is not closed by it
var turn = 0;
function closeAnimated(a) {
  if (state !== 'peek') return;
  if (a) a.classList.add('picked');
  var r = reduce(),
    s0 = el,
    mine = turn;
  setTimeout(
    function () {
      if (turn !== mine) return;
      s0.classList.add('closing');
      setTimeout(
        function () {
          if (turn === mine) setState('');
        },
        r ? 0 : 230
      );
    },
    r ? 120 : 160
  );
}
function closePeek() {
  if (state === 'peek') setState('');
}
PC.panels.add(closePeek);
function toggleKeep() {
  // ⌃ ⌘ S (Finder's Show Sidebar): kept open ↔ closed; a narrow window: peek
  if (isNarrow()) {
    setState(state ? '' : 'peek', true);
    return;
  }
  if (state === 'kept') {
    openSet(false);
    setState('', false);
  } else {
    keepSet(true);
    openSet(true);
    setState('kept', state !== 'peek');
  }
}
// ☰: open in the last mode (📌 pressed: beside the text, else over it), or close; the mode does not change (ÖNERİ-522 A)
function toggleOpen(kb) {
  if (state) {
    if (state === 'kept') openSet(false);
    setState('');
    return;
  }
  if (keepPref() && !isNarrow()) {
    openSet(true);
    setState('kept', !!kb);
  } else setState('peek', true);
}
function togglePeek(kb) {
  // C: for a moment; with the panel kept open it takes the focus there
  if (state === 'kept') {
    if (view !== 'toc') show('toc');
    var a = el.querySelector('.cpm-a.cur') || el.querySelector('h2');
    if (a) a.focus();
    return;
  }
  if (state === 'peek') {
    setState('');
    return;
  }
  setState('peek', true);
}

// ---- other views in the same panel (help, lists): "‹ Contents" goes back
function addView(v) {
  views[v.id] = v;
  return api;
}
function show(id) {
  if ((id !== 'toc' && !views[id]) || !build()) return api;
  view = id;
  turn++;
  el.classList.remove('closing');
  if (!state) setState(keepPref() && !isNarrow() ? 'kept' : 'peek', false);
  else render();
  var h = el.querySelector(id === 'toc' ? '.cpm-a.cur, h2' : 'h2');
  if (h) h.focus();
  setAt = el.scrollTop;
  return api;
}
