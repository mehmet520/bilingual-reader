// text-changed.js - a text that the page has changed

function forget(g) {
  reset(g);
  g.langs.forEach(function (l) {
    (g.units[l] || []).forEach(function (u) {
      unwrap(u);
      UNIT.delete(u.el);
    });
    g.parts[l].classList.remove('tl-v');
    bare(g.parts[l], 'class');
    delete g.parts[l].dataset.tl;
  });
  g.given.forEach(function (x) {
    x[0].removeAttribute(x[1]);
  });
}
// fn changes the text while it stands as it was written (nothing moved, the paragraph's sentences no elements)
function refresh(section, fn) {
  var s = one(section),
    u = null,
    list = groups.filter(function (g) {
      return s && (s.contains(g.el) || g.el.contains(s));
    });
  for (var e = s; e && !u; e = e.parentElement) u = UNIT.get(e);
  var run = function () {
    if (u) {
      reset(u.g);
      unwrap(u);
      u.g.pairs = {};
      if (fn) fn(s);
      list = [u.g];
    } else if (list.length) {
      list.forEach(forget);
      if (fn) fn(s);
      list.forEach(clearGroup);
    } else {
      groups.forEach(forget);
      if (fn) fn(s);
      groups = readGroups();
      makeBars();
      list = groups;
      if (ready) watchPage();
    }
    if (terms) terms.dress();
    if (ready) lay(list);
  };
  if (ready) change(run, { flash: false });
  else run();
  return api;
}
function groupOf(el) {
  return groups.filter(function (x) {
    return (
      x.el === el ||
      x.langs.some(function (l) {
        return x.parts[l].contains(el);
      })
    );
  })[0];
}
