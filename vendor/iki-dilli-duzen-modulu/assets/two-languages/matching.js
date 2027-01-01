// matching.js - which paragraphs of two languages belong together

// which units of two languages belong together: [{a: [units], b: [units], n}]; a unit without a counterpart has an empty side
function pairsOf(g, a, b) {
  var k = a + '|' + b,
    back = g.pairs[b + '|' + a],
    out;
  if (g.pairs[k]) return g.pairs[k];
  if (back)
    out = back.map(function (p) {
      return { a: p.b, b: p.a };
    });
  else {
    var A = unitsOf(g, a),
      B = b ? unitsOf(g, b) : [];
    if (!b)
      out = A.map(function (u) {
        return { a: [u], b: [] };
      });
    else out = A[0] && A[0].key && B[0] && B[0].key ? byKey(A, B) : byOrder(A, B);
  }
  out.forEach(function (p, i) {
    p.n = i;
  });
  return (g.pairs[k] = out);
}
function byKey(A, B) {
  var at = {},
    out = [],
    j = 0;
  B.forEach(function (u, i) {
    if (!(u.key in at)) at[u.key] = i;
  });
  A.forEach(function (u) {
    var i = at[u.key];
    if (i === undefined || i < j) return void out.push({ a: [u], b: [] });
    while (j < i) out.push({ a: [], b: [B[j++]] });
    out.push({ a: [u], b: [B[j++]] });
  });
  while (j < B.length) out.push({ a: [], b: [B[j++]] });
  return out;
}
// without numbers: one to one where the blocks are of the same kinds, else by their lengths, from heading to heading
function byOrder(A, B) {
  var tags = function (L) {
      return L.map(function (u) {
        return u.el.tagName;
      }).join();
    },
    heads = function (L) {
      return L.filter(function (u) {
        return /^H[1-6]$/.test(u.el.tagName);
      });
    },
    ha = heads(A),
    hb = heads(B),
    out = [],
    i = 0,
    j = 0;
  if (tags(A) === tags(B))
    return A.map(function (u, k) {
      return { a: [u], b: [B[k]] };
    });
  var part = function (x, y) {
    var m = 0,
      n = 0;
    matchBlocks(x, y).forEach(function (s) {
      out.push({ a: x.slice(m, (m += s[0])), b: y.slice(n, (n += s[1])) });
    });
  };
  if (ha.length && tags(ha) === tags(hb))
    ha.forEach(function (h, k) {
      var x = A.indexOf(h),
        y = B.indexOf(hb[k]);
      part(A.slice(i, x), B.slice(j, y));
      out.push({ a: [h], b: [hb[k]] });
      i = x + 1;
      j = y + 1;
    });
  part(A.slice(i), B.slice(j));
  return out;
}

// paragraphs of two versions with other numbers of them: [[how many of x, how many of y]]. Two belong together when their lengths fit and when they share
// words (names, numbers, the examples both versions quote); a paragraph may stand in one version alone (1-0, 0-1) or answer to two (1-2, 2-1)
function matchBlocks(x, y) {
  var see = function (u) {
      var t = flat(u.el.textContent),
        words = new Set();
      (t.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).forEach(function (w) {
        if (w.length > 2 || /\p{N}/u.test(w)) words.add(w);
      });
      return { n: Math.max(1, t.length), words: words, tag: u.el.tagName };
    },
    A = x.map(see),
    B = y.map(see),
    sum = function (L) {
      return L.reduce(function (n, q) {
        return n + q.n;
      }, 0);
    },
    best = [[{ c: 0 }]],
    out = [],
    i,
    j;
  var cost = function (a, b) {
    var la = sum(a),
      lb = sum(b),
      all = new Set(),
      both = 0,
      fewer = Infinity;
    [a, b].forEach(function (L, k) {
      var own = new Set();
      L.forEach(function (q) {
        q.words.forEach(function (w) {
          own.add(w);
        });
      });
      fewer = Math.min(fewer, own.size);
      if (k)
        own.forEach(function (w) {
          if (all.has(w)) both++;
        });
      all = own;
    });
    return (
      Math.abs(la - lb) / (la + lb) +
      1 -
      both / Math.max(4, fewer) +
      (a[0].tag === b[0].tag ? 0 : 0.3) +
      (a.length + b.length > 2 ? 0.3 : 0)
    );
  };
  for (i = 0; i <= A.length; i++)
    for (j = 0; j <= B.length; j++) {
      best[i] = best[i] || [];
      if (!i && !j) continue;
      [
        [1, 1],
        [1, 0],
        [0, 1],
        [1, 2],
        [2, 1],
      ].forEach(function (d) {
        var q = i >= d[0] && j >= d[1] && best[i - d[0]][j - d[1]];
        if (!q) return;
        var c = q.c + (d[0] && d[1] ? cost(A.slice(i - d[0], i), B.slice(j - d[1], j)) : ALONE);
        if (!best[i][j] || c < best[i][j].c) best[i][j] = { c: c, d: d };
      });
    }
  for (i = A.length, j = B.length; i || j;) {
    var d = best[i][j].d;
    out.unshift(d);
    i -= d[0];
    j -= d[1];
  }
  return out;
}
