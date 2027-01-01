// engine.js - one theme: four layers with a colour and a lock; what is unlocked is derived. Pure

function create(preset, saved, opts) {
  opts = opts || {};
  var profile = SPEC.profiles[opts.profile] ? opts.profile : 'study',
    SP = SPEC.profiles[profile],
    CM = SP.cardMain;
  var EXTRA = Object.keys(opts.extra || {}).filter(function (k) {
    return /^#[0-9a-f]{6}$/i.test(opts.extra[k]);
  });
  var PR = pairsOf(SP, EXTRA);
  var P = {};
  Object.keys(preset).forEach(function (k) {
    var v = String(preset[k]).trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(v)) P[k] = v;
  });
  EXTRA.forEach(function (k) {
    P[k] = opts.extra[k].toLowerCase();
  });
  var XINK = /^#[0-9a-f]{6}$/i.test(opts.extraInk || '') ? opts.extraInk.toLowerCase() : '';
  if (XINK) PR = pairsOf(SP, EXTRA, true); // what the reader sees is measured; the solver keeps the theme's text readable on them too
  var BOXN = SP.box.filter(function (b) {
      return b !== 'cM' && P[b];
    }),
    m = [0, 0, 0];
  BOXN.forEach(function (b) {
    lab(P[b]).forEach(function (v, i) {
      m[i] += v / BOXN.length;
    });
  });
  var ref0 = BOXN.length ? hexLab(m[0], m[1], m[2]) : null;
  var seed0 = { page: P.paper, card: P[CM], box: ref0, text: P.ink };
  // tone difference card - page in OKLCH lightness: its size is the slider, its direction (card lighter or darker) the preset's
  // At most 8 %: next to black a small visible step is a large OKLCH step (Night: #000000 -> #131313 is 18.7 %), which on a
  // lighter page would set the panel far apart and leave the coloured text little room. The preset itself keeps its own card.
  var dL = lch(P[CM])[0] - lch(P.paper)[0],
    dir0 = dL < -1e-4 ? -1 : 1,
    dir = dir0,
    gap0 = Math.min(0.08, Math.abs(dL));
  var S, tok;
  function reset() {
    S = {
      seeds: Object.assign({}, seed0),
      locks: { page: false, card: false, box: false, text: false },
      gap: gap0,
      semantic: 'keep',
      boxTouched: false,
      problem: null,
    };
    tok = Object.assign({}, P);
    dir = dir0;
  }
  // an edit as it was stored, or none
  function load(saved) {
    reset();
    if (!saved || !saved.seeds) return;
    S = Object.assign(S, JSON.parse(JSON.stringify(saved)), { problem: null });
    tok = Object.assign({}, P, saved.t || {});
    var d = lch(S.seeds.card)[0] - lch(S.seeds.page)[0];
    if (Math.abs(d) > 1e-4) dir = d < 0 ? -1 : 1; // the reader may have put the card on the other side of the page
  }
  load(saved);

  // card = page hue, chroma scaled as in the preset, lightness + gap (at most white); page from card the other way round
  var kC = Math.max(0.2, Math.min(1.5, lch(P[CM])[1] / Math.max(lch(P.paper)[1], 0.004)));
  function cardFromPage(pg) {
    if (pg === P.paper && Math.abs(S.gap - gap0) < 1e-6) return P[CM];
    var p = lch(pg);
    return hexL(Math.max(0, Math.min(1, p[0] + dir * S.gap)), p[1] * kC, p[2]);
  }
  function pageFromCard(cd) {
    if (cd === P[CM] && Math.abs(S.gap - gap0) < 1e-6) return P.paper;
    var c = lch(cd);
    return hexL(Math.max(0, Math.min(1, c[0] - dir * S.gap)), c[1] / kC, c[2]);
  }
  function boxes(B) {
    var o = {};
    if (!ref0 || !B) return o;
    if (!S.boxTouched && B === seed0.box) {
      SP.box.forEach(function (b) {
        if (P[b]) o[b] = P[b];
      });
      return o;
    }
    var s = lch(B),
      r = lch(ref0),
      sg = dark(B) === dark(ref0) ? 1 : -1;
    SP.box.forEach(function (b) {
      if (!P[b]) return;
      var i = lch(P[b]),
        L = s[0] + sg * (i[0] - r[0]);
      var keepHue = !S.boxTouched || (S.semantic === 'keep' && SP.semantic.indexOf(b) >= 0);
      o[b] = keepHue
        ? hexL(L, Math.min(0.16, i[1] * Math.min(3, s[1] / Math.max(r[1], 0.004))), i[2])
        : hexL(L, s[1] * Math.max(0.4, Math.min(1.6, i[1] / Math.max(r[1], 0.004))), s[2]);
    });
    return o;
  }
  function backgrounds(s) {
    var t = { paper: s.page };
    t[CM] = s.card;
    SP.card.forEach(function (n) {
      if (n === CM || !P[n]) return;
      t[n] = P[n] === P.paper ? s.page : follow(P[n], P[CM], s.card, false);
    });
    EXTRA.forEach(function (k) {
      t[k] = P[k];
    });
    return separate(Object.assign(t, boxes(s.box)));
  }
  // a meaning box nearer than 1.08:1 to the page or the card: its lightness moves away from them (darker on a light page, lighter
  // on a dark one), hue and chroma kept
  function separate(t) {
    var by = {};
    (SP.separate || []).forEach(function (e) {
      (by[e[0]] = by[e[0]] || []).push(e[1]);
    });
    Object.keys(by).forEach(function (b) {
      if (
        !t[b] ||
        by[b].every(function (o) {
          return !t[o] || ratio(t[b], t[o]) >= T.sep;
        })
      )
        return;
      var c = lch(t[b]),
        d = dark(t.paper) ? 1 : -1;
      for (var i = 1; i <= 400; i++) {
        var x = hexL(c[0] + (d * i) / 1000, c[1], c[2]);
        if (
          by[b].every(function (o) {
            return !t[o] || ratio(x, t[o]) >= T.sep;
          })
        ) {
          t[b] = x;
          break;
        }
      }
    });
    return t;
  }
  var INK = expand(SP.inkOn, EXTRA).filter(function (b) {
    return P[b];
  });
  function minInk(x, t) {
    return Math.min.apply(
      null,
      INK.map(function (b) {
        return ratio(x, t[b]);
      })
    );
  }
  function inkPossible(t) {
    return Math.max(minInk('#000000', t), minInk('#ffffff', t)) >= T.text;
  }
  function shiftFree(s, free, ok) {
    if (!free.length) return null;
    var L = {};
    free.forEach(function (f) {
      L[f] = lch(s[f]);
    });
    for (var i = 1; i <= 200; i++)
      for (var k = 0; k < 2; k++) {
        var d = ((k ? -1 : 1) * i) / 200,
          n = Object.assign({}, s);
        free.forEach(function (f) {
          n[f] = hexL(L[f][0] + d, L[f][1], L[f][2]);
        });
        if (ok(n)) return n;
      }
    return null;
  }
  function derive(t) {
    var o = Object.assign({}, P, t, { ink: S.seeds.text });
    SP.copies.forEach(function (c) {
      o[c[0]] = o[c[1]];
    });
    SP.derive.forEach(function (d) {
      var n = d[0];
      if (!P[n]) return;
      var cons = [];
      d[1].forEach(function (c) {
        (c[0] === '@extra' ? EXTRA : [c[0]]).forEach(function (b) {
          if (o[b]) cons.push([o[b], T[c[1]]]);
        });
      });
      var ref = d[1][0][0],
        sg = dark(o[ref]) === dark(P[ref]) ? 1 : -1;
      var Ldes = lch(o[ref])[0] + sg * (lch(P[n])[0] - lch(P[ref])[0]);
      // the preset tone stays while it still meets its targets on the same side (light or dark) as before: the least change;
      // else the tone nearest to its old lightness distance from its main background
      var keep =
        sg === 1 &&
        n !== 'nav-fill' &&
        cons.every(function (c) {
          return ratio(P[n], c[0]) >= c[1];
        });
      // the wanted lightness stays inside .08-.92: next to white or black a token would lose its hue (a link turned white on a
      // lightened dark page); the search then takes the nearest lightness that meets the targets, hue and chroma kept
      o[n] = keep
        ? P[n]
        : n === 'nav-fill' && o.accent
          ? fit(o.accent, cons, lch(o.accent)[0]).hex
          : fit(P[n], cons, Math.max(0.08, Math.min(0.92, Ldes))).hex;
    });
    if (o['nav-ink'] && o['nav-fill'] && o.surface && ratio(o['nav-ink'], o['nav-fill']) < T.text)
      o['nav-fill'] = fit(o['nav-fill'], [
        [o['nav-ink'], T.text],
        [o.surface, T.line],
      ]).hex;
    tok = o;
  }
  // changed: 'page' | 'card' | 'box' | 'text' (the layer just set) | 'gap' (the slider) | null
  function solve(changed) {
    var fixed = {};
    Object.keys(S.locks).forEach(function (k) {
      if (S.locks[k]) fixed[k] = 1;
    });
    if (changed && changed !== 'gap') fixed[changed] = 1;
    var free = ['page', 'card', 'box'].filter(function (k) {
      return !fixed[k] && S.seeds[k];
    });
    var s = Object.assign({}, S.seeds);
    S.problem = null;
    if (changed === 'page' && !fixed.card) s.card = cardFromPage(s.page);
    if (changed === 'card' && !fixed.page) s.page = pageFromCard(s.card);
    if (changed === 'gap' && !fixed.card) s.card = cardFromPage(s.page);
    if ((changed === 'page' || changed === 'card' || changed === 'gap') && !fixed.box && seed0.box)
      s.box = follow(seed0.box, seed0.card, s.card, dark(s.card) !== dark(seed0.card));
    var t = backgrounds(s);
    if (!fixed.text) {
      if (!inkPossible(t)) {
        var n0 = shiftFree(s, free, function (n) {
          return inkPossible(backgrounds(n));
        });
        if (n0) {
          s = n0;
          t = backgrounds(s);
        }
      }
      var sg = dark(t[CM]) === dark(P[CM]) ? 1 : -1;
      s.text = fit(
        s.text,
        INK.map(function (b) {
          return [t[b], T.text];
        }),
        lch(t[CM])[0] + sg * (lch(P.ink)[0] - lch(P[CM])[0])
      ).hex;
    } else if (minInk(s.text, t) < T.text) {
      // aim at the theme's own text contrast (at most 12:1), so that coloured text keeps room for its hue; else the target
      var goal = Math.max(T.text, Math.min(12, ratio(P.ink, P[CM])));
      var n1 =
        shiftFree(s, free, function (n) {
          return minInk(s.text, backgrounds(n)) >= goal;
        }) ||
        shiftFree(s, free, function (n) {
          return minInk(s.text, backgrounds(n)) >= T.text;
        });
      if (n1) {
        s = n1;
        t = backgrounds(s);
      }
    }
    if (minInk(s.text, t) < T.text) {
      var c = changed && changed !== 'gap' ? changed : 'text',
        locked = Object.keys(S.locks).filter(function (k) {
          return S.locks[k] && k !== c;
        }),
        sug = null;
      if (c === 'text')
        sug = fit(
          S.seeds.text,
          INK.map(function (b) {
            return [t[b], T.text];
          }),
          lch(S.seeds.text)[0]
        ).hex;
      else {
        var n2 = shiftFree(s, [c], function (n) {
          return fixed.text ? minInk(s.text, backgrounds(n)) >= T.text : inkPossible(backgrounds(n));
        });
        sug = n2 ? n2[c] : null;
      }
      S.problem = { layer: c, locked: locked, r: minInk(s.text, t), sug: sug };
    }
    if (changed === 'card' || (changed === 'page' && fixed.card)) {
      var d2 = lch(s.card)[0] - lch(s.page)[0];
      S.gap = Math.abs(d2);
      if (Math.abs(d2) > 1e-4) dir = d2 < 0 ? -1 : 1;
    }
    S.seeds = s;
    derive(t);
  }
  return {
    preset: P,
    seed0: seed0,
    gap0: gap0,
    profile: profile,
    spec: SP,
    pairs: PR,
    cardMain: CM,
    extra: EXTRA,
    set: function (layer, hex) {
      hex = String(hex).toLowerCase();
      if (!/^#[0-9a-f]{6}$/.test(hex)) return;
      S.seeds[layer] = hex;
      if (layer === 'box') S.boxTouched = true;
      solve(layer);
    },
    lock: function (layer, on) {
      S.locks[layer] = !!on;
    },
    setGap: function (pct) {
      S.gap = Math.max(0, Math.min(0.3, pct / 100));
      solve('gap');
    },
    setSemantic: function (v) {
      S.semantic = v === 'follow' ? 'follow' : 'keep';
      if (S.boxTouched) solve('box');
    },
    applySuggestion: function () {
      var p = S.problem;
      if (p && p.sug) {
        S.seeds[p.layer] = p.sug;
        solve(p.layer);
      }
    },
    normalize: function () {
      solve(null);
    }, // derive every token from the current colours (presets: lift pairs to their targets)
    reset: reset,
    load: load,
    tokens: function () {
      return Object.assign({}, tok);
    }, // without extraInk, which is not a token
    changed: function () {
      var o = {};
      Object.keys(tok).forEach(function (k) {
        if (P[k] && EXTRA.indexOf(k) < 0 && tok[k] !== P[k]) o[k] = tok[k];
      });
      return o;
    },
    state: function () {
      return {
        seeds: Object.assign({}, S.seeds),
        locks: Object.assign({}, S.locks),
        gap: S.gap,
        semantic: S.semantic,
        boxTouched: S.boxTouched,
        problem: S.problem,
      };
    },
    measure: function () {
      return measure(XINK ? Object.assign({ 'extra-ink': XINK }, tok) : tok, PR, CM);
    },
  };
}
