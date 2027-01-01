// place.js - the place the reader left

// {section, place: PageCore.places.make(), d: its line's distance from the bar, r: the line's part of the block}. It is kept in the
// browser for the next visit and, with the address the page writes itself, in the entry of the browser's history: an entry with it
// is this page's own and brings its place back (Back, Forward, a reload); an address without it came from outside and is followed
// Several open copies share the record: the one the reader moved in last has it. moved: this copy has heard the reader at all; fresh: the reader has come to
// another place in it since it was last written. Only then it writes: a copy that is looked at, left or made narrower keeps quiet
var moved = false;
var fresh = false;
var heardAt = 0; // the reader's last key, wheel or finger
var calmUntil = 0; // after another width the line is brought back to its height (places.keep): the page scrolls, the reader has not moved
var seenY = 0;
var placeT = 0;
var place = null;
var PLACE = { scope: scope, keyOf: cfg.keyOf, byKey: cfg.byKey };
function here() {
  var at, r, s;
  if (!cur) return null;
  if (scrollY < 2) return { section: cur.id, top: true };
  at = P.atLine();
  s = at && secs.filter((x) => x.el.contains(at.el))[0];
  if (!s) return { section: cur.id, d: Math.round(cur.el.getBoundingClientRect().top - P.barBottom()) };
  r = at.el.getBoundingClientRect();
  return {
    section: s.id,
    place: P.make(at.range || at.el, PLACE),
    d: Math.round(at.y - P.barBottom()),
    r: +(r.height ? (at.y - r.top) / r.height : 0).toFixed(3),
  };
}
var REC = PC.record(cfg.key + '@' + page + '.place', {
  page: true,
  store: store,
  valid: (v) => typeof v === 'object' && !Array.isArray(v) && typeof v.section === 'string',
  value: () => place,
  merge: function () {}, // the page the reader moved in last says where they are
  clear: function () {
    place = null;
    moved = fresh = false;
  },
});
function keepPlace() {
  clearTimeout(placeT);
  placeT = 0;
  scrolled(); // left at once: the event of the last movement may not have come
  if (!moved || pin) return;
  var now = here();
  if (fresh && now) {
    place = now;
    if (REC.save()) fresh = false;
  }
  stamp(now);
  leaveAddress();
}
// Continuous Scroll: the address names a place the reader has scrolled away from: it goes, a copied or reopened address would lead back there
function leaveAddress() {
  var el = !single() && location.hash && hashEl();
  var r = el && drawn(el) ? el.getBoundingClientRect() : null;
  if (!r || (r.bottom > 0 && r.top < innerHeight)) return;
  try {
    history.replaceState(history.state, '', location.pathname + location.search);
  } catch (e) {}
}
function scrolled() {
  if (scrollY === seenY) return;
  seenY = scrollY;
  if (moved && Date.now() >= calmUntil) fresh = true;
}
function soon() {
  clearTimeout(placeT);
  placeT = setTimeout(keepPlace, 400);
}
function stamp(p) {
  if (!cur) return;
  var st = Object.assign({}, history.state, { rv: p || here() });
  try {
    history.replaceState(st, '');
  } catch (e) {}
}
function entry(how, id) {
  try {
    history[how === 'push' ? 'pushState' : 'replaceState']({ rv: here() }, '', '#' + encodeURIComponent(id));
  } catch (e) {}
}

// pictures, drawings and fonts that come later change the heights above the place: it is put back until the reader does something
var pin = null;
function unpin() {
  if (!pin) return;
  pin.off();
  pin = null;
}
function hold(put) {
  put();
  var ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(put);
  var mine;
  var timer = setTimeout(done, 4000);
  // a font that is still on its way changes every line: the place is held until it is there
  function done() {
    var F = document.fonts;
    if (!F || F.status !== 'loading') return unpin();
    F.ready.then(function () {
      if (pin === mine) timer = setTimeout(done, 300);
    });
  }
  // the browser goes to the address's #… by itself, more than once while the page loads, and puts it under the bar
  function back() {
    if (Math.abs(scrollY - lastY) > 1) put();
  }
  addEventListener('scroll', back);
  pin = mine = {
    off: function () {
      clearTimeout(timer);
      removeEventListener('scroll', back);
      if (ro) ro.disconnect();
    },
  };
  if (!ro) return;
  if (scope) ro.observe(scope);
  if (bar) ro.observe(bar);
}
function restore(p) {
  var s = p && byId(p.section);
  var found, y;
  if (!s || away(s)) return false;
  unpin();
  setCur(s, 'back');
  if (p.top) {
    goTo(0);
    if (!single()) spy();
    return true;
  }
  found = p.place && P.find(p.place, Object.assign({ near: true }, PLACE));
  if (found && !s.el.contains(found.el)) found = null;
  if (found) reveal(found.el);
  function put() {
    var r;
    y = null;
    // a place of an older version says no distance: its line comes to the reading line
    if (found && p.d === undefined) p.d = Math.round(P.lineY() - P.barBottom());
    if (found) {
      y = P.topOf(found.range);
      r = found.el.getBoundingClientRect();
      if (y === null && r.height) y = r.top + (p.r || 0) * r.height;
    }
    if (y === null) y = s.el.getBoundingClientRect().top;
    holdBar();
    goTo(y + scrollY - (bar ? bar.offsetHeight : 0) - (p.d || 0));
  }
  hold(put);
  progress();
  return true;
}
['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(function (t) {
  addEventListener(
    t,
    function () {
      unpin();
      moved = true;
      heardAt = Date.now();
      calmUntil = 0;
    },
    { passive: true, capture: true }
  );
});
