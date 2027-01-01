// list-order.js - the lists: which entries, in which order

// the lists
// One card of every list (ui-template.md 10.5), the word box's format: the dictionary form in bold (left on a computer or tablet,
// above on a phone); its meanings or equivalents, a term's explanation, the example box
wm.row = function (e, on, textLang) {
  var P = wm.parts(e, textLang || D.src || '');
  var t = document.createElement('div');
  t.className = 'wlt';
  t.setAttribute('translate', 'no');
  t.append(headEl(document.createElement('b'), P), cardBody(P, document.createElement('div')));
  t.lastChild.className = 'wbd';
  return t;
};
// Document order of the segments
var cmpEl = function (A, B) {
  return A && B && A !== B ? (A.compareDocumentPosition(B) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1) : 0;
};
// Derived values (the marked and ranked entries, the word count, the document order) are computed once and kept until the data,
// the list edits or a reader's choice changes: cache() starts afresh when its signature differs (the host may change the data)
var ver = 0,
  memo = { sig: null },
  fresh = false;
var cache = function () {
  if (fresh) return memo; // within one task the signature is computed once
  fresh = true;
  Promise.resolve().then(function () {
    fresh = false;
  });
  var n = 0;
  ['items', 'more'].forEach(function (g) {
    var v = D[g] || {};
    for (var k in v) n += (v[k] || []).length + 1;
  });
  var ed = wm.ed || {},
    eo = ed.order || {},
    en = (ed.removed || []).length;
  for (var kk in eo) en += 1000 * (eo[kk] || []).length;
  var sig = [
    ver,
    n,
    en,
    list('wordKindsOff'),
    list('wordLangsOff'),
    store.get('wordsPer1000:word'),
    store.get('wordsPer1000:term'),
  ].join('|');
  if (memo.sig !== sig) memo = { sig: sig, base: {}, pool: {}, shown: {}, sorted: {} };
  return memo;
};
wm.invalidate = function () {
  ver++;
  fresh = false;
  segText.clear();
  segWords.clear();
};
var order = function (k) {
  // a segment's place in the document
  var c = cache();
  if (!c.order || !c.order.has(k)) {
    var keys = {};
    ['h', 'items', 'more'].forEach(function (g) {
      Object.keys(D[g] || {}).forEach(function (x) {
        keys[x] = 1;
      });
    });
    var L = Object.keys(keys)
      .map(function (x) {
        return [x, elOf(x)];
      })
      .filter(function (x) {
        return x[1];
      });
    L.sort(function (a, b) {
      return cmpEl(a[1], b[1]);
    });
    c.order = new Map(
      L.map(function (x, i) {
        return [x[0], i];
      })
    );
  }
  return c.order.has(k) ? c.order.get(k) : 1e9;
};
var shownKey = function (k) {
  return langShown(segLang(k));
};
// The marked entries of a kind in document order: [{k, e}] (a kind switched off or a hidden text language: none)
// The marked entries of a kind: the data's "items", or, once the reader changed the number per 1000 words or edited the ranked
// list (order, ×), the first ones of the ranked candidates ("items" and "more"): the page follows at once, no rebuild, no AI.
// Abbreviations: all of them (no number). -> [{k, e}] in document order
wm.marked = function (kind) {
  if (wm.kinds().indexOf(kind) < 0) return [];
  var c = cache();
  if (c.sorted[kind]) return c.sorted[kind];
  var L = shown(kind)
    .slice()
    .sort(function (a, b) {
      return order(a.k) - order(b.k) || a.at - b.at;
    });
  if (kind === 'abbr') {
    // an abbreviation with entries in two text languages (Abb., KIT): listed once, the first one
    var seen = {};
    L = L.filter(function (x) {
      var w = x.e.w.toLowerCase();
      return seen[w] ? false : (seen[w] = 1);
    });
  }
  return (c.sorted[kind] = L);
};
var base = function (kind) {
  // the data's marked entries of a kind
  var c = cache();
  if (c.base[kind]) return c.base[kind];
  var out = [];
  Object.keys(D.items || {})
    .filter(shownKey)
    .forEach(function (k) {
      var t = textOf(k);
      D.items[k].forEach(function (e) {
        if (e && e.w && e.m && kindOf(e) === kind) out.push({ id: k + '|' + e.w, k: k, e: e, at: t.indexOf(e.w) });
      });
    });
  return (c.base[kind] = out);
};
var shown = function (kind) {
  var c = cache();
  if (c.shown[kind]) return c.shown[kind];
  return (c.shown[kind] = shownNow(kind));
};
var shownNow = function (kind) {
  var rm = new Set(wm.ed.removed || []),
    b = base(kind).filter(function (x) {
      return !rm.has(x.id);
    }),
    cnt = (wm.ed.count || {})[kind];
  if (
    kind === 'abbr' ||
    (cnt == null && wm.per1000(kind) == null && !(wm.ed.order || {})[kind] && !(wm.ed.removed || []).length)
  )
    return b;
  // the reader's moves set how many are shown (count); else the number per 1000 words, else the file's own
  var v = wm.per1000(kind),
    n = typeof cnt === 'number' ? cnt : v == null ? base(kind).length : countAt(kind, v);
  // an entry the file marks and the edited order has not (a requested word filled since) is shown too: it was added after the reader's count
  var ord = (wm.ed.order || {})[kind];
  if (typeof cnt === 'number' && ord) {
    var known = new Set(ord);
    n += pool(kind).filter(function (x) {
      return x.on && !known.has(x.id);
    }).length;
  }
  return pool(kind).slice(0, Math.max(0, n));
};
// The file's own number per 1000 words of a kind: what the Words tab shows before the reader changes it
var perOf = function (kind) {
  return Math.round((base(kind).length * 1000) / wm.wordCount());
};
// How many entries a number per 1000 words marks: the file's own number exactly the file's marked entries (entering it again
// brings them back: rounding twice would give one more or less), any other round(number × words / 1000), never across the
// file's own count
var countAt = function (kind, v) {
  var b = base(kind).length,
    v0 = perOf(kind),
    n = Math.round((v * wm.wordCount()) / 1000);
  return v === v0 ? b : v < v0 ? Math.min(n, b) : Math.max(n, b);
};
var shownIds = function () {
  var c = cache();
  if (c.ids) return c.ids;
  var s = new Set();
  wm.kinds().forEach(function (k) {
    shown(k).forEach(function (x) {
      s.add(x.id);
    });
  });
  return (c.ids = s);
};
// The words of the shown segments (the base of the numbers per 1000 words): the segments of "h", "items" and "more"
wm.wordCount = function () {
  var c = cache();
  if (c.wc) return c.wc;
  var keys = {};
  ['h', 'items', 'more'].forEach(function (g) {
    Object.keys(D[g] || {}).forEach(function (k) {
      keys[k] = 1;
    });
  });
  var all = Object.keys(keys),
    segs = new Set(all.map(elOf).filter(Boolean)),
    n = 0;
  all.filter(shownKey).forEach(function (k) {
    n += wordsOf(k, segs);
  });
  return (c.wc = n || 1);
};
// The reader's number per 1000 words of a kind (Words tab), or null (the file's own)
wm.per1000 = function (kind) {
  var v = store.get('wordsPer1000:' + kind);
  return v == null || v === '' || isNaN(+v) ? null : Math.max(0, +v);
};
// Every candidate of a kind, ranked: the reader's order, else the marked ones first, then by "r" and document order
var pool = function (kind) {
  var c = cache();
  if (c.pool[kind]) return c.pool[kind];
  var out = [],
    rm = new Set(wm.ed.removed || []),
    ord = (wm.ed.order || {})[kind];
  [
    ['items', 1],
    ['more', 0],
  ].forEach(function (g) {
    Object.keys((D && D[g[0]]) || {})
      .filter(shownKey)
      .forEach(function (k) {
        var p = elOf(k),
          t = textOf(k),
          o = order(k);
        D[g[0]][k].forEach(function (e) {
          if (!e || !e.w || kindOf(e) !== kind) return;
          out.push({ id: k + '|' + e.w, k: k, e: e, on: g[1], p: p || null, o: o, at: t.indexOf(e.w) });
        });
      });
  });
  var L = out.filter(function (x) {
    return !rm.has(x.id);
  });
  if (ord) {
    var ix = new Map(
        ord.map(function (id, i) {
          return [id, i];
        })
      ),
      at = function (x) {
        return ix.has(x.id) ? ix.get(x.id) : x.on ? -1 : 1e9;
      };
    L.sort(function (a, b) {
      return at(a) - at(b);
    });
  } else
    L.sort(function (a, b) {
      return b.on - a.on || (b.e.r || 5) - (a.e.r || 5) || a.o - b.o || a.at - b.at;
    });
  return (c.pool[kind] = L);
};
// Off-list words / Off-list terms: the ranked candidates that are not shown (the shown ones are in Words / Terms)
wm.all = function (kind) {
  var c = cache();
  c.all = c.all || {};
  if (c.all[kind]) return c.all[kind];
  var on = new Set(
    shown(kind).map(function (x) {
      return x.id;
    })
  );
  return (c.all[kind] = pool(kind)
    .filter(function (x) {
      return !on.has(x.id);
    })
    .map(function (x) {
      return Object.assign({}, x, { on: 0 });
    }));
};
