// selection-events.js - when they come and go; the option key alone

function optAsk() {
  if (cfg.optionKey === false || dbl || !selIn() || dlg.open) return;
  clearTimeout(barT);
  hideBar();
  ask('save', target());
}
var onBar = function (t) {
  return t && t.closest && t.closest('.aib-bar');
};
document.addEventListener(
  'pointerdown',
  function (e) {
    lastPtr = e.pointerType;
    if (onBar(e.target)) return;
    down = true;
    dbl = false;
    clearTimeout(barT);
    hideBar();
  },
  true
);
document.addEventListener(
  'pointerup',
  function (e) {
    if (onBar(e.target)) return;
    down = false;
    upAt = { x: e.clientX, y: e.clientY, t: Date.now() };
    // a double-click only selects (the word meanings module may open its box on it); drawn on over more words, or a triple-click, it is a selection like any other
    if (dbl || e.detail >= 2) {
      dbl = !/\S\s+\S/.test(String(window.getSelection() || ''));
      if (dbl) {
        clearTimeout(barT);
        hideBar();
        return;
      }
    }
    var inUi = e.target.closest && e.target.closest('.aib-dlg,.aib-note,.aib-toasts,button,textarea,input,select');
    if (!inUi) {
      if (e.altKey) setTimeout(optAsk, 20);
      else soon(e.pointerType === 'touch' ? 600 : 350);
    }
  },
  true
);
document.addEventListener(
  'pointercancel',
  function () {
    down = false;
  },
  true
);
document.addEventListener(
  'mousedown',
  function (e) {
    if (e.detail >= 2 && !onBar(e.target)) dbl = true;
  },
  true
); // a pointer event does not count clicks, a mouse event does
document.addEventListener('keyup', function (e) {
  if (e.shiftKey && /Arrow|Home|End/.test(e.key)) {
    dbl = false;
    upAt = { x: -1e4, y: -1e4, t: 0 };
    soon(500);
  }
});
// ⌥ (Option) pressed and let go alone opens the window: with another key or a click in between (⌥ ⇧ → extends the selection, ⌥-click)
// nothing happens (Apple HIG: a system modifier keeps its meaning; Claude M4)
var altAlone = false;
document.addEventListener(
  'keydown',
  function (e) {
    if (e.key === 'Alt') {
      altAlone = !e.repeat ? !(e.shiftKey || e.ctrlKey || e.metaKey) && !down && !typing(e) : altAlone;
    } else altAlone = false;
  },
  true
);
document.addEventListener(
  'pointerdown',
  function () {
    altAlone = false;
  },
  true
);
document.addEventListener('keyup', function (e) {
  if (e.key === 'Alt') {
    var go = altAlone;
    altAlone = false;
    if (go && !e.shiftKey && !e.ctrlKey && !e.metaKey && !typing(e) && !PageCore.optionTaken()) optAsk();
  }
}); // ⌥ over a sticky note or a word with a meaning opens only that one's box
document.addEventListener('selectionchange', function () {
  if (down) return;
  var s = window.getSelection();
  if (!s || s.isCollapsed) {
    clearTimeout(barT);
    hideBar();
  } else if (!dbl && lastPtr !== 'mouse' && bar.hidden && Date.now() - upAt.t > 900) soon(600);
});
window.addEventListener(
  'scroll',
  function () {
    if (!bar.hidden && !down) {
      clearTimeout(barT);
      barT = setTimeout(placeBar, 150);
    }
  },
  { passive: true }
);
B.bar = bar;
