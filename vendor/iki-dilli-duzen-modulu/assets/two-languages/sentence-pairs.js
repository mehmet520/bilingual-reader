// sentence-pairs.js - which sentences belong together

// a paragraph of lines (a poem, a prayer: <br>) with as many lines in both languages: line to line. A last line in italics alone (the source) may be
// missing in one of them
function lineUp(p) {
  var broken = ':scope > br, :scope > .tl-s > br';
  if (p.a.length !== 1 || p.b.length !== 1 || !p.a[0].el.querySelector(broken) || !p.b[0].el.querySelector(broken))
    return false;
  var A = raw(p.a[0]),
    B = raw(p.b[0]),
    d = A.length - B.length;
  if (A.length < 2 || B.length < 2 || Math.abs(d) > 1) return false;
  if (!d) return true;
  var u = d > 0 ? p.a[0] : p.b[0],
    r = sentenceRange(u, raw(u).length - 1),
    t = r && flat(r.toString()),
    all = slice(u.el.querySelectorAll('em, i'));
  // whether the italics hold the whole line
  return (
    !!t &&
    all.some(function (e) {
      return r.intersectsNode(e) && flat(e.textContent) === t;
    })
  );
}
// the sentences of a pair of units that belong together: [{a: [[unit, i]], b: [[unit, i]]}]
function sentencePairs(p) {
  if (p.s) return p.s;
  var list = function (L) {
      var out = [];
      L.forEach(function (u) {
        raw(u).forEach(function (s, i) {
          out.push([u, i, s.length]);
        });
      });
      return out;
    },
    len = function (x) {
      return x[2];
    },
    A = list(p.a),
    B = list(p.b),
    i = 0,
    j = 0,
    cut = [];
  if (A.length && B.length && (A.length === B.length || lineUp(p)))
    for (var k = 0; k < Math.max(A.length, B.length); k++) cut.push([k < A.length ? 1 : 0, k < B.length ? 1 : 0]);
  else if (A.length && B.length) cut = PC.sentences.align(A.map(len), B.map(len));
  return (p.s = cut.map(function (g) {
    return { a: A.slice(i, (i += g[0])), b: B.slice(j, (j += g[1])) };
  }));
}
// the same as elements: [[elements], [elements]]; two groups that share an element are one. Less than two groups: the paragraph stays whole
function sentenceElements(p) {
  var S = sentencePairs(p),
    out = [];
  if (S.length < 2) return out;
  p.a.concat(p.b).forEach(function (u) {
    wrap(u, true);
  });
  S.forEach(function (g) {
    var got = [g.a, g.b].map(function (L) {
        return L.map(function (x) {
          return spanAt(x[0], x[1]);
        });
      }),
      last = out[out.length - 1];
    if (!last || (last[0].indexOf(got[0][0]) < 0 && last[1].indexOf(got[1][0]) < 0)) out.push((last = [[], []]));
    got.forEach(function (L, k) {
      L.forEach(function (s) {
        if (s && last[k].indexOf(s) < 0) last[k].push(s);
      });
    });
  });
  return out.length < 2 ? [] : out;
}
