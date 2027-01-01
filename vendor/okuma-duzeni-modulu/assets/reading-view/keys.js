// keys.js - keys, a swipe

function sideways(e) {
  // something at this place scrolls sideways itself (a wide formula, a table), or has a use for ← →
  for (; e && e.nodeType === 1 && e !== document.body; e = e.parentElement)
    if (e.scrollWidth > e.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true;
  return root.scrollWidth > root.clientWidth + 2;
}
document.addEventListener('keydown', function (e) {
  var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
  var a = e.target;
  if (!d || !single() || cfg.arrows === false || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey)
    return;
  if (PC.editable(a) || PC.modalOpen()) return;
  if (cfg.arrowsTaken && cfg.arrowsTaken()) return; // another part of the tool uses them now: a player that reads aloud
  if (
    a.closest &&
    a.closest(
      '[role=radio],[role=tab],[role=slider],[role=menu],[role=listbox],[role=tree],[role=separator],[role=dialog],audio,video,input,select'
    )
  )
    return;
  if (a !== document.body && sideways(a)) return;
  if (a === document.body && root.scrollWidth > root.clientWidth + 2) return;
  if (getComputedStyle(cur.el).direction === 'rtl') d = -d;
  e.preventDefault();
  go(d > 0 ? 1 : -1);
});
if (cfg.swipe && scope) {
  var from = null;
  scope.addEventListener(
    'touchstart',
    function (e) {
      var t = e.touches[0];
      // from the edge the browser's own Back begins
      from =
        e.touches.length === 1 && t.clientX > 24 && t.clientX < innerWidth - 24 && !sideways(e.target)
          ? [t.clientX, t.clientY]
          : null;
    },
    { passive: true }
  );
  scope.addEventListener(
    'touchend',
    function (e) {
      var t = e.changedTouches[0];
      var dx, dy, s;
      if (!from || !single()) return;
      dx = t.clientX - from[0];
      dy = t.clientY - from[1];
      from = null;
      if (Math.abs(dx) < 60 || Math.abs(dy) > 30 || String(getSelection()).trim()) return;
      s = near((getComputedStyle(cur.el).direction === 'rtl' ? -1 : 1) * (dx < 0 ? 1 : -1));
      if (!s) return;
      show(s.el);
      say();
    },
    { passive: true }
  );
}
// a short notice where the reader is now, after a swipe; after N and P too when the tool gives its words (said)
function say() {
  PC.notify(cfg.said ? cfg.said(cur, state) : titleOf(cur) + ' (' + state.index + ' / ' + state.count + ')');
}
function keyNames() {
  var K = Object.assign({}, KEYS, cfg.keys);
  var many = secs.length > 1;
  function add(name, fn, label, when) {
    if (when === false || !K[name]) return;
    var o = { id: name, label: label, owner: 'okuma-duzeni-modulu' };
    if (SP && SP.key) SP.key(K[name], fn, o);
    else PC.keys.add(K[name], fn, o);
  }
  function text(s) {
    return () => mt(s);
  }
  function goAndSay(d) {
    var was = cur;
    go(d);
    if (cfg.said && single() && cur !== was) say();
  }
  add('next', () => goAndSay(1), text('Next section'), many);
  add('previous', () => goAndSay(-1), text('Previous section'), many);
  add('nextStep', () => step(1), text('Next sub-section'), !!cfg.steps);
  add('previousStep', () => step(-1), text('Previous sub-section'), !!cfg.steps);
  add(
    'view',
    () => SP && SP.set('view', single() ? 'scroll' : 'single'),
    text('View: Single Page or Continuous Scroll'),
    many && !!SP
  );
  add(
    'toolbar',
    function () {
      SP.set('toolbar', !SP.get('toolbar'));
      PC.notify(mt(SP.get('toolbar') ? 'Always show toolbar: on' : 'Always show toolbar: off'));
    },
    text('Always show toolbar'),
    !!SP && !!bar
  );
  add('markRead', () => cur && markRead(cur.id, !isRead(cur.id)), text('Mark as Read'), cfg.marks !== false);
}
