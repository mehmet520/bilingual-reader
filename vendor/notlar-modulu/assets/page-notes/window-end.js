// window-end.js - the window closes: deleted, Done, the focus afterwards

function delNote(id) {
  if (!dlg || !cur || cur.id !== id) return;
  var me = cur;
  dlg.close('delete');
  remove(id);
  me.finish('delete');
} // removed first: the focus does not go to its icon
// the note's paragraph (a place the focus can go to when the note and its icon are gone)
function blockOf(id) {
  var r = ranges[id],
    b = r && (r.startContainer.parentElement.closest(BLOCK) || r.startContainer.parentElement);
  return b || null;
}
function focusEl(f) {
  if (!f || !f.isConnected || !f.focus) return;
  if (f.tabIndex < 0 && !f.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|TEXTAREA|SELECT)$/.test(f.tagName))
    f.setAttribute('tabindex', '-1');
  f.focus({ preventScroll: true });
}
// Done: the window shrinks into the note's sticky note (about 200 ms; at once with "reduce motion"), which glows once; no notice
function done(id) {
  var m = markOf(id),
    me = cur,
    finish = function () {
      doneT = 0;
      dlg.style.transition = '';
      dlg.style.transform = '';
      dlg.style.opacity = '';
      dlg.style.pointerEvents = '';
      if (dlg.open) dlg.close('done');
      if (me) me.finish('done');
    };
  var n = byId(id),
    ta = dlg.querySelector('textarea');
  if (n.draft && !(ta && ta.value.trim())) {
    finish();
    return;
  }
  if (!m || reduce()) {
    finish();
    return;
  }
  var a = dlg.getBoundingClientRect(),
    b = m.getBoundingClientRect();
  dlg.style.transformOrigin = 'top left';
  dlg.style.transition = 'transform .2s ease-in, opacity .2s ease-in';
  dlg.style.transform =
    'translate(' +
    (b.left + b.width / 2 - a.left) +
    'px,' +
    (b.top + b.height / 2 - a.top) +
    'px) scale(' +
    Math.max(0.05, b.width / a.width) +
    ')';
  dlg.style.opacity = '0.2';
  dlg.style.pointerEvents = 'none'; // the shrinking window never takes a click meant for the page or the icon
  doneT = setTimeout(finish, 210);
  return n;
}
