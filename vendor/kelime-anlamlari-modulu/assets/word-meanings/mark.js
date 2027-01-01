// mark.js - the marks in the text

// marking
// A shown entry is marked (.wm) at every place its word stands in: first as recorded, the first whole-word match in its own segment, then everywhere else in
// the segments of its language, the word as it stands or one of its other spellings on the page ("f", found when the page is made; an abbreviation as it is
// written). What is recorded in a segment comes before the match of an entry recorded elsewhere. Every mark has a dotted line; the first one of an entry in a
// section is bold too (.wm1; ui-template.md §10.8). Never in the SKIP places, nor (elsewhere than recorded) in a link or a control
var NEAR = /[\p{L}\p{M}\p{N}]/u;
var RX = function (t) {
    return t.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&').replace(/\s+/g, '\\s+');
  },
  flat1 = function (t) {
    return t.replace(/\s+/g, ' ');
  };
function spellings(e) {
  return [e.w].concat(kindOf(e) !== 'abbr' && Array.isArray(e.f) ? e.f : []);
}
// the one matcher of words in a text (the marks, wm.entry, the places of a list's row in print): of a list [{id, e}] in one language; find(text) -> [[index,
// spelling, x]], the longest first; a spelling of two entries belongs to the one written so, else to none
function matcher(L) {
  var own = new Map(),
    by = new Map();
  L.forEach(function (x) {
    own.set(x.e.w, own.has(x.e.w) ? null : x);
  });
  L.forEach(function (x) {
    spellings(x.e)
      .slice(1)
      .forEach(function (f) {
        by.set(f, by.has(f) ? null : x);
      });
  });
  own.forEach(function (x, w) {
    by.set(w, x);
  });
  var ws = Array.from(by.keys())
    .filter(function (w) {
      return by.get(w);
    })
    .sort(function (a, b) {
      return b.length - a.length;
    });
  if (!ws.length) return null;
  // the word's edges are looked at outside the expression: one with \p{L} takes long to compile, and there is one a segment (174 ms at the first opening of a page with 1000 marks, without it 10)
  var re = new RegExp(ws.map(RX).join('|'), 'g'),
    edge = function (t, a, z) {
      return (
        !NEAR.test(t[a - 1] || '') &&
        !NEAR.test(t[z] || '') &&
        !(/[-‑]/.test(t[a - 1] || '') && LETTER.test(t[a - 2] || '')) &&
        !(/[-‑]/.test(t[z] || '') && LETTER.test(t[z + 1] || ''))
      );
    };
  return {
    find: function (t) {
      var out = [],
        m;
      re.lastIndex = 0;
      while ((m = re.exec(t))) {
        var a = m.index,
          w = m[0];
        if (!edge(t, a, a + w.length))
          w = ws.filter(function (x) {
            return x.length < w.length && t.startsWith(x, a) && edge(t, a, a + x.length);
          })[0];
        if (w) {
          out.push([a, w, by.get(flat1(w))]);
          re.lastIndex = a + w.length;
        } else re.lastIndex = a + 1;
      }
      return out;
    },
    of: function (w) {
      return by.get(w) || null;
    },
  };
}
// the segments of the page: {el, k: its key, lang}, in document order, not those in the module's own lists
function segments() {
  return [].filter
    .call(document.querySelectorAll(segment), function (el) {
      return el.closest(scope) && !el.closest('.wpan');
    })
    .map(function (el) {
      return { el: el, k: keyOf(el), lang: langAt(el) };
    });
}
var short = function (l) {
  return String(l || '').slice(0, 2);
};
function byLang(L) {
  var o = {};
  L.forEach(function (x) {
    var l = short(segLang(x.k) || D.src);
    (o[l] = o[l] || []).push(x);
  });
  Object.keys(o).forEach(function (l) {
    o[l] = matcher(o[l]);
  });
  return o;
}
function shownAll() {
  var L = [];
  wm.kinds().forEach(function (kd) {
    L = L.concat(shown(kd));
  });
  return L;
}
// the matchers of the shown entries, one a language
function known() {
  var c = cache();
  return (
    c.known ||
    (c.known = byLang(
      shownAll().filter(function (x) {
        return langShown(segLang(x.k));
      })
    ))
  );
}
var BLANK = document.createElement('span');
BLANK.className = 'wm';
BLANK.tabIndex = -1;
BLANK.setAttribute('role', 'button');
BLANK.setAttribute('aria-haspopup', 'dialog');
function wrap(t, i, w, id, e) {
  // the text node cut in three, the middle in a mark
  var n = i ? t.splitText(i) : t;
  if (n.length > w.length) n.splitText(w.length);
  var sp = BLANK.cloneNode(false);
  sp.setAttribute('data-w', flat1(w));
  sp.setAttribute('data-k', kindOf(e));
  sp.setAttribute('data-id', id);
  n.parentNode.replaceChild(sp, n);
  sp.appendChild(n);
  return sp;
}
wm.mark = function () {
  if (settled === null) {
    settled = false;
    settled = settleRequests();
  } // requests the new page has filled
  fresh = false;
  if (!D || !D.items) return 0;
  var n = 0,
    by = {},
    local = {};
  shownAll().forEach(function (x) {
    (by[x.k] = by[x.k] || []).push(x);
  });
  Object.keys(by).forEach(function (k) {
    var p = elOf(k);
    if (!p || !langShown(langAt(p))) return;
    var sl = langAt(p);
    by[k].forEach(function (y) {
      var e = y.e;
      if (e.s) return; // it stands in a text a script writes (its own sentence): a mark there would be written over, or break that script's text
      partsOf(p).some(function (root) {
        var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT),
          t;
        while ((t = tw.nextNode())) {
          if (t.parentElement.closest(skip)) continue;
          if (root.contains(t.parentElement.closest('[lang]')) && langAt(t.parentElement) !== sl) continue; // a part in another language
          var x = t.textContent,
            i = x.indexOf(e.w);
          while (i >= 0 && (LETTER.test(x[i - 1] || '') || LETTER.test(x[i + e.w.length] || '')))
            i = x.indexOf(e.w, i + 1);
          if (i < 0) continue;
          wrap(t, i, e.w, y.id, e);
          n++;
          return true;
        }
        return false;
      });
    });
    local[k] = matcher(
      by[k].filter(function (y) {
        return !y.e.s;
      })
    );
  });
  var M = known();
  segments().forEach(function (g) {
    // a text a script writes is left alone: a read-out (output, aria-live), a segment with a request of its own sentence
    if (
      g.el.closest('output,[aria-live]') ||
      ((D.items || {})[g.k] || []).some(function (e) {
        return e && e.s;
      })
    )
      return;
    var here = local[g.k],
      all = M[short(g.lang)];
    if ((!here && !all) || !langShown(g.lang)) return;
    var tw = document.createTreeWalker(g.el, NodeFilter.SHOW_TEXT),
      t,
      T_ = [];
    while ((t = tw.nextNode())) if (t.length > 1) T_.push(t);
    T_.forEach(function (t) {
      var hit = here ? here.find(t.nodeValue) : [];
      if (all)
        all.find(t.nodeValue).forEach(function (h) {
          if (
            !hit.some(function (o) {
              return h[0] < o[0] + o[1].length && o[0] < h[0] + h[1].length;
            })
          )
            hit.push(h);
        });
      if (!hit.length) return;
      var q = t.parentElement;
      if (q.closest(segment) !== g.el || q.closest(NOMARK) || langAt(q) !== g.lang) return;
      hit
        .sort(function (a, b) {
          return b[0] - a[0];
        })
        .forEach(function (h) {
          wrap(t, h[0], h[1], h[2].id, h[2].e);
          n++;
        }); // from the end: the node before keeps its place
    });
  });
  firsts();
  return n;
};
// the section a place is in, for the bold mark: cfg.section (a selector, or a function: element -> anything that names it), else what stands under one heading
// of the page's main level (h2, else h1)
function firsts() {
  var A = [].slice.call(document.querySelectorAll(scope + ' .wm')).filter(function (m) {
      return !m.closest('.wpan');
    }),
    H = [],
    sec = 0,
    seen = null,
    last = null,
    segs = new Set(),
    stop = null;
  if (!cfg.section) {
    H = [].slice.call(document.querySelectorAll(scope + ' h2'));
    if (!H.length) H = [].slice.call(document.querySelectorAll(scope + ' h1'));
  }
  A.forEach(function (m) {
    var s;
    if (cfg.section) s = typeof cfg.section === 'function' ? cfg.section(m) : m.closest(cfg.section);
    else {
      while (sec < H.length && (H[sec].contains(m) || H[sec].compareDocumentPosition(m) & 4)) sec++;
      s = sec;
    }
    if (!seen || s !== last) {
      seen = new Set();
      last = s;
      stop = {};
    }
    var first = !seen.has(m.dataset.id);
    seen.add(m.dataset.id);
    m.classList.toggle('wm1', first);
    m._sec = stop;
    // one Tab stop per segment with a bold mark; ← → go on through the marks of the section (roving tabindex): a page is not a Tab path through every occurrence
    var g = m.closest(segment);
    m.tabIndex = first && !segs.has(g) ? (segs.add(g), 0) : -1;
  });
}
document.addEventListener(
  'keydown',
  function (e) {
    if ((e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
    var m = e.target && e.target.closest && e.target.closest(scope + ' .wm');
    if (!m || !m._sec) return;
    var all = [].filter.call(document.querySelectorAll(scope + ' .wm'), function (x) {
        return x._sec === m._sec && x.offsetParent !== null;
      }),
      nx = all[all.indexOf(m) + (e.key === 'ArrowRight' ? 1 : -1)];
    if (!nx) return;
    var g = m.closest(segment);
    if (nx.closest(segment) === g) {
      m.tabIndex = -1;
      nx.tabIndex = 0;
    } // Tab comes back to the word the reader left
    e.preventDefault();
    e.stopPropagation();
    nx.focus();
  },
  true
);
wm.unmark = function () {
  var P = new Set();
  document.querySelectorAll(scope + ' .wm').forEach(function (m) {
    var p = m.parentNode;
    while (m.firstChild) p.insertBefore(m.firstChild, m);
    p.removeChild(m);
    P.add(p);
  });
  P.forEach(function (p) {
    p.normalize();
  });
};
// A marked word (.wm) opens with its own entry: the whole term, also when it has several words or breaks over two lines
wm.wordOf = function (m) {
  var n = m && m.firstChild;
  return n && n.nodeType === 3 ? { w: m.dataset.w || n.textContent, node: n, lang: langAt(m), i: 0 } : null;
};
