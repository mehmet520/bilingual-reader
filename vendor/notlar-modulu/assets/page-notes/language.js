// language.js - another display language while a window is open

PC.onLang(function () {
  drawLists();
  drawMarks();
  relabelWin();
});
// the display language changed while a note's window is open (in another open page): its words are written again; what is typed (kept at every
// key), the caret, the focus and the window's place and size stay
function relabelWin() {
  if (!dlg || !dlg.open || !cur || doneT) return;
  var ta = dlg.querySelector('textarea'),
    a = document.activeElement,
    inside = dlg.contains(a),
    all = function () {
      return Array.prototype.slice.call(dlg.querySelectorAll('button, textarea'));
    },
    at = inside ? all().indexOf(a) : -1;
  var sel = [ta.selectionStart, ta.selectionEnd, ta.scrollTop],
    css = dlg.style.cssText,
    side = winSide,
    manual = winManual,
    y = scrollY;
  edit(cur.id);
  dlg.style.cssText = css;
  winSide = side;
  winManual = manual;
  sideLabel();
  PC.places.ownScroll(300);
  window.scrollTo({ top: y, behavior: 'instant' });
  ta = dlg.querySelector('textarea');
  ta.setSelectionRange(sel[0], sel[1]);
  ta.scrollTop = sel[2];
  var f = inside ? all()[at] : a;
  if (f && f !== ta) {
    if (f === document.body || !f.focus) ta.blur();
    else f.focus({ preventScroll: true });
  }
}
