// every-text.js - the layout there is room for, in all texts

// below sideFrom px of text width two columns are too narrow to read: the second language stands under the text until there is room again
function area() {
  var g = groups.filter(function (x) {
    return x.el.isConnected && x.el.getClientRects().length;
  })[0];
  return one(cfg.area) || (g && (g.sib ? g.el : g.el.parentElement)) || document.body;
}
// room(): how wide the text would be with two columns, where a panel beside it makes room for them
function width() {
  if (cfg.room) return +cfg.room() || 0;
  var el = area(),
    s = getComputedStyle(el),
    w = el.clientWidth - (parseFloat(s.paddingLeft) || 0) - (parseFloat(s.paddingRight) || 0);
  if (w > 0) lastWidth = w;
  return lastWidth || innerWidth;
}
function offered() {
  var L = layouts.filter(function (x) {
    return x !== 'side' || width() >= sideFrom;
  });
  return L.length ? L : ['paragraph'];
}
function layoutNow() {
  var L = state.second ? offered() : [''];
  return L.indexOf(state.layout) >= 0 ? state.layout : L[0];
}
function lay(list) {
  var back = holdFocus();
  list.forEach(reset);
  turn++;
  shown = layoutNow();
  html.dataset.tlLayout = shown || 'one';
  list.forEach(plan);
  list.forEach(apply);
  baselines(list);
  back();
  drawBars();
}
// an element that is moved loses the focus and the marked text in it
function holdFocus() {
  var f = document.activeElement,
    s = getSelection(),
    k = s && s.rangeCount && !s.isCollapsed ? [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset] : null;
  return function () {
    if (f && f !== document.activeElement && f !== document.body && f.isConnected) f.focus({ preventScroll: true });
    if (k && k[0].isConnected && k[2].isConnected)
      try {
        getSelection().setBaseAndExtent(k[0], k[1], k[2], k[3]);
      } catch (e) {} // the text node was cut at the end of a sentence: the marked text is gone
  };
}
