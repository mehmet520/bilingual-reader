// place.js - which text, language, paragraph and sentence a place is in, and its counterpart

function locate(x) {
  if (!x) return null;
  var R = x instanceof Range ? x : x.range instanceof Range ? x.range : null,
    n = R ? R.startContainer : x.nodeType ? x : x.el,
    w = { from: -1, to: -1 },
    u = null;
  if (!n) return null;
  if (R && n.nodeType === 1 && n.childNodes[R.startOffset]) n = n.childNodes[R.startOffset];
  for (var e = n; e && !u; e = e.parentNode) u = SPAN.has(e) ? SPAN.get(e).u : ROWS.get(e) || UNIT.get(e) || null;
  if (!u || groups.indexOf(u.g) < 0) return null;
  if (n !== u.el) {
    var r = R || document.createRange();
    if (!R) r.selectNodeContents(n);
    sentenceRanges(u).forEach(function (q, i) {
      if (!q) return;
      // a place alone is in the sentence that holds it, a marked text in every sentence it touches
      var hit = r.collapsed
        ? q.comparePoint(r.startContainer, r.startOffset) === 0
        : r.compareBoundaryPoints(Range.START_TO_END, q) > 0 && r.compareBoundaryPoints(Range.END_TO_START, q) < 0;
      if (hit && (w.from < 0 || !r.collapsed)) {
        if (w.from < 0) w.from = i;
        w.to = i;
      }
    });
  }
  w.g = u.g;
  w.u = u;
  w.v = u.v;
  w.node = n;
  return w;
}
// the counterpart of a place in another language of its text: {u, from, last: [unit, sentence], units}
function partner(w, lang) {
  var g = w.g,
    L = lang || (w.v === g.main ? g.second || pick(g, lastSecond, w.v) : g.main);
  if (!L || L === w.v || !g.parts[L]) return null;
  var p = pairsOf(g, w.v, L).filter(function (x) {
    return x.a.indexOf(w.u) >= 0;
  })[0];
  if (!p || !p.b.length) return null;
  // near: the sentence before, where this one has no counterpart (the source under a poem)
  var out = { u: p.b[0], from: -1, last: null, units: p.b, near: null },
    S = w.from >= 0 ? sentencePairs(p) : [],
    past = false;
  if (S.length)
    S.forEach(function (s) {
      var mine = s.a.some(function (x) {
        return x[0] === w.u && x[1] >= w.from && x[1] <= w.to;
      });
      past = past || mine;
      if (s.b.length && (!past || !out.near)) out.near = s.b[s.b.length - 1];
      if (!mine || !s.b.length) return;
      if (out.from < 0) {
        out.u = s.b[0][0];
        out.from = s.b[0][1];
      }
      out.last = s.b[s.b.length - 1];
    });
  return out;
}
// whether the sentences of a unit stand in the other language's paragraph now
function away(u) {
  return !!u.spans && !u.el.contains(u.spans[0]);
}
function textOfUnit(u) {
  return away(u) ? raw(u).join(' ') : flat(PC.readText(u.el, { skip: skip }));
}
function pair(x, o) {
  var w = locate(x),
    p = w && partner(w, o && o.lang);
  if (!p || (p.near && p.from < 0)) return null; // this sentence stands in one language alone
  var r = document.createRange(),
    el = p.u.el,
    text = '',
    cell = w.u.el.tagName === 'TABLE' && el.tagName === 'TABLE' && cellOf(w, p);
  if (cell === null) return null;
  if (cell) {
    el = cell;
    r.selectNodeContents(el);
    text = flat(PC.readText(el, { skip: skip }));
  } else if (p.from >= 0) {
    var a = sentenceRange(p.u, p.from),
      z = p.last[0] === p.u && !away(p.u) ? sentenceRange(p.u, p.last[1]) : a; // under the sentences they stand apart: the first one's place
    r.setStart(a.startContainer, a.startOffset);
    r.setEnd(z.endContainer, z.endOffset);
    text = p.units
      .map(function (u) {
        return raw(u)
          .filter(function (s, i) {
            var k = p.units.indexOf(u),
              f = p.units.indexOf(p.u),
              t = p.units.indexOf(p.last[0]);
            return (k > f || (k === f && i >= p.from)) && (k < t || (k === t && i <= p.last[1]));
          })
          .join(' ');
      })
      .filter(Boolean)
      .join(' ');
  } else {
    r.selectNodeContents(away(p.u) ? p.u.spans[0] : el);
    text = p.units.map(textOfUnit).join(' ');
  }
  return {
    el: el,
    range: r,
    text: text,
    sentences: p.from >= 0 && !cell ? spansOf(p) : [],
    lang: p.u.lang,
    key: p.u.key || String(p.u.i),
    elements: p.units.map(elOf),
  };
}
// the sentences of a counterpart as elements, where they are
function spansOf(p) {
  var out = [],
    f = p.units.indexOf(p.u),
    t = p.units.indexOf(p.last[0]);
  p.units.slice(f, t + 1).forEach(function (u) {
    (u.spans || []).forEach(function (e) {
      var w = SPAN.get(e).raw;
      if ((u !== p.u || w[1] >= p.from) && (u !== p.last[0] || w[0] <= p.last[1])) out.push(e);
    });
  });
  return out;
}
// a cell of a table: the cell at the same place (false: the place is in no cell; null: there is none)
function cellOf(w, p) {
  var t = (w.node.nodeType === 1 ? w.node : w.node.parentElement).closest('td, th'),
    row = t && p.u.rows[w.u.rows.indexOf(t.parentElement)];
  return !t ? false : (row && row.cells[t.cellIndex]) || null;
}
