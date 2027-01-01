// start.js - drawn again, in another language; the start

// After a change of the reader's choices: marks, lists, print options and the settings drawn again
wm.refresh = function () {
  fresh = false;
  var o = wm.isOpen();
  if (o) wm.close();
  wm.unmark();
  wm.mark();
  wm.buildLists();
  wm.printOptions();
};
// A new interface language: the texts the module made, again
wm.relabel = function () {
  wm.buildLists();
  wm.printOptions();
  wm.settings();
  Object.keys(UNDO).forEach(undoUi);
  tipText();
  var b = PP && PP.el; // the word popover: its Close and the host's buttons in the new language (Codex 39)
  if (b) {
    var x = b.querySelector('.wpop-close');
    if (x) x.setAttribute('aria-label', T('Close'));
    (cfg.actions || []).forEach(function (a) {
      var e = b.querySelector('[data-act="' + a.id + '"]');
      if (!e) return;
      e.textContent = T(a.label);
      if (a.title) e.title = T(a.title);
    });
    syncActs();
    if (wm.isOpen() && wm.current && wm.current.info) wm.fill(wm.current.info);
  }
};

listen();
listenLists();
if (cfg.firstNote) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wm.firstNote);
  else wm.firstNote();
}
if (!cfg.t && !cfg.uiLang && !cfg.lang && window.MutationObserver) {
  new MutationObserver(function () {
    wm.relabel();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
}
