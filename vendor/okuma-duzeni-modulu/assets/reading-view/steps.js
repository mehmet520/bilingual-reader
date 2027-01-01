// steps.js - the headings inside a section

var stepNow = -1;
function steps() {
  return cfg.steps && cur
    ? [].filter.call(cur.el.querySelectorAll(cfg.steps), (h) => !(cfg.stepSkip && h.closest(cfg.stepSkip)))
    : [];
}
function stepAt(L) {
  var y = P.barBottom() + GAP + 2;
  var k = -1;
  L.forEach(function (h, i) {
    if (drawn(h) && h.getBoundingClientRect().top <= y) k = i;
  });
  return k;
}
function step(d) {
  var L = steps();
  var k = stepAt(L);
  var s;
  if (d < 0 && k >= 0 && P.barBottom() + GAP - L[k].getBoundingClientRect().top > 60)
    return show(L[k], { history: false });
  do k += d;
  while (L[k] && !drawn(L[k]));
  if (L[k]) return show(L[k], { history: false });
  if (d < 0 && !atStart()) return show(cur.el, { history: false });
  s = near(d);
  if (s) show(s.el);
}
function stepMark() {
  if (!cfg.steps) return;
  var L = steps();
  var k = stepAt(L);
  if (k === stepNow) return;
  stepNow = k;
  fire('step', { steps: L, index: k });
}
