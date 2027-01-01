// api.js - TL

var api = {
  set: function (o, info) {
    return set(o, info);
  },
  swap: function (info) {
    return state.second ? set({ main: state.second }, info) : false;
  },
  cycle: cycle,
  get: get,
  languages: function () {
    return languages.slice();
  },
  name: langName,
  pair: pair,
  textOf: function (x) {
    var w = locate(x);
    if (!w) return null;
    var s = w.g.el.closest('[id]'),
      role = w.v === w.g.main ? 'main' : w.v === w.g.second ? 'second' : '';
    return {
      lang: w.v,
      key: w.u.key || String(w.u.i),
      section: s ? s.id : '',
      unit: w.u.el,
      sentence: w.from,
      role: role,
      text: w.g.el,
      main: w.g.main || '',
      second: w.g.second || '',
    };
  },
  mates: function (x) {
    var w = locate(x);
    return w ? matesOf(w, w.g) : [];
  },
  // the languages a text shows now: {main, second, how}
  shown: function (el) {
    var g = groupOf(el);
    return g ? { main: g.main || '', second: g.second || '', how: g.how || '' } : null;
  },
  // the paragraphs of a text in a language, in order; the one with a number; the sentence elements of one (make: they are made when there are none yet)
  units: function (el, lang) {
    var g = groupOf(el);
    return g && g.parts[lang || g.main] ? unitsOf(g, lang || g.main).map(elOf) : [];
  },
  unit: function (el, key, lang) {
    var g = groupOf(el),
      l = g && (lang || g.main || g.langs[0]);
    return (
      (g &&
        g.parts[l] &&
        unitsOf(g, l)
          .filter(function (u) {
            return (u.key || String(u.i)) === String(key);
          })
          .map(elOf)[0]) ||
      null
    );
  },
  cuts: function (el, make) {
    var u = UNIT.get(el);
    if (u && make && !u.spans) {
      turn++;
      wrap(u);
    }
    return ((u && u.spans) || []).slice();
  },
  text: function (x) {
    var w = locate(x);
    return w ? textOfUnit(w.u) : '';
  },
  flash: function (x) {
    var w = locate(x);
    if (w) flash(w, w.g);
    return !!w;
  },
  fit: function (el) {
    var list = groups.filter(function (g) {
      return g.how === 'side' && (!el || g.el.contains(el) || el.contains(g.el));
    });
    if (ready && list.length) lay(layoutNow() === shown ? list : groups);
  },
  parts: function (x) {
    var w = locate(x);
    return !w ? [] : away(w.u) ? w.u.spans.slice() : [w.u.el];
  },
  sentences: function (on) {
    if (on === undefined || !!on === wantSentences) return wantSentences;
    wantSentences = !!on;
    if (!ready) return wantSentences;
    change(
      function () {
        lay(groups);
      },
      { flash: false }
    );
    return wantSentences;
  },
  refresh: refresh,
  plain: function (fn) {
    var back = holdFocus(),
      stood = bars.map(function (b) {
        return b.nextSibling;
      });
    flashing.forEach(unflash);
    groups.forEach(forget);
    bars.forEach(function (b) {
      b.remove();
    });
    try {
      return fn();
    } finally {
      bars.forEach(function (b, i) {
        stood[i].before(b);
      });
      groups.forEach(clearGroup);
      if (ready) lay(groups);
      back();
    }
  },
  control: control,
  on: function (name, fn) {
    if (name === 'change') hooks.push(fn);
    return api;
  },
  groups: function () {
    return groups.map(function (g) {
      return { el: g.el, parts: Object.assign({}, g.parts), main: g.main, second: g.second || null, how: g.how };
    });
  },
  pairs: function (el) {
    var of = function (test) {
        return groups.filter(test)[0];
      },
      g =
        of(function (x) {
          return x.langs.some(function (l) {
            return x.parts[l].contains(el);
          });
        }) ||
        of(function (x) {
          return x.el === el || x.el.contains(el) || el.contains(x.el);
        });
    return !g
      ? []
      : pairsOf(g, g.main, g.second).map(function (p) {
          return [p.a.map(elOf), p.b.map(elOf)];
        });
  },
};
