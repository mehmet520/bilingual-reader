// module.js - the page core, the four kinds, small helpers

var PC = window.PageCore,
  TEXT = [],
  esc = PC.esc;
var MODES = ['down', 'up', 'pomo', 'exam'];
var MODE_NAME = { down: 'Countdown', up: 'Stopwatch', pomo: 'Pomodoro', exam: 'Exam' };
var PHASE_NAME = { focus: 'Focus', short: 'Short Break', long: 'Long Break' };
var OWNER = 'zamanlayici-modulu';
var ICON = {
  watch: '<circle cx="8" cy="9.2" r="5.3"/><path d="M8 9.2V6.4M6.4 1.6h3.2M12.3 4.6l1.1-1.1"/>',
  pause: '<path d="M5.8 4v8M10.2 4v8"/>',
  close: '<path d="M4 4l8 8M12 4l-8 8"/>',
};
function svg(n) {
  return (
    '<svg class="pc-ic ptm-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
    ICON[n] +
    '</svg>'
  );
}
function el(tag, cls, html) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}
// a name the host gives: {en, tr, de}, or a text; one that came from a table of the page core's (T('Mock exam')) is kept in the three languages
function names(x) {
  if (x == null || typeof x === 'object') return x || '';
  var o = {},
    s = String(x);
  ['en', 'tr', 'de'].forEach(function (l) {
    o[l] = PC.inLang(s, l);
  });
  return o.en == null || (o.en === o.tr && o.en === o.de) ? s : o;
}
function normPlan(p) {
  if (!p || !p.length) return null;
  var out = [];
  p.forEach(function (x) {
    var m = +(x && (x.min != null ? x.min : x.minutes));
    if (x && m > 0) out.push({ label: names(x.label), min: m });
  });
  return out.length ? out : null;
}
