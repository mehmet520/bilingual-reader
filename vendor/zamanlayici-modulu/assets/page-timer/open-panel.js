// open-panel.js - open, close, clicks and keys in the panel

// the panel: under the chip at the right (desktop), a bottom sheet on a phone (CSS, < 600 px)
function place() {
  if (!panel) return;
  var a = chip && !chip.hidden && chip.isConnected ? chip.getBoundingClientRect() : null;
  var hd = a
    ? null
    : (typeof cfg.anchor === 'string' ? document.querySelector(cfg.anchor) : cfg.anchor) ||
      document.querySelector('header');
  var top = a ? a.bottom + 6 : hd ? Math.max(0, hd.getBoundingClientRect().bottom) + 6 : 12;
  panel.style.top = Math.round(top) + 'px';
  panel.style.setProperty('--ptm-top', Math.round(top) + 'px');
  panel.style.right = a ? Math.max(8, Math.round(innerWidth - a.right)) + 'px' : '12px';
}
function isOpen() {
  return !!panel && !panel.hidden;
}
function open() {
  build();
  if (!panel) return api;
  if (isOpen()) {
    focusFirst();
    return api;
  }
  PC.panels.closeOthers(closeQuiet);
  panel.hidden = false;
  chip.setAttribute('aria-expanded', 'true');
  draw(true);
  place();
  focusFirst();
  tick();
  return api;
}
function focusFirst() {
  var f = [$('.ptm-main'), $('[data-act="reset"]'), $('.ptm-x')].filter(function (b) {
    return b && !b.hidden && !b.disabled;
  })[0];
  if (f) f.focus({ preventScroll: true });
}
function close(back) {
  if (!isOpen()) return api;
  var had = panel.contains(document.activeElement);
  panel.hidden = true;
  chip.setAttribute('aria-expanded', 'false');
  if (back !== false && had) {
    var t =
      !chip.hidden && chip.isConnected
        ? chip
        : typeof cfg.returnFocus === 'function'
          ? cfg.returnFocus()
          : cfg.returnFocus
            ? document.querySelector(cfg.returnFocus)
            : null;
    if (t && t.focus) t.focus({ preventScroll: true });
  }
  tick();
  return api;
}
function closeQuiet() {
  close(false);
}
function toggle() {
  return isOpen() ? close() : open();
}
function onClick(e) {
  var b = e.target.closest('button');
  if (!b || !panel.contains(b) || b.disabled) return;
  if (b.dataset.mode) {
    setMode(b.dataset.mode);
    return;
  }
  if (b.dataset.pre) {
    setDur(+b.dataset.pre * 60);
    return;
  }
  var a = b.dataset.act;
  if (a === 'close') close();
  else if (a === 'main') {
    var s = status();
    if (s === 'ended') {
      gesture();
      goNext();
    } else startPause('panel');
    keepFocus();
  } else if (a === 'reset') {
    reset(null, 'panel');
    keepFocus();
  } else if (a === 'add1') add(60);
  else if (a === 'add5') add(300);
  else if (a === 'lap') lap();
}
// after Start / Reset the button under the focus may hide: the focus goes to the panel's first button
function keepFocus() {
  setTimeout(function () {
    var a = document.activeElement;
    if (isOpen() && (!a || a === document.body || a.hidden || a.disabled || !panel.contains(a))) focusFirst();
  }, 0);
}
function onInput(e) {
  if (!e.target.classList.contains('ptm-h') && !e.target.classList.contains('ptm-m')) return;
  var h = Math.max(0, Math.min(23, Math.floor(+$('.ptm-h').value || 0))),
    m = Math.max(0, Math.min(59, Math.floor(+$('.ptm-m').value || 0)));
  setDur((h * 60 + m) * 60 || 60);
}
function onKey(e) {
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    close();
    return;
  }
  var r = e.target.closest && e.target.closest('[role="radio"]');
  if (r && /^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Home|End)$/.test(e.key)) {
    var bs = [].slice.call($('.ptm-modes').querySelectorAll('[data-mode]')).filter(function (b) {
        return !b.disabled;
      }),
      i = bs.indexOf(r);
    if (!bs.length || i < 0) return;
    i =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? bs.length - 1
          : (i + (/Left|Up/.test(e.key) ? -1 : 1) + bs.length) % bs.length;
    e.preventDefault();
    setMode(bs[i].dataset.mode);
    var nb = $('[data-mode="' + bs[i].dataset.mode + '"]');
    if (nb) nb.focus();
  }
  if (e.key === 'Enter' && (e.target.classList.contains('ptm-h') || e.target.classList.contains('ptm-m'))) {
    e.preventDefault();
    onInput(e);
    startPause('panel');
    keepFocus();
  }
}
