// start.js - the page is read, the events that move it

var tick = false;
function onScroll() {
  if (tick) return;
  tick = true;
  requestAnimationFrame(function () {
    tick = false;
    barScroll();
    if (!single()) spy();
    progress();
    stepMark();
    if (moved) soon();
  });
}
function refresh() {
  list();
  foot();
  if (!cur || secs.indexOf(byId(cur.id)) < 0 || away(byId(cur.id))) {
    cur = null;
    setCur(shown()[0]);
  } else cur = byId(cur.id);
  mark();
  label();
}

list();
P.line({ bar: bar, scope: scope });
rows();
keyNames();
furniture();
foot();
read = MARKS.load() || [];
place = REC.load();
former();
setView(chosenView(), true);
flowHeight(true);
cur = null;
setCur(shown()[0], 'start');
label();
try {
  history.scrollRestoration = 'manual';
} catch (e) {}
// start: false: the tool lays its text out first and calls RV.start(); until then nothing is scrolled or kept
function start() {
  var own = history.state && history.state.rv;
  var el = hashEl();
  if (own && restore(own)) return;
  if (el && show(el, { history: 'replace', hold: true })) return;
  if (place && restore(place)) return;
  if (!single()) spy();
}
function begin() {
  if (begun) return;
  begun = true;
  flowHeight(true);
  start();
  moved = false;
  lastY = scrollY;
  progress();
  stepMark();
  seenY = scrollY;
  addEventListener('scroll', scrolled, { passive: true });
  addEventListener('scroll', onScroll, { passive: true });
}
var begun = false;
addEventListener('resize', function () {
  if (Date.now() - heardAt > 500) calmUntil = Date.now() + 500;
  flowHeight();
  keepClear();
  onScroll();
});
// a tap on Home, another tab, the window closed: the 400 ms may not pass any more
addEventListener('pagehide', keepPlace);
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'hidden') keepPlace();
});
// the keyboard's focus never lands under the bar (WCAG 2.4.11)
if (scope)
  scope.addEventListener('focusin', function (e) {
    var t = e.target;
    try {
      if (!bar || !t.matches(':focus-visible')) return;
    } catch (er) {
      return;
    }
    // once the browser has brought it into the window; a whole paragraph (Skip to Text) is only asked for, not moved
    requestAnimationFrame(function () {
      var r = t.getBoundingClientRect();
      if (r.height > 80 || r.top >= P.barBottom() + 4 || r.bottom < 0 || scrollY < 1) return;
      P.ownScroll(200);
      scrollBy({ top: r.top - P.barBottom() - GAP, behavior: 'instant' });
    });
  });
PC.onStored(function (e) {
  var L = cfg.former;
  if (!L || (e && e.key !== null && [].concat(L.read || []).every((x) => (x.key || x) !== e.key))) return;
  var was = JSON.stringify(read);
  former();
  if (JSON.stringify(read) !== was) drawMarks();
});
PC.onClear(function () {
  read = [];
  place = null;
  moved = fresh = false;
  clearTimeout(placeT);
  try {
    history.replaceState(Object.assign({}, history.state, { rv: undefined }), '');
  } catch (e) {}
  drawMarks();
});
PC.onLang(label);
PC.keys.onChange(label);
