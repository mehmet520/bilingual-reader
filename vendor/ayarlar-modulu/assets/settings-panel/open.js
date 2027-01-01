// open.js - open, close

function open(t) {
  if (!build()) return api;
  if (t && find(visibleTabs(), t)) {
    cur = t;
  }
  if (!isOpen) {
    panels.closeOthers(closeMe);
    back = document.activeElement;
    isOpen = true;
    el.hidden = false;
    scrim.hidden = !narrow();
    if (btn) btn.setAttribute('aria-expanded', 'true');
    root.classList.add('spm-open');
    modal(narrow());
  }
  render();
  keepTab();
  var tb = el.querySelector('.spm-tabs [aria-selected=true]');
  if (tb) tb.focus();
  return api;
}
function close(focusBack) {
  if (!isOpen) return api;
  infoOpen(false, true);
  isOpen = false;
  el.hidden = true;
  scrim.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
  root.classList.remove('spm-open');
  modal(false);
  var ed = el.querySelector('.spm-teditor:not([hidden])');
  if (ed) closeEditor(ed);
  var f = btn || back;
  if (focusBack && f && f.focus) f.focus();
  return api;
}
var closeMe = function () {
  close(false);
};
panels.add(closeMe, function () {
  return el;
});
