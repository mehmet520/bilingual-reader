// pairs.js - which colour stands on which, and the contrast of a whole theme. Pure

function expand(list, extra) {
  var o = [];
  list.forEach(function (b) {
    if (b === '@extra') o.push.apply(o, extra || []);
    else o.push(b);
  });
  return o;
}
function pairsOf(SP, extra, extraInk) {
  var p = [],
    seen = {},
    add = function (a, b, k) {
      var key = a + '|' + b;
      if (!seen[key]) {
        seen[key] = 1;
        p.push([a, b, k]);
      }
    };
  ['ink', 'muted', 'accent'].forEach(function (t) {
    SP.surf.forEach(function (s) {
      add(t, s, 'text');
    });
  });
  expand(SP.inkOn, extra).forEach(function (b) {
    add(extraInk && (extra || []).indexOf(b) >= 0 ? 'extra-ink' : 'ink', b, 'text');
  });
  SP.derive.forEach(function (d) {
    d[1].forEach(function (c) {
      (c[0] === '@extra' ? extra || [] : [c[0]]).forEach(function (b) {
        add(d[0], b, c[1]);
      });
    });
  });
  SP.extra.forEach(function (e) {
    add(e[0], e[1], e[2]);
  });
  (SP.separate || []).forEach(function (e) {
    add(e[0], e[1], 'sep');
  });
  return p;
}
var PAIRS = pairsOf(SPEC.profiles.study);
function measure(t, pairs, cardMain) {
  pairs = pairs || PAIRS;
  cardMain = cardMain || 'surface';
  // per group the pair nearest to (or furthest below) its target: [ratio, pair, target]
  var g = { text: [99, '', T.text], line: [99, '', T.line], focus: [99, '', T.focus], sep: [99, '', T.sep] },
    fails = [];
  pairs.forEach(function (p) {
    if (!t[p[0]] || !t[p[1]]) return;
    var r = ratio(t[p[0]], t[p[1]]),
      k = GROUP[p[2]],
      need = T[p[2]];
    if (r / need < g[k][0] / g[k][2]) g[k] = [r, p[0] + ' / ' + p[1], need];
    if (r < need - 1e-9) fails.push({ fg: p[0], bg: p[1], r: r, need: need });
  });
  return {
    text: g.text,
    line: g.line,
    focus: g.focus,
    sep: g.sep,
    fails: fails,
    cardPage: t[cardMain] && t.paper ? ratio(t[cardMain], t.paper) : 1,
  };
}
// lowest contrast of one token in its pairs (as foreground or background)
function tokenContrast(t, n, pairs) {
  var lo = null;
  (pairs || PAIRS).forEach(function (p) {
    if (p[0] !== n && p[1] !== n) return;
    if (!t[p[0]] || !t[p[1]]) return;
    var r = ratio(t[p[0]], t[p[1]]),
      q = r / T[p[2]];
    if (!lo || q < lo.q) lo = { q: q, r: r, need: T[p[2]], other: p[0] === n ? p[1] : p[0] };
  });
  return lo;
}
