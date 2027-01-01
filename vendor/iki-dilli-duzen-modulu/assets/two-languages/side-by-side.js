// side-by-side.js - two columns whose rows are level

// what stands in a version, in order: cells (a paragraph, a list item), each with the boxes (a list, a quotation) around it
function cellsOf(g, l) {
  var out = [],
    boxes = new Set();
  unitsOf(g, l).forEach(function (u) {
    for (var p = u.el.parentElement; p && p !== g.parts[l]; p = p.parentElement) boxes.add(p);
  });
  (function walk(box, chain) {
    slice(box.children).forEach(function (el) {
      if (UNIT.has(el)) out.push({ el: el, chain: chain });
      else if (boxes.has(el)) walk(el, chain.concat(el));
      else if (/\S/.test(el.textContent) || ONCE.test(el.tagName) || el.querySelector('img, svg, video'))
        out.push({ el: el, chain: chain });
    });
  })(g.parts[l], []);
  return out;
}
function gridOf(g) {
  var a = g.parts[g.main],
    b = g.parts[g.second],
    pairs = pairsOf(g, g.main, g.second);
  if (UNIT.has(a) || UNIT.has(b)) return null; // the version is a paragraph itself: one row
  var A = cellsOf(g, g.main),
    B = cellsOf(g, g.second),
    rows = [],
    i = 0,
    j = 0;
  var find = function (L, k, u) {
    for (var m = k; u && m < L.length; m++) if (L[m].el === u.el) return m;
    return k;
  };
  // what has no number (a rule, a picture): the same kind at the same place stands in one row
  var loose = function (x, y) {
    while (x.length || y.length) {
      var b = !x.length || (y.length && x[0].el.tagName === y[0].el.tagName) ? y.splice(0, 1) : [];
      rows.push({ a: x.splice(0, 1), b: b });
    }
  };
  pairs.forEach(function (p) {
    var x = find(A, i, p.a[0]),
      y = find(B, j, p.b[0]);
    loose(A.slice(i, x), B.slice(j, y));
    i = x + p.a.length;
    j = y + p.b.length;
    rows.push({ a: A.slice(x, i), b: B.slice(y, j), lines: linesOf(p) });
  });
  loose(A.slice(i), B.slice(j));
  // the rows, and the space above each: what the margins of the paragraphs give in running text, where two margins fall together
  var at = 1,
    begun = new Set(),
    end = { a: margins(a.previousElementSibling).b, b: 0 };
  rows.forEach(function (r) {
    var n = Math.max(r.a.length, r.b.length);
    r.at = at;
    r.n = Math.max(n, r.lines || 1);
    at += r.n;
    for (var k = 0; k < n; k++) {
      var up = 0;
      ['a', 'b'].forEach(function (s) {
        if (!r[s][k]) return;
        var m = spaceOf(r[s][k]);
        up = Math.max(up, m.t, end[s]);
        end[s] = m.b;
      });
      ['a', 'b'].forEach(function (s) {
        var c = r[s][k];
        if (!c) return;
        // the space goes to the outermost box that begins here
        c.first =
          c.chain.filter(function (x) {
            return !begun.has(x);
          })[0] || c.el;
        c.chain.forEach(function (x) {
          begun.add(x);
        });
        c.gap = up ? inEm(up, c.first) : '0';
      });
    }
  });
  return { rows: rows, n: at - 1 };
}
// the margins of a cell with those of the boxes that begin or end with it
function spaceOf(c) {
  var m = margins(c.el),
    first = c.el,
    last = c.el;
  for (var x = c.chain.length - 1; x >= 0; x--) {
    var box = c.chain[x],
      q = margins(box);
    if (first && box.firstElementChild === first) m.t = Math.max(m.t, q.t);
    else first = null;
    if (last && box.lastElementChild === last) m.b = Math.max(m.b, q.b);
    else last = null;
    first = first && box;
    last = last && box;
  }
  return m;
}
function linesOf(p) {
  if (!lineUp(p) || p.a[0].el.tagName === 'LI') return 0;
  return Math.max(wrap(p.a[0]).length, wrap(p.b[0]).length);
}
function sideBySide(g, a, b) {
  var box = g.el,
    G = g.grid;
  if (g.sib) {
    var V = versionsOf(g);
    box = g.box = document.createElement('div');
    box.className = 'tl-pair';
    V[0].before(box);
    box.append.apply(box, V);
  }
  mark(g, box, 'tl-side');
  var put = function (el, at, n) {
    el.style.setProperty('--tl-at', at + (n > 1 ? ' / span ' + n : ''));
    el.style.setProperty('--tl-gap', '0'); // a list's own is not its items'
    mark(g, el, 'tl-cell');
  };
  g.rows = G ? G.n : 1;
  inRows(g, box, g.rows);
  if (!G) return;
  [
    ['a', a],
    ['b', b],
  ].forEach(function (s) {
    var boxes = new Map();
    mark(g, s[1], 'tl-box');
    G.rows.forEach(function (w) {
      w[s[0]].forEach(function (c, k, all) {
        var at = w.at + k,
          n = k === all.length - 1 ? w.n - k : 1,
          base = 1;
        c.chain.forEach(function (x) {
          if (!boxes.has(x)) {
            boxes.set(x, { from: at });
            x.style.setProperty('--tl-gap', '0');
          }
          boxes.get(x).to = at + n - 1;
          base = boxes.get(x).from;
        });
        put(c.el, at - base + 1, n);
        if (w.lines) c.el.classList.add('tl-lines');
        c.first.style.setProperty('--tl-gap', c.gap);
      });
    });
    boxes.forEach(function (q, x) {
      var up = boxes.get(x.parentElement);
      x.style.setProperty('--tl-at', q.from - (up ? up.from : 1) + 1 + ' / span ' + (q.to - q.from + 1));
      mark(g, x, 'tl-cell');
      x.classList.add('tl-box');
    });
  });
}
// in the element's own size, so that it grows with the text
function inEm(px, el) {
  return Math.round((px / (parseFloat(getComputedStyle(el).fontSize) || 16)) * 1000) / 1000 + 'em';
}
// what stands above and below the two versions (rows n high) keeps its order; again when the page puts something beside them later (a button at the end)
function inRows(g, box, n) {
  var top = 0,
    r = 1;
  slice(box.children).forEach(function (el) {
    var at = r;
    if (el.dataset.tl === 'off') return;
    if (el.dataset.tl === 'main' || el.dataset.tl === 'second') {
      if (!top) {
        top = r;
        r += n;
      }
      at = top + (n > 1 ? ' / span ' + n : '');
    } else r++;
    if (el.style.getPropertyValue('--tl-at') === String(at)) return;
    el.style.setProperty('--tl-at', String(at));
    el.style.setProperty('--tl-gap', '0');
    mark(g, el, 'tl-cell');
  });
}
// Arabic script stands lower in its line than Latin: half the difference of the two baselines goes above the other column's paragraphs (the boxes stay level)
function baselines(list) {
  list
    .filter(function (g) {
      return g.how === 'side' && RTL.test(g.parts[g.main].lang) !== RTL.test(g.parts[g.second].lang);
    })
    .map(function (g) {
      var r = RTL.test(g.parts[g.main].lang) ? g.main : g.second,
        o = r === g.main ? g.second : g.main;
      return [g, g.parts[o], (baseline(g, r) - baseline(g, o)) / 2];
    })
    .forEach(function (x) {
      if (!(x[2] > 0)) return;
      x[1].style.setProperty('--tl-base', x[2].toFixed(1) + 'px');
      mark(x[0], x[1], 'tl-low');
    });
}
function baseline(g, l) {
  var u = unitsOf(g, l).filter(function (x) {
    return x.el.tagName === 'P';
  })[0];
  if (!u) return NaN;
  var s = document.createElement('span');
  s.style.cssText = 'display:inline-block;width:0;height:0';
  u.el.prepend(s);
  var d = s.getBoundingClientRect().bottom - u.el.getBoundingClientRect().top;
  s.remove();
  return d;
}
