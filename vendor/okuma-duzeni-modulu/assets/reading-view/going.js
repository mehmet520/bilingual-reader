// going.js - a section or a place is brought under the toolbar

function reveal(el) {
  var up = [];
  for (var e = el; e && e !== document.body; e = e.parentElement) up.unshift(e);
  up.forEach(function (x) {
    if (
      x.tagName === 'DETAILS' &&
      x !== el &&
      !x.open &&
      !(x.firstElementChild && x.firstElementChild.tagName === 'SUMMARY' && x.firstElementChild.contains(el))
    )
      x.open = true;
    if (!x.hidden && getComputedStyle(x).display !== 'none') return;
    REV.some(function (r) {
      if (!x.matches(r[0])) return false;
      r[1](x, el);
      return !x.hidden && getComputedStyle(x).display !== 'none';
    });
  });
  // the hidden places the page has named to the page core
  if (PC.reveal) PC.reveal(el, { scroll: false });
}
function goTo(y) {
  P.ownScroll(300);
  scrollTo({ top: Math.max(0, y), behavior: 'instant' });
  lastY = scrollY;
}
// brings an element (or the start of a section) under the bar, which is shown. o.history: 'push' (a step of its own for the browser's
// Back: default in Single Page when the section changes), 'replace', false (the address stays); o.focus: the focus goes there too
function show(x, o) {
  var el = typeof x === 'string' ? document.getElementById(x) : x && x.el ? x.el : x;
  var s = el && sectionOf(el);
  var was = cur;
  var how;
  o = o || {};
  if (!el || !s) return false;
  unpin();
  stamp();
  holdBar();
  if (bar && o.scroll === false) showNow(); // the caller scrolls itself and measures the bar: it stands there already, not on its way
  if (single() || s.el === el) setCur(s, o.by || 'go');
  reveal(el);
  var start = el === s.el;
  function put() {
    // the first section of the page, and every one of Single Page, starts at the top of the page (with what stands above it)
    if (start && (single() || s === shown()[0])) goTo(0);
    else goTo(el.getBoundingClientRect().top + scrollY - (bar ? bar.offsetHeight : 0) - GAP);
  }
  if (o.scroll !== false) {
    if (o.hold) hold(put);
    else put();
  }
  how = o.history === undefined ? (single() && s !== was ? 'push' : 'replace') : o.history;
  if (how) entry(how, el.id || s.id);
  if (!single()) spy();
  progress();
  stepMark();
  if (o.focus) focusOn(el);
  moved = fresh = true;
  soon();
  return true;
}
function focusOn(el) {
  if (!el.matches('a[href],button,input,select,textarea,[tabindex]')) {
    el.tabIndex = -1;
    el.addEventListener(
      'blur',
      function () {
        el.removeAttribute('tabindex');
      },
      { once: true }
    );
  }
  el.focus({ preventScroll: true });
}
function atStart() {
  if (!cur) return true;
  if (single()) return scrollY < 26;
  return (
    cur.el.getBoundingClientRect().top >= (bar ? bar.offsetHeight : 0) + GAP - 26 ||
    (cur === shown()[0] && scrollY < 26)
  );
}
// P inside a section goes to its beginning first, at its beginning to the one before (as the previous key of a player)
function go(d) {
  var s = d < 0 && !atStart() ? cur : near(d);
  if (!s) return false;
  show(s.el);
  return true;
}
