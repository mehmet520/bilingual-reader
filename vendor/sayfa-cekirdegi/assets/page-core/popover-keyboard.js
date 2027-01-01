// popover-keyboard.js - Enter, Space and ⌥ on a trigger

// the keyboard (WCAG 2.1.1): Enter or Space on a trigger (and a click without a pointer: VoiceOver's VO-Space, iOS double-tap, Claude
// M7), or ⌥ with the focus on it
var mid = function (m) {
  var r = m.getClientRects()[0];
  return r ? [r.left + Math.min(r.width / 2, r.width - 1), r.top + r.height / 2] : null;
};
if (o.open && o.keyTarget && o.keyboard === 'activate') {
  addEventListener(
    'keydown',
    function (e) {
      var m = o.keyTarget(e.target);
      if (!m || (e.key !== 'Enter' && e.key !== ' ') || e.altKey || e.metaKey || e.ctrlKey) return;
      var c = mid(m);
      if (!c) return;
      e.preventDefault();
      e.stopPropagation();
      o.open('key', m, c[0], c[1]);
    },
    true
  );
  document.addEventListener(
    'click',
    function (e) {
      if (e.detail !== 0) return;
      var m = o.keyTarget(e.target);
      if (!m) return;
      var c = mid(m);
      if (!c) return;
      e.preventDefault();
      e.stopPropagation();
      o.open('key', m, c[0], c[1]);
    },
    true
  );
}
// ⌥ with the focus on a trigger: only a keyboard focus (a focus the page set after Done or a click is not one) and only while the
// pointer is not over another trigger (that one is the hover path's; the review's H2: ⌥ over icon 1 showed the focused icon 2)
if (o.open && o.keyTarget && o.keyboard === 'alt')
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Alt' || st.open) return;
    var m = o.keyTarget(document.activeElement);
    if (!m) return;
    if (hovering && hovering !== m) return;
    try {
      if (!m.matches(':focus-visible')) return;
    } catch (er) {}
    var c = mid(m);
    if (!c) return;
    hold(m);
    OPTION = true;
    o.open('key', m, c[0], c[1]);
  });
