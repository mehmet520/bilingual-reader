// range.js - which sections print, and their elements

// which of the page's sections print. The host gives the list ({id, label, elements | from, parent}) and the id of the one being
// read; "This Section" and "Whole Page" are two short ways to choose from it, "Selected Sections…" opens it with a checkbox each. Kept for this page: 'this' (the one being read at the time),
// 'all', or the ids of the sections chosen; until the reader chooses the host's default, else the whole page
function range(r) {
  RNG = r && r.sections ? r : null;
  if (dlg && dlg.open) fill();
  return api;
}
function call(x) {
  if (typeof x !== 'function') return x;
  try {
    return x();
  } catch (e) {
    console.error(e);
    return null;
  }
} // a host's error never stops the print: no list, the whole page
function sections() {
  // fewer than two sections (a parent only groups others) are no choice: no row, the whole page
  var l = (RNG && call(RNG.sections)) || [],
    up = {};
  l.forEach(function (x) {
    if (x.parent != null) up[x.parent] = 1;
  });
  return l.filter(function (x) {
    return !up[x.id];
  }).length > 1
    ? l
    : [];
}
function idsOf(v, l) {
  var w = v === 'this' ? [call(RNG.current)] : Array.isArray(v) ? v : [];
  return w.filter(function (id) {
    return l.some(function (x) {
      return x.id === id;
    });
  });
}
function rangeNow() {
  var l = sections(),
    v = store.get(RKEY);
  if (!l.length) return null;
  if (v && v[0] === '[')
    try {
      v = JSON.parse(v);
    } catch (e) {
      v = null;
    }
  if (v === 'all' || (v && v !== 'all' && idsOf(v, l).length)) return v;
  return v !== 'this' && call(RNG.default) === 'this' && idsOf('this', l).length ? 'this' : 'all'; // the place being read is in no section of the list: the whole page
}
function setRange(v) {
  if (v == null) store.remove(RKEY);
  else store.set(RKEY, Array.isArray(v) ? JSON.stringify(v) : v);
  return api;
}
// a section's elements: given, or `from` its heading everything up to the next heading of the same or a higher level
function secEls(x) {
  if (!x.from) return elsOf(x);
  var h = typeof x.from === 'string' ? document.querySelector(x.from) : call(x.from),
    out = [];
  if (!h) return out;
  for (
    var e = h, n = +h.tagName[1];
    e && (e === h || !/^H[1-6]$/.test(e.tagName) || +e.tagName[1] > n);
    e = e.nextElementSibling
  )
    out.push(e);
  return out;
}
// the elements that print: the chosen sections with all their sub-sections, the heading of what a chosen sub-section stands under, and what the
// host prints with every range; null: the whole page
function rangeEls(v) {
  if (v == null || v === 'all') return null;
  var l = sections(),
    by = {},
    ids = idsOf(v, l),
    out = [],
    heads = {};
  l.forEach(function (x) {
    by[x.id] = x;
  });
  if (!ids.length) return null;
  l.forEach(function (x) {
    var line = [];
    for (var y = x; y && line.length < 20; y = by[y.parent]) line.push(y);
    if (
      !line.some(function (y) {
        return ids.indexOf(y.id) >= 0;
      })
    )
      return;
    out = out.concat(secEls(x));
    line.forEach(function (y) {
      heads[y.id] = 1;
    });
  });
  l.forEach(function (x) {
    // over a chosen sub-section: its own elements, of one that holds the sub-section only the heading
    if (!heads[x.id]) return;
    secEls(x).forEach(function (e) {
      if (out.indexOf(e) >= 0) return;
      if (
        !out.some(function (o) {
          return e.contains(o);
        })
      )
        out.push(e);
      else {
        var h = [].filter.call(e.children, function (c) {
          return /^H[1-6]$/.test(c.tagName);
        })[0];
        if (
          h &&
          !l.some(function (y) {
            return y !== x && secEls(y).indexOf(h) >= 0;
          })
        )
          out.push(h);
      }
    }); // not the heading of a sub-section
  });
  if (RNG.with) out = out.concat(elsOf({ elements: RNG.with }));
  out = out.filter(function (e) {
    return e && e.isConnected;
  });
  out.chosen = chosenSecs(ids, l);
  return out.length ? out : null;
}
// the elements of each chosen section, a list each; of one that only groups others: theirs
function chosenSecs(ids, l) {
  return l
    .filter(function (x) {
      return ids.indexOf(x.id) >= 0;
    })
    .reduce(function add(all, x) {
      var els = secEls(x);
      if (els.length) return all.concat([els]);
      return l
        .filter(function (y) {
          return y.parent === x.id && y !== x;
        })
        .reduce(add, all);
    }, []);
}
