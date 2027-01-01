// former-styles.js - the answer styles of earlier versions

// the older setting <key>.styles (one text, a style per line, in the language of that day) read once into the list: a line as it came is
// untouched, one with a known name or a known text is changed, every other one is the reader's own. One that is missing is hidden only when the
// reader's older list had it: the tool's own older styles (cfg.oldStyles: {en: ['Name: instruction', …], tr, de}), else the module's five; a style
// that came later is shown
var OLDFIVE = ['brief', 'steps', 'detail', 'example', 'drawing'];
function oldText(old) {
  var gen = (SETS.general || {}).styles || [],
    O = { all: [], here: {}, host: [], had: [] };
  var same = function (a, n) {
    return a.name === n.name && a.text === n.text;
  };
  O.lines = old
    .split('\n')
    .map(function (l) {
      return l.trim();
    })
    .filter(Boolean)
    .map(function (l) {
      return { name: styleName(l), text: styleTip(l) };
    });
  Object.keys(PROMPTS).forEach(function (l) {
    baseItems('styles', null, l, true).forEach(function (b) {
      O.here[b.id] = 1;
      [b.text]
        .concat(
          (b.was || []).map(function (t) {
            return word(t, null, l);
          })
        )
        .forEach(function (t) {
          O.all.push({ id: b.id, name: b.name, text: t });
        });
    });
    gen.forEach(function (o) {
      [o.text].concat(o.was || []).forEach(function (t) {
        O.all.push({ id: o.id, name: word(o.name, null, l), text: word(t, null, l), gen: true });
      });
    });
    ((cfg.oldStyles || {})[l] || []).forEach(function (p, i) {
      O.host.push({ id: lineId((cfg.oldStyles.en || [])[i] || p, gen, i), name: styleName(p), text: styleTip(p) });
    });
  });
  O.all = O.all.concat(O.host);
  O.known = function (n) {
    return O.all.some(function (a) {
      return same(a, n);
    });
  };
  O.fromHost = function (n) {
    return O.host.some(function (a) {
      return same(a, n);
    });
  };
  if (cfg.oldStyles)
    O.had = O.host.map(function (b) {
      return b.id;
    });
  else if (!cfg.questionSet && hostPrompt('styles', 'en')) O.had = Object.keys(O.here);
  // a text without one line of the module's as it came is from a list the module does not know: nothing in it says what the reader took out
  else if (
    O.lines.some(function (n) {
      return O.all.some(function (a) {
        return a.gen && same(a, n);
      });
    })
  )
    O.had = OLDFIVE;
  O.had = O.had.filter(function (id, i) {
    return O.had.indexOf(id) === i;
  });
  return O;
}
function readOld(O) {
  var o = { edit: {}, hide: [], order: [], own: [] },
    used = {},
    res = [];
  var take = function (same, put) {
    O.lines.forEach(function (n, i) {
      if (res[i]) return;
      var b = O.all.filter(function (a) {
        return !used[a.id] && same(a, n);
      })[0];
      if (!b) return;
      used[b.id] = 1;
      res[i] = b.id;
      if (put) o.edit[b.id] = put(n);
    });
  };
  var low = function (t) {
    return t.toLocaleLowerCase();
  };
  take(function (a, n) {
    return a.name === n.name && a.text === n.text;
  });
  take(
    function (a, n) {
      return O.here[a.id] && low(a.name) === low(n.name);
    },
    function (n) {
      return { text: n.text };
    }
  );
  take(
    function (a, n) {
      return O.here[a.id] && a.text === n.text;
    },
    function (n) {
      return { name: n.name };
    }
  );
  O.lines.forEach(function (n, i) {
    if (!res[i]) {
      res[i] = newOwn() + i;
      o.own.push({ id: res[i], name: n.name, text: n.text });
    }
  });
  o.hide = O.had.filter(function (id) {
    return !used[id];
  });
  o.order = res;
  return o;
}
// a list moved over before the module knew the tool's older styles: they were taken for the reader's changes, and a style that came later was
// hidden. Read again once, only when that shows and the reader has not touched the list since; nothing is hidden that is not hidden now
function mend(O) {
  var o = load('styles'),
    at = {},
    bad = false,
    wrong = false;
  var line = function (id, fits) {
    var i = -1;
    O.lines.some(function (n, k) {
      if (at[k] || !fits(n)) return false;
      i = k;
      return true;
    });
    if (i < 0) bad = true;
    else {
      at[i] = id;
      if (O.fromHost(O.lines[i])) wrong = true;
    }
  };
  o.own.forEach(function (q) {
    line(q.id, function (n) {
      return n.name === q.name && n.text === q.text;
    });
  });
  Object.keys(o.edit).forEach(function (id) {
    var e = o.edit[id];
    line(id, function (n) {
      return (!e.text || n.text === e.text) && (!e.name || n.name === e.name);
    });
  });
  O.lines.forEach(function (n, i) {
    if (at[i]) return;
    var b = O.all.filter(function (a) {
      return a.name === n.name && a.text === n.text;
    })[0];
    if (b) at[i] = b.id;
    else bad = true;
  });
  var ids = O.lines.map(function (n, i) {
      return at[i];
    }),
    now = inOrder(hereIds('styles', o), o.order).filter(function (id) {
      return ids.indexOf(id) >= 0;
    });
  if (
    bad ||
    !wrong ||
    o.hide.some(function (id) {
      return ids.indexOf(id) >= 0;
    }) ||
    now.join('\n') !==
      ids
        .filter(function (id) {
          return now.indexOf(id) >= 0;
        })
        .join('\n')
  )
    return;
  var n = readOld(O);
  n.hide = n.hide.filter(function (id) {
    return o.hide.indexOf(id) >= 0;
  });
  keep('styles', n);
}
function moveStyles() {
  var old = get('styles', '');
  if (!old) return;
  if (!store.get(LISTS.styles)) keep('styles', readOld(oldText(old)));
  else if (cfg.oldStyles && !store.get('stylesmoved')) mend(oldText(old));
  if (cfg.oldStyles) store.set('stylesmoved', '1');
}
moveStyles();
