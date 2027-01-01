// progress.js - the section at the reading line, how far the reader is

// continuous: the section at a line a third down the window; near the end of the page the line goes down with the rest of the way, so
// every short last section gets its turn, once, and nothing depends on the height of the bar
function spy() {
  var L = shown();
  var rest = root.scrollHeight - innerHeight - scrollY;
  var y = Math.max(innerHeight / 3, innerHeight - rest);
  var s = L[0];
  L.forEach(function (x) {
    if (x.el.getBoundingClientRect().top <= y) s = x;
  });
  setCur(s);
}
var line = null;
var state = { index: 0, count: 0, percent: 0 };
function progress() {
  var L = shown();
  var what = cfg.progress === undefined ? (single() ? 'section' : 'page') : cfg.progress;
  if (!cur) return;
  var a = what === 'section' ? cur.el : L[0].el;
  var z = what === 'section' ? cur.el : L[L.length - 1].el;
  var from = a.getBoundingClientRect().top + scrollY - (bar ? bar.offsetHeight : 0) - GAP;
  if (what === 'page') from = 0;
  var to = Math.min(z.getBoundingClientRect().bottom + scrollY, root.scrollHeight) - innerHeight;
  var f = to <= from ? 1 : Math.max(0, Math.min(1, (scrollY - from) / (to - from)));
  state = {
    index: L.indexOf(cur) + 1,
    count: L.length,
    percent: Math.round(f * 100),
    read: L.filter((s) => isRead(s.id)).length,
  };
  if (line) {
    line.firstChild.style.width = (f * 100).toFixed(1) + '%';
    line.setAttribute('aria-valuenow', state.percent);
    line.setAttribute(
      'aria-valuetext',
      mt('{n} %', { n: state.percent }) +
        (L.length > 1 ? ', ' + mt('{i} of {n}', { i: state.index, n: state.count }) : '')
    );
  }
  [].forEach.call(document.querySelectorAll('.rv-count'), function (e) {
    e.textContent = state.index + ' / ' + state.count;
  });
  fire('progress', state);
}
