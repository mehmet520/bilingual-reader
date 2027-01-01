/* Theme editor module (tema-modulu skill). Dependency-free, no network; inlined into single-file pages.
   Four layers - page, card, box, text - each with a colour and a lock. The colour the reader just changed and every locked colour stay
   fixed; the unlocked ones are derived so that the theme stays harmonious and every pair keeps its contrast target (WCAG 2): text 7.2:1,
   lines and borders 3:1, focus ring 4.5:1. Derivation: OKLCH, hue and chroma of each token kept, only its lightness searched for the
   value nearest to its original relation that meets its targets (the idea of Adobe Leonardo: contrast ratio -> tone). When no text
   colour can reach the target the editor says so, stores nothing and offers the nearest valid tone.
   Presets never change here: edits live in the browser (localStorage); "Save Permanently" hands a Terminal command to
   scripts/apply_theme.py, which writes the values into themes.css. README.md: embedding and API. */
(function (root) {
  'use strict';
  // The roles and pairs below are read by scripts/apply_theme.py too (between the markers, strict JSON): one source for both.
  // Profiles: "study" (page, card, boxes: study page) and "reader" (page, panel --side with group box --code: reading page). "@extra"
  // stands for the tool's constraint-only colours (opts.extra, e.g. the reading page's sentence colours); they are measured, never changed.
  // opts.extraInk: the colour of text on them when the tool does not set it in the theme's text colour (the reading page's Night and Quiet)
  // JSON: scripts/apply_theme.py reads it too
  // prettier-ignore
  /*SPEC-BEGIN*/
  var SPEC = {
    "target": {"text": 7.2, "line": 3, "focus": 4.5, "lang": 7, "sep": 1.08},
    "profiles": {
    "study": {
      "cardMain": "surface",
      "card": ["surface", "step-bg", "sol-bg", "figure-bg", "tint", "short-bg", "ib-bg"],
      "box": ["task-bg", "figure-chrome", "why-bg", "check-bg", "warn-bg", "exam-bg", "exam-head", "exam-quote", "change-bg", "bad-bg", "cM"],
      "semantic": ["check-bg", "warn-bg", "bad-bg", "exam-bg", "exam-head", "exam-quote"],
      "surf": ["paper", "surface", "tint", "step-bg", "short-bg", "sol-bg"],
      "inkOn": ["paper", "surface", "step-bg", "sol-bg", "figure-bg", "tint", "short-bg", "ib-bg", "task-bg", "figure-chrome", "why-bg", "check-bg",
                "warn-bg", "exam-bg", "exam-head", "exam-quote", "change-bg", "bad-bg"],
      "derive": [
        ["muted", [["paper", "text"], ["surface", "text"], ["tint", "text"], ["step-bg", "text"], ["short-bg", "text"], ["sol-bg", "text"], ["exam-bg", "text"], ["ib-bg", "text"]]],
        ["accent", [["paper", "text"], ["surface", "text"], ["tint", "text"], ["step-bg", "text"], ["short-bg", "text"], ["sol-bg", "text"], ["figure-chrome", "text"]]],
        ["task-ink", [["task-bg", "text"]]],
        ["figure-ink", [["figure-chrome", "text"], ["figure-bg", "text"]]],
        ["why-ink", [["why-bg", "text"]]],
        ["ok", [["check-bg", "text"], ["surface", "text"]]],
        ["warn", [["warn-bg", "text"], ["surface", "text"]]],
        ["bad", [["bad-bg", "text"], ["surface", "text"]]],
        ["change-ink", [["change-bg", "text"]]],
        ["exam-accent", [["exam-bg", "text"], ["exam-head", "text"], ["exam-quote", "text"], ["surface", "text"]]],
        ["exam-muted", [["exam-bg", "text"], ["exam-quote", "text"]]],
        ["ibname", [["ib-bg", "text"]]],
        ["cE", [["surface", "text"], ["paper", "text"], ["step-bg", "text"], ["tint", "text"], ["sol-bg", "text"], ["figure-bg", "text"], ["figure-chrome", "line"]]],
        ["cD", [["surface", "text"], ["paper", "text"], ["step-bg", "text"], ["tint", "text"], ["sol-bg", "text"], ["figure-bg", "text"]]],
        ["cF", [["surface", "text"], ["paper", "text"], ["step-bg", "text"], ["tint", "text"], ["sol-bg", "text"], ["figure-bg", "text"], ["figure-chrome", "line"]]],
        ["cB", [["surface", "text"], ["paper", "text"], ["step-bg", "text"], ["tint", "text"], ["sol-bg", "text"], ["figure-bg", "text"], ["figure-chrome", "line"]]],
        ["cMl", [["surface", "text"], ["paper", "text"], ["step-bg", "text"], ["tint", "text"], ["sol-bg", "text"], ["figure-bg", "text"], ["figure-chrome", "line"]]],
        ["cN", [["surface", "text"], ["paper", "text"], ["step-bg", "text"], ["tint", "text"], ["sol-bg", "text"], ["figure-bg", "text"]]],
        ["cG", [["surface", "text"], ["paper", "text"], ["step-bg", "text"], ["tint", "text"], ["sol-bg", "text"], ["figure-bg", "text"], ["figure-chrome", "line"]]],
        ["rule", [["surface", "line"], ["paper", "line"]]],
        ["task-rule", [["task-bg", "line"]]],
        ["figure-rule", [["figure-chrome", "line"], ["figure-bg", "line"]]],
        ["focus", [["paper", "focus"], ["surface", "focus"], ["task-bg", "focus"], ["figure-chrome", "focus"], ["why-bg", "focus"], ["check-bg", "focus"],
                   ["warn-bg", "focus"], ["exam-bg", "focus"], ["exam-head", "focus"], ["exam-quote", "focus"], ["change-bg", "focus"], ["bad-bg", "focus"]]],
        ["nav-fill", [["surface", "line"], ["paper", "line"]]],
        ["nav-ink", [["nav-fill", "text"]]]
      ],
      "copies": [["sol-rule", "ink"]],
      "extra": [["sol-rule", "sol-bg", "line"]],
      "separate": [["warn-bg", "paper"], ["warn-bg", "surface"], ["check-bg", "paper"], ["check-bg", "surface"], ["why-bg", "paper"], ["why-bg", "surface"],
                   ["exam-bg", "paper"], ["exam-bg", "surface"], ["short-bg", "paper"], ["short-bg", "surface"]]
    },
    "reader": {
      "cardMain": "side",
      "card": ["side", "code"],
      "box": [],
      "semantic": [],
      "surf": ["paper", "side"],
      "inkOn": ["paper", "side", "code", "@extra"],
      "derive": [
        ["muted", [["paper", "text"], ["side", "text"], ["code", "text"]]],
        ["accent", [["paper", "text"], ["side", "text"]]],
        ["link", [["paper", "text"], ["side", "text"], ["code", "text"]]],
        ["ibname", [["paper", "text"], ["side", "text"]]],
        ["err", [["paper", "text"], ["side", "text"]]],
        ["g-en", [["paper", "text"], ["side", "text"], ["@extra", "lang"]]],
        ["g-de", [["paper", "text"], ["side", "text"], ["@extra", "lang"]]],
        ["g-tr", [["paper", "text"], ["side", "text"], ["@extra", "lang"]]],
        ["g-es", [["paper", "text"], ["side", "text"], ["@extra", "lang"]]],
        ["g-nl", [["paper", "text"], ["side", "text"], ["@extra", "lang"]]],
        ["g-ar", [["paper", "text"], ["side", "text"], ["@extra", "lang"]]],
        ["line", [["paper", "line"]]],
        ["outline", [["code", "focus"], ["side", "focus"], ["paper", "focus"]]]
      ],
      "copies": [],
      "extra": []
    }
    }
  };
  /*SPEC-END*/
  // lang: the reading page's language colours on its sentence colours, 7:1 as that tool measures them (language_colors.py);
  // shown with the text pairs. sep: a meaning box (warning, correct, why, exam, short) stands apart from the page and the card,
  // 1.08:1 (profile "separate"); shown with the line pairs
  // sep has its own row: a box's tone against the page (1.08:1) is no border (shown under "Lines, borders" it read "at least 1.0:1"; Claude L12)
  var T = SPEC.target,
    GROUP = { text: 'text', lang: 'text', line: 'line', focus: 'focus', sep: 'sep' };
  // default themes of the shared set: light Ivory, dark Night
  var DEFAULTS = { light: 'ivory', dark: 'night' };

  // ---------- colour maths: WCAG 2 contrast and OKLab / OKLCH (Bjoern Ottosson) ----------
  function rgb(h) {
    return [1, 3, 5].map(function (i) {
      return parseInt(h.slice(i, i + 2), 16);
    });
  }
  function hexOf(c) {
    return (
      '#' +
      c
        .map(function (v) {
          v = Math.max(0, Math.min(255, Math.round(v)));
          return (v < 16 ? '0' : '') + v.toString(16);
        })
        .join('')
    );
  }
  function lum(h) {
    var c = rgb(h).map(function (v) {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function ratio(a, b) {
    var x = lum(a),
      y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  function toLin(v) {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }
  function fromLin(v) {
    return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  }
  function lab(h) {
    var c = rgb(h).map(toLin),
      r = c[0],
      g = c[1],
      b = c[2];
    var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
      m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
      s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  }
  function labLin(L, a, b) {
    var l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3),
      m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3),
      s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
  }
  function lch(h) {
    var o = lab(h);
    return [o[0], Math.hypot(o[1], o[2]), Math.atan2(o[2], o[1])];
  }
  function inG(c) {
    return c.every(function (v) {
      return v >= -1e-5 && v <= 1 + 1e-5;
    });
  }
  // OKLCH -> hex; outside sRGB the chroma is lowered (hue and lightness kept)
  function hexL(L, C, H) {
    L = Math.max(0, Math.min(1, L));
    var c = labLin(L, C * Math.cos(H), C * Math.sin(H));
    if (!inG(c)) {
      var lo = 0,
        hi = C;
      for (var i = 0; i < 18; i++) {
        var mid = (lo + hi) / 2;
        if (inG(labLin(L, mid * Math.cos(H), mid * Math.sin(H)))) lo = mid;
        else hi = mid;
      }
      c = labLin(L, lo * Math.cos(H), lo * Math.sin(H));
    }
    return hexOf(
      c.map(function (v) {
        return fromLin(Math.max(0, Math.min(1, v)));
      })
    );
  }
  function hexLab(L, a, b) {
    return hexL(L, Math.hypot(a, b), Math.atan2(b, a));
  }
  function dark(h) {
    return ratio(h, '#000000') < ratio(h, '#ffffff');
  }
  // the tone of `base` (hue and chroma kept) whose lightness is nearest to Ldes and that meets every [background, target]; score: another
  // measure than cons, 1 or more when a tone will do (palettes.js: a colour with opacity, measured as it lies over the page)
  function fit(base, cons, Ldes, score) {
    var o = lch(base),
      L0 = o[0],
      C = o[1],
      H = o[2];
    if (Ldes == null) Ldes = L0;
    var sc =
      score ||
      function (x) {
        return Math.min.apply(
          null,
          cons.map(function (c) {
            return ratio(x, c[0]) / c[1];
          })
        );
      };
    var first = Math.abs(Ldes - L0) < 1e-4 ? base : hexL(Ldes, C, H);
    if (sc(first) >= 1) return { hex: first, ok: true };
    var best = null,
      bd = 9,
      any = first,
      as = sc(first);
    for (var i = 0; i <= 400; i++) {
      var L = i / 400,
        x = hexL(L, C, H),
        s = sc(x);
      if (s > as) {
        as = s;
        any = x;
      }
      if (s >= 1 && Math.abs(L - Ldes) < bd) {
        bd = Math.abs(L - Ldes);
        best = x;
      }
    }
    return best ? { hex: best, ok: true } : { hex: any, ok: false };
  }
  // move t0 the way anchor a0 moved to aN (OKLab translation); mirror: lightness offset reversed (light <-> dark)
  function follow(t0, a0, aN, mirror) {
    if (a0 === aN && !mirror) return t0;
    var t = lab(t0),
      A = lab(a0),
      N = lab(aN);
    return hexLab(mirror ? N[0] - (t[0] - A[0]) : t[0] + (N[0] - A[0]), t[1] + (N[1] - A[1]), t[2] + (N[2] - A[2]));
  }

  // ---------- pairs (the same list apply_theme.py builds; "@extra" expands to the tool's extra colours) ----------
  function expand(list, extra) {
    var o = [];
    list.forEach(function (b) {
      if (b === '@extra') o.push.apply(o, extra || []);
      else o.push(b);
    });
    return o;
  }
  function pairsOf(SP, extra, extraInk) {
    var p = [],
      seen = {},
      add = function (a, b, k) {
        var key = a + '|' + b;
        if (!seen[key]) {
          seen[key] = 1;
          p.push([a, b, k]);
        }
      };
    ['ink', 'muted', 'accent'].forEach(function (t) {
      SP.surf.forEach(function (s) {
        add(t, s, 'text');
      });
    });
    expand(SP.inkOn, extra).forEach(function (b) {
      add(extraInk && (extra || []).indexOf(b) >= 0 ? 'extra-ink' : 'ink', b, 'text');
    });
    SP.derive.forEach(function (d) {
      d[1].forEach(function (c) {
        (c[0] === '@extra' ? extra || [] : [c[0]]).forEach(function (b) {
          add(d[0], b, c[1]);
        });
      });
    });
    SP.extra.forEach(function (e) {
      add(e[0], e[1], e[2]);
    });
    (SP.separate || []).forEach(function (e) {
      add(e[0], e[1], 'sep');
    });
    return p;
  }
  var PAIRS = pairsOf(SPEC.profiles.study);
  function measure(t, pairs, cardMain) {
    pairs = pairs || PAIRS;
    cardMain = cardMain || 'surface';
    // per group the pair nearest to (or furthest below) its target: [ratio, pair, target]
    var g = { text: [99, '', T.text], line: [99, '', T.line], focus: [99, '', T.focus], sep: [99, '', T.sep] },
      fails = [];
    pairs.forEach(function (p) {
      if (!t[p[0]] || !t[p[1]]) return;
      var r = ratio(t[p[0]], t[p[1]]),
        k = GROUP[p[2]],
        need = T[p[2]];
      if (r / need < g[k][0] / g[k][2]) g[k] = [r, p[0] + ' / ' + p[1], need];
      if (r < need - 1e-9) fails.push({ fg: p[0], bg: p[1], r: r, need: need });
    });
    return {
      text: g.text,
      line: g.line,
      focus: g.focus,
      sep: g.sep,
      fails: fails,
      cardPage: t[cardMain] && t.paper ? ratio(t[cardMain], t.paper) : 1,
    };
  }
  // lowest contrast of one token in its pairs (as foreground or background)
  function tokenContrast(t, n, pairs) {
    var lo = null;
    (pairs || PAIRS).forEach(function (p) {
      if (p[0] !== n && p[1] !== n) return;
      if (!t[p[0]] || !t[p[1]]) return;
      var r = ratio(t[p[0]], t[p[1]]),
        q = r / T[p[2]];
      if (!lo || q < lo.q) lo = { q: q, r: r, need: T[p[2]], other: p[0] === n ? p[1] : p[0] };
    });
    return lo;
  }

  // ---------- engine: one theme ----------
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
      dir = dL < -1e-4 ? -1 : 1,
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
    }
    reset();
    if (saved && saved.seeds) {
      S = Object.assign(S, JSON.parse(JSON.stringify(saved)), { problem: null });
      tok = Object.assign({}, P, saved.t || {});
    }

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

  // ---------- swatch: page field, card inset, "Aa" in the text colour, box stripe ----------
  // map: which tokens draw the card and the box stripe (study: surface, task-bg; reading page: {card: 'side', box: 'code'})
  function swatch(t, map) {
    var c = t[(map && map.card) || 'surface'] || t.surface,
      b = t[(map && map.box) || 'task-bg'] || t.tint || c;
    return (
      '<span class="te-sw" style="background:' +
      t.paper +
      '"><span class="te-sw-c" style="background:' +
      c +
      ';color:' +
      t.ink +
      '">Aa<span class="te-sw-b" style="background:' +
      b +
      '"></span></span></span>'
    );
  }
  // themes.css -> {id: {token: value}} (blocks [data-theme-name="id"]{...}; a tool that rewrote the selectors to its own attribute,
  // e.g. :root[data-theme="id"], is read the same way)
  function parseThemes(css) {
    var o = {},
      re = /\[data-theme(?:-name)?="([\w-]+)"\]\s*\{([^}]*)\}/g,
      m;
    while ((m = re.exec(css))) {
      var t = {},
        r2 = /--([\w-]+)\s*:\s*([^;]+);?/g,
        d;
      while ((d = r2.exec(m[2]))) t[d[1]] = d[2].trim();
      o[m[1]] = t;
    }
    return o;
  }

  // ---------- interface ----------
  // the interface strings: the shared text table [[en, tr, de]] (the English text is the key; Codex 38) and the editor's names for them
  var TEXT = [
    ['Edit Theme', 'Temayı Düzenle', 'Thema bearbeiten'],
    ['Page background', 'Sayfa zemini', 'Seitenhintergrund'],
    ['Card background', 'Kart zemini', 'Kartenhintergrund'],
    ['Box background', 'Kutu zemini', 'Kastenhintergrund'],
    ['Text', 'Yazı', 'Schrift'],
    ['the page itself', 'sayfanın kendisi', 'die Seite selbst'],
    ['card of the text, solution', 'okunan metnin kartı, çözüm', 'Karte des Textes, Lösung'],
    ['task, exam, why … boxes', 'görev, sınav, neden … kutuları', 'Aufgabe, Klausur, Warum … Kästen'],
    [
      'text; the other text colours follow',
      'metin; öteki yazı renkleri ondan',
      'Text; die anderen Schriftfarben folgen',
    ],
    ['Lock', 'Kilitle', 'Sperren'],
    ['Unlock', 'Kilidi aç', 'Entsperren'],
    [
      'Keeps this colour while the other colours are adjusted to it',
      'Diğer renkler ona göre ayarlanırken bu rengi sabit tutar',
      'Behält diese Farbe, während die anderen an sie angepasst werden',
    ],
    [
      'Lets this colour change again with the others',
      'Bu rengin yeniden ötekilerle birlikte değişmesine izin verir',
      'Lässt diese Farbe wieder mit den anderen wechseln',
    ],
    ['hex value', 'onaltılık değer', 'Hexwert'],
    ['Special-meaning colours', 'Özel anlam taşıyan renkler', 'Farben mit besonderer Bedeutung'],
    [
      'Decides whether the correct (green), warning (orange), error and exam boxes keep their own hue or take the chosen box colour',
      'Doğru (yeşil), dikkat (turuncu), hata ve sınav kutularının kendi renk tonunu koruyacağını ya da seçilen kutu rengine uyacağını belirler',
      'Legt fest, ob Richtig- (grün), Achtung- (orange), Fehler- und Klausurkästen ihren eigenen Farbton behalten oder die gewählte Kastenfarbe annehmen',
    ],
    ['Keep', 'Koru', 'Beibehalten'],
    ['Match Chosen Colour', 'Seçilen renge uydur', 'An gewählte Farbe anpassen'],
    [
      'Tone difference between card and page',
      'Kart ile sayfa arasındaki ton farkı',
      'Tonunterschied zwischen Karte und Seite',
    ],
    [
      'Sets how much lighter the card is than the page (lightness percent). On a near-white page the card is at most white.',
      'Kartın sayfadan ne kadar açık olacağını belirler (açıklık yüzdesi). Sayfa beyaza yakınsa kart en çok beyaz olur.',
      'Legt fest, wie viel heller die Karte als die Seite ist (Helligkeit in Prozent). Auf einer fast weißen Seite ist die Karte höchstens weiß.',
    ],
    [
      'Card locked: the difference comes from the card colour.',
      'Kart kilitli: ton farkı kartın renginden gelir.',
      'Karte gesperrt: der Unterschied ergibt sich aus der Kartenfarbe.',
    ],
    ['Contrast', 'Kontrast', 'Kontrast'],
    ['Lines, borders', 'Çizgi, çerçeve', 'Linien, Rahmen'],
    ['Boxes against the page', 'Kutuların sayfadan ayrımı', 'Kästen gegen die Seite'],
    ['weakest:', 'en zayıf:', 'schwächste:'],
    ['Focus ring', 'Odak halkası', 'Fokusring'],
    ['Card / page', 'Kart / sayfa farkı', 'Karte / Seite'],
    ['Panel / page', 'Panel / sayfa farkı', 'Panel / Seite'],
    ['at least', 'en az', 'mindestens'],
    ['info', 'bilgi', 'Info'],
    ['This colour cannot reach {t}:1.', 'Bu renkle {t}:1 olmuyor.', 'Mit dieser Farbe sind {t}:1 nicht erreichbar.'],
    ['This text colour', 'Bu yazı rengi', 'Diese Schriftfarbe'],
    ['{l} in this colour', '{l} bu renkte', '{l} in dieser Farbe'],
    ['with locked {l}', 'kilitli {l} ile', 'mit gesperrten Farben ({l})'],
    ['with the other colours', 'öteki renklerle', 'mit den anderen Farben'],
    [
      'cannot keep at least {t}:1 text contrast; lowest now {r}:1. This colour is not saved.',
      'birlikte en az {t}:1 yazı kontrastını tutamıyor; şu an en düşük {r}:1. Bu renk kaydedilmez.',
      'hält nicht mindestens {t}:1 Schriftkontrast; niedrigster Wert jetzt {r}:1. Diese Farbe wird nicht gespeichert.',
    ],
    ['Nearest valid tone', 'En yakın geçerli ton', 'Nächster gültiger Ton'],
    ['Apply', 'Uygula', 'Übernehmen'],
    ['Unlock one colour.', 'Bir kilidi açın.', 'Eine Sperre aufheben.'],
    [
      "The tool's fixed colours (for example the sentence colours) are not readable with this background; choose another background.",
      'Aracın sabit renkleri (örneğin cümle renkleri) bu zeminle birlikte okunmuyor; başka bir zemin seçin.',
      'Die festen Farben des Werkzeugs (zum Beispiel die Satzfarben) sind mit diesem Hintergrund nicht lesbar; einen anderen Hintergrund wählen.',
    ],
    ['Restore This Theme', 'Bu Temayı Varsayılana Döndür', 'Dieses Thema zurücksetzen'],
    [
      "Removes only this theme's edit and brings back its preset colours; the other themes keep their edits",
      'Yalnız bu temanın düzenlemesini siler, hazır renkleri geri gelir; öteki temaların düzenlemeleri kalır',
      'Löscht nur die Bearbeitung dieses Themas, seine vorgegebenen Farben kehren zurück; die anderen Themen behalten ihre Bearbeitung',
    ],
    ['Save Permanently', 'Kalıcı Olarak Kaydet', 'Dauerhaft speichern'],
    [
      'Copies the Terminal command that changes the preset to these colours',
      'Hazır temayı bu renklerle değiştiren Terminal komutunu kopyalar',
      'Kopiert den Terminal-Befehl, der das Thema mit diesen Farben ändert',
    ],
    [
      'The edit is kept in this browser; the preset does not change.',
      'Düzenleme bu tarayıcıda kayıtlı; hazır tema değişmez.',
      'Die Bearbeitung ist in diesem Browser gespeichert; das Thema selbst ändert sich nicht.',
    ],
    [
      'The edit could not be kept in this browser (its storage is full or blocked): it goes when this page is closed. Save Permanently keeps it.',
      'Düzenleme bu tarayıcıda tutulamadı (deposu dolu ya da engelli): bu sayfa kapanınca gider. Kalıcı Olarak Kaydet onu korur.',
      'Die Bearbeitung konnte in diesem Browser nicht gespeichert werden (sein Speicher ist voll oder gesperrt): Beim Schließen dieser Seite geht sie verloren. „Dauerhaft speichern“ behält sie.',
    ],
    [
      'Run this in Terminal to save the settings.',
      "Ayarların kaydedilmesi için Terminal'de çalıştırın.",
      'Zum Speichern der Einstellungen im Terminal ausführen.',
    ],
    ['Command copied to the clipboard.', 'Komut panoya kopyalandı.', 'Befehl in die Zwischenablage kopiert.'],
    [
      'Could not copy: select the command and copy it.',
      'Kopyalanamadı: komutu seçip kopyalayın.',
      'Kopieren nicht möglich: Befehl markieren und kopieren.',
    ],
    ['Copy', 'Kopyala', 'Kopieren'],
    ['Layer', 'Katman', 'Ebene'],
    ['Token', 'Belirteç', 'Token'],
    ['Now', 'Şimdi', 'Jetzt'],
    ['New', 'Yeni', 'Neu'],
    ['Tone (lightness %)', 'Ton (açıklık %)', 'Ton (Helligkeit %)'],
    ['File to change', 'Değişecek dosya', 'Zu ändernde Datei'],
    ['Section', 'Bölüm', 'Abschnitt'],
    [
      'After editing the file by hand, check it',
      'Dosyayı elle düzenlerseniz denetleyin',
      'Nach Bearbeitung von Hand prüfen',
    ],
    ['No value differs from the preset.', 'Hazır temadan farklı değer yok.', 'Kein Wert weicht vom Thema ab.'],
    [
      'The command measures the contrast again and changes nothing if it fails. The old values are backed up. Pages take the new colours when they are rebuilt.',
      'Komut kontrastı yeniden ölçer; tutmazsa hiçbir şeyi değiştirmez. Eski değerler yedeklenir. Sayfalar yeniden üretilince yeni renkleri alır.',
      'Der Befehl misst den Kontrast erneut und ändert nichts, wenn er nicht reicht. Die alten Werte werden gesichert. Seiten übernehmen die Farben beim Neuerstellen.',
    ],
    ['Panel background', 'Panel zemini', 'Panelhintergrund'],
    [
      'side panel, button fill; group box follows',
      'yan panel, düğme dolgusu; grup kutusu ondan',
      'Seitenleiste, Schaltflächenfüllung; Gruppenkasten folgt',
    ],
    [
      'Tone difference between panel and page',
      'Panel ile sayfa arasındaki ton farkı',
      'Tonunterschied zwischen Panel und Seite',
    ],
    [
      'Sets how far the panel stands apart from the page (lightness percent); the direction comes from the theme.',
      'Panelin sayfadan ne kadar ayrılacağını belirler (açıklık yüzdesi); yönü temanın kendisinden gelir.',
      'Legt fest, wie weit sich das Panel von der Seite abhebt (Helligkeit in Prozent); die Richtung kommt vom Thema.',
    ],
    [
      'Panel locked: the difference comes from the panel colour.',
      'Panel kilitli: ton farkı panelin renginden gelir.',
      'Panel gesperrt: der Unterschied ergibt sich aus der Panelfarbe.',
    ],
    [
      'This theme changes in every tool: in Bilingual Reader and in the study pages.',
      "Bu tema bütün araçlarda değişir: Bilingual Reader'da ve çalışma sayfalarında.",
      'Dieses Thema ändert sich in allen Werkzeugen: in Bilingual Reader und in den Lernseiten.',
    ],
    ['Close', 'Kapat', 'Schließen'],
    ['Page', 'Sayfa', 'Seite'],
    ['Card', 'Kart', 'Karte'],
    ['Box', 'Kutu', 'Kasten'],
    ['derived', 'türetilen', 'abgeleitet'],
  ];
  var KEYS = {
    title: 'Edit Theme',
    page: 'Page background',
    card: 'Card background',
    box: 'Box background',
    text: 'Text',
    pageSub: 'the page itself',
    cardSub: 'card of the text, solution',
    boxSub: 'task, exam, why … boxes',
    textSub: 'text; the other text colours follow',
    lock: 'Lock',
    unlock: 'Unlock',
    lockTip: 'Keeps this colour while the other colours are adjusted to it',
    unlockTip: 'Lets this colour change again with the others',
    hex: 'hex value',
    sem: 'Special-meaning colours',
    semTip:
      'Decides whether the correct (green), warning (orange), error and exam boxes keep their own hue or take the chosen box colour',
    keep: 'Keep',
    follow: 'Match Chosen Colour',
    gap: 'Tone difference between card and page',
    gapTip:
      'Sets how much lighter the card is than the page (lightness percent). On a near-white page the card is at most white.',
    gapLocked: 'Card locked: the difference comes from the card colour.',
    cTitle: 'Contrast',
    cText: 'Text',
    cLine: 'Lines, borders',
    cFocus: 'Focus ring',
    cCard: 'Card / page',
    cSep: 'Boxes against the page',
    weakest: 'weakest:',
    cPanel: 'Panel / page',
    atLeast: 'at least',
    info: 'info',
    bad: 'This colour cannot reach {t}:1.',
    badText: 'This text colour',
    badLayer: '{l} in this colour',
    withLocked: 'with locked {l}',
    withOthers: 'with the other colours',
    badRest: 'cannot keep at least {t}:1 text contrast; lowest now {r}:1. This colour is not saved.',
    nearest: 'Nearest valid tone',
    apply: 'Apply',
    unlockOne: 'Unlock one colour.',
    fixedClash:
      "The tool's fixed colours (for example the sentence colours) are not readable with this background; choose another background.",
    reset: 'Restore This Theme',
    resetTip: "Removes only this theme's edit and brings back its preset colours; the other themes keep their edits",
    save: 'Save Permanently',
    saveTip: 'Copies the Terminal command that changes the preset to these colours',
    stored: 'The edit is kept in this browser; the preset does not change.',
    notKept:
      'The edit could not be kept in this browser (its storage is full or blocked): it goes when this page is closed. Save Permanently keeps it.',
    saveTitle: 'Run this in Terminal to save the settings.',
    copied: 'Command copied to the clipboard.',
    copyFail: 'Could not copy: select the command and copy it.',
    copy: 'Copy',
    thLayer: 'Layer',
    thToken: 'Token',
    thNow: 'Now',
    thNew: 'New',
    thCr: 'Contrast',
    thTone: 'Tone (lightness %)',
    file: 'File to change',
    section: 'Section',
    check: 'After editing the file by hand, check it',
    nothing: 'No value differs from the preset.',
    after:
      'The command measures the contrast again and changes nothing if it fails. The old values are backed up. Pages take the new colours when they are rebuilt.',
    panel: 'Panel background',
    panelSub: 'side panel, button fill; group box follows',
    gapPanel: 'Tone difference between panel and page',
    gapPanelTip:
      'Sets how far the panel stands apart from the page (lightness percent); the direction comes from the theme.',
    gapLockedPanel: 'Panel locked: the difference comes from the panel colour.',
    everyTool: 'This theme changes in every tool: in Bilingual Reader and in the study pages.',
    close: 'Close',
    'layers.page': 'Page',
    'layers.card': 'Card',
    'layers.box': 'Box',
    'layers.text': 'Text',
    'layers.other': 'derived',
  };
  // a string in a language: the page core's T when the page has it (sayfa-cekirdegi), else the same lookup here: Bilingual Reader and the
  // study page still inline this file without the core (until they adopt the shared modules), and the tests run it in Node
  function tx(s, l) {
    if (root.PageCore) return root.PageCore.T(TEXT, s, null, l);
    var i = { tr: 1, de: 2 }[l] || 0;
    for (var k = 0; k < TEXT.length; k++) if (TEXT[k][0] === s) return TEXT[k][i] || s;
    return s;
  }
  function strings(l) {
    var L = { layers: {} };
    Object.keys(KEYS).forEach(function (k) {
      var v = tx(KEYS[k], l);
      if (k.indexOf('layers.') === 0) L.layers[k.slice(7)] = v;
      else L[k] = v;
    });
    return L;
  }
  var LAYERS = ['page', 'card', 'box', 'text'];
  var LOCK =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  var UNLOCK =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>';
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }
  function b64(s) {
    return btoa(unescape(encodeURIComponent(s)));
  }
  function readStore(key) {
    try {
      var o = JSON.parse(localStorage.getItem(key) || 'null');
      return o && typeof o === 'object' ? o : {};
    } catch (e) {
      return {};
    }
  }
  function writeStore(key, o) {
    try {
      if (Object.keys(o).length) localStorage.setItem(key, JSON.stringify(o));
      else localStorage.removeItem(key);
      if (root.PageCore) root.PageCore.stored();
      return true;
    } catch (e) {
      return false;
    }
  }
  // the reader's edit of theme `id`: {token: colour} or null. Only colours: the storage is shared by every page of the site (every local file), and the
  // values go into style attributes
  function stored(key, id) {
    var e = readStore(key || 'theme-editor.edits')[id],
      t = e && typeof e.t === 'object' && e.t,
      o = {};
    if (t)
      Object.keys(t).forEach(function (k) {
        if (/^[\w-]+$/.test(k) && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(t[k])) o[k] = t[k];
      });
    return Object.keys(o).length ? o : null;
  }
  // before the first paint (an inline script in <head>, after this one): the stored edit of theme `id` as inline variables on el
  function applyStored(el, key, id) {
    var t = stored(key, id);
    if (t)
      Object.keys(t).forEach(function (k) {
        if (/^#[0-9a-f]{6}$/i.test(t[k])) el.style.setProperty('--' + k, t[k]);
      });
    return t;
  }

  // cfg: {el, preset, themeId, lang, storageKey, onChange(tokens|null), themesFile, script, toolsNote (which tools the saved file changes;
  // without it the sentence names the shared file's tools only when the file is the shared one)}
  function mount(cfg) {
    var el = cfg.el,
      L = strings(cfg.lang || 'en'),
      key = cfg.storageKey || 'theme-editor.edits',
      id = cfg.themeId || DEFAULTS[cfg.dark ? 'dark' : 'light'];
    var file = cfg.themesFile || '~/.agent-skills/tema-modulu/assets/themes.css';
    var script = cfg.script || '~/.agent-skills/tema-modulu/scripts/apply_theme.py';
    var E = create(cfg.preset, readStore(key)[id], { profile: cfg.profile, extra: cfg.extra, extraInk: cfg.extraInk }),
      uid = 'te' + Math.random().toString(36).slice(2, 7);
    var RD = E.profile === 'reader',
      LY = LAYERS.filter(function (k) {
        return k !== 'box' || E.spec.box.length;
      });
    var L0 = L;
    L = Object.assign({}, L0, { layers: Object.assign({}, L0.layers) });
    if (RD) {
      L.cCard = L0.cPanel;
      L.card = L0.panel;
      L.cardSub = L0.panelSub;
      L.gap = L0.gapPanel;
      L.gapTip = L0.gapPanelTip;
      L.gapLocked = L0.gapLockedPanel;
      L.layers.card = L0.panel;
    }
    // tokens of the theme file: only these go into the Save Permanently command (a tool's own colours stay in the browser edit)
    var FILE = cfg.fileTokens || Object.keys(cfg.preset);
    var nf = function (r, d) {
      return (Math.floor(r * Math.pow(10, d || 1)) / Math.pow(10, d || 1)).toLocaleString(cfg.lang || 'en', {
        minimumFractionDigits: d || 1,
        maximumFractionDigits: d || 1,
      });
    };
    var names = function (k) {
      if (RD && k === 'card') k = 'panel';
      return ['tr', 'en', 'de']
        .map(function (l) {
          return tx(KEYS[k], l);
        })
        .join(' · ');
    };
    el.classList.add('te');
    el.innerHTML =
      '<div class="te-rows">' +
      LY.map(function (k) {
        return (
          '<div class="te-row"><label for="' +
          uid +
          '-c-' +
          k +
          '" title="' +
          esc(names(k)) +
          '">' +
          L[k] +
          '<span class="te-sub">' +
          L[k + 'Sub'] +
          '</span></label>' +
          '<input type="color" id="' +
          uid +
          '-c-' +
          k +
          '" data-k="' +
          k +
          '"><input class="te-hex" id="' +
          uid +
          '-h-' +
          k +
          '" data-k="' +
          k +
          '" aria-label="' +
          esc(L[k] + ' (' + L.hex + ')') +
          '" spellcheck="false" maxlength="7">' +
          '<button type="button" class="te-lock" data-k="' +
          k +
          '" aria-pressed="false" aria-label="' +
          esc(L[k] + ': ' + L.lock) +
          '"></button></div>'
        );
      }).join('') +
      '</div>' +
      (E.spec.semantic.length
        ? '<div class="te-opt" title="' +
          esc(L.semTip) +
          '"><span id="' +
          uid +
          '-sem-l">' +
          L.sem +
          '</span><span class="te-seg" role="radiogroup" aria-labelledby="' +
          uid +
          '-sem-l">' +
          '<button type="button" role="radio" data-sem="keep">' +
          L.keep +
          '</button><button type="button" role="radio" data-sem="follow">' +
          L.follow +
          '</button></span></div>'
        : '') +
      '<div class="te-opt te-gap" title="' +
      esc(L.gapTip) +
      '"><label for="' +
      uid +
      '-gap">' +
      L.gap +
      '</label><span class="te-gapctl"><input type="range" id="' +
      uid +
      '-gap" min="0" max="15" step="0.5"><output class="te-gapv" for="' +
      uid +
      '-gap"></output></span>' +
      '<p class="te-hint te-gaphint" hidden>' +
      L.gapLocked +
      '</p></div>' +
      '<h3 class="te-h">' +
      L.cTitle +
      '</h3><ul class="te-cr" aria-live="polite"></ul><div class="te-note"></div>' +
      '<div class="te-foot"><button type="button" class="te-btn te-reset" title="' +
      esc(L.resetTip) +
      '">' +
      L.reset +
      '</button><button type="button" class="te-btn te-pri te-save" title="' +
      esc(L.saveTip) +
      '">' +
      L.save +
      '</button></div>' +
      '<p class="te-hint te-stored" hidden>' +
      L.stored +
      '</p><div class="te-savebox" role="region" aria-label="' +
      esc(L.save) +
      '" hidden></div>';
    var q = function (s) {
        return el.querySelector(s);
      },
      qa = function (s) {
        return [].slice.call(el.querySelectorAll(s));
      };
    var kept = true; // whether the last edit reached the storage (full or blocked: the line under the buttons says so)
    function persist() {
      var o = readStore(key),
        st = E.state(),
        ch = E.changed();
      if (st.problem) return;
      if (Object.keys(ch).length)
        o[id] = {
          seeds: st.seeds,
          locks: st.locks,
          gap: st.gap,
          semantic: st.semantic,
          boxTouched: st.boxTouched,
          t: E.tokens(),
        };
      else delete o[id];
      kept = writeStore(key, o);
    }
    function paint() {
      var st = E.state(),
        t = E.tokens(),
        m = E.measure();
      LY.forEach(function (k) {
        var v = st.seeds[k],
          c = q('#' + uid + '-c-' + k),
          h = q('#' + uid + '-h-' + k),
          b = q('.te-lock[data-k="' + k + '"]');
        c.value = v;
        if (document.activeElement !== h) h.value = v;
        b.setAttribute('aria-pressed', String(st.locks[k]));
        b.innerHTML = st.locks[k] ? LOCK : UNLOCK;
        b.title = st.locks[k] ? L.unlockTip : L.lockTip;
      }); // what locking does, not its name again (Gemini 40)
      qa('.te-seg button').forEach(function (b) {
        var on = b.dataset.sem === st.semantic;
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
      });
      var g = q('#' + uid + '-gap');
      g.disabled = st.locks.card;
      g.value = String(Math.round(st.gap * 200) / 2);
      var gv = nf(st.gap * 100, 1);
      q('.te-gapv').textContent = cfg.lang === 'tr' ? '%' + gv : cfg.lang === 'de' ? gv + ' %' : gv + '%';
      q('.te-gap').classList.toggle('te-off', st.locks.card);
      q('.te-gaphint').hidden = !st.locks.card;
      // the weakest pair named with the reader's words (page, card, box), not the theme's token names (Claude L12)
      var where = function (r, both) {
        var pq = String(r[1]).split(' / ');
        if (pq.length < 2) return '';
        var a = L.layers[layerOf(pq[0])] || '',
          b = L.layers[layerOf(pq[1])] || '';
        return '; ' + L.weakest + ' ' + (both ? a + ' / ' + b : b);
      };
      var li = function (lab, r, need, both) {
        if (!r[1]) return '';
        return (
          '<li><span>' +
          lab +
          ' <span class="te-w">(' +
          L.atLeast +
          ' ' +
          nf(need, need % 1 ? ((need * 10) % 1 ? 2 : 1) : 0) +
          ':1' +
          esc(where(r, both)) +
          ')</span></span><span class="te-v ' +
          (r[0] < need ? 'te-bad' : 'te-ok') +
          '">' +
          nf(r[0], 2) +
          ':1</span></li>'
        );
      };
      q('.te-cr').innerHTML =
        li(L.cText, m.text, m.text[2]) +
        li(L.cLine, m.line, m.line[2]) +
        li(L.cSep, m.sep, m.sep[2], true) +
        li(L.cFocus, m.focus, m.focus[2]) +
        '<li><span>' +
        L.cCard +
        ' <span class="te-w">(' +
        L.info +
        ')</span></span><span class="te-v">' +
        nf(m.cardPage, 2) +
        ':1</span></li>';
      var p = st.problem,
        nm = function (k) {
          return cfg.lang === 'de' ? L[k] : L[k].toLowerCase();
        };
      q('.te-note').innerHTML = p
        ? '<div class="te-alert" role="alert"><b>' +
          L.bad.replace('{t}', nf(T.text)) +
          '</b> ' +
          (p.layer === 'text' ? L.badText : L.badLayer.replace('{l}', L[p.layer])) +
          ' ' +
          (p.locked.length ? L.withLocked.replace('{l}', p.locked.map(nm).join(', ')) : L.withOthers) +
          ' ' +
          L.badRest.replace('{t}', nf(T.text)).replace('{r}', nf(p.r)) +
          (p.sug
            ? '<div class="te-sug"><span class="te-chip" style="background:' +
              p.sug +
              '"></span><span>' +
              L.nearest +
              ' <code>' +
              p.sug +
              '</code></span><button type="button" class="te-btn te-pri te-apply">' +
              L.apply +
              '</button></div>'
            : '<div>' + (p.locked.length ? L.unlockOne : L.fixedClash) + '</div>') +
          '</div>'
        : '';
      q('.te-save').disabled = !!p;
      q('.te-stored').hidden = !Object.keys(E.changed()).length || !!p;
      if (!q('.te-savebox').hidden) saveBox(false);
      persist();
      q('.te-stored').textContent = kept ? L.stored : L.notKept;
      if (cfg.onChange) cfg.onChange(Object.keys(E.changed()).length || p ? t : null, { problem: p, measure: m });
    }
    function layerOf(n) {
      return n === 'paper'
        ? 'page'
        : E.spec.card.indexOf(n) >= 0
          ? 'card'
          : E.spec.box.indexOf(n) >= 0
            ? 'box'
            : n === 'ink'
              ? 'text'
              : 'other';
    }
    // the file holds the tokens of every profile: the other profiles are derived from the same page and text (both fixed), as the
    // presets were, so that every tool's pairs still pass after the save
    function saveValues() {
      var t = E.tokens(),
        o = {};
      Object.keys(SPEC.profiles).forEach(function (pn) {
        if (pn === E.profile) return;
        var E2 = create(cfg.preset, null, { profile: pn, extra: cfg.extra });
        E2.set('text', t.ink);
        E2.lock('text', true);
        if (t.paper !== E2.preset.paper) E2.set('page', t.paper);
        var c2 = E2.changed();
        Object.keys(c2).forEach(function (k) {
          o[k] = c2[k];
        });
      });
      var c = E.changed();
      Object.keys(c).forEach(function (k) {
        o[k] = c[k];
      });
      // a token both profiles derive must pass the pairs of both: where the merged value fails one, the nearest tone that passes all
      var all = Object.assign({}, E.preset, o),
        cons = {};
      Object.keys(SPEC.profiles).forEach(function (pn) {
        pairsOf(SPEC.profiles[pn]).forEach(function (q) {
          (cons[q[0]] = cons[q[0]] || []).push(q);
        });
      });
      Object.keys(o).forEach(function (n) {
        if (n === 'ink' || !cons[n]) return;
        var cs = cons[n]
          .filter(function (q) {
            return all[q[1]];
          })
          .map(function (q) {
            return [all[q[1]], T[q[2]]];
          });
        if (
          cs.some(function (c) {
            return ratio(all[n], c[0]) < c[1];
          })
        ) {
          all[n] = fit(all[n], cs).hex;
          o[n] = all[n];
        }
      });
      Object.keys(o).forEach(function (k) {
        if (FILE.indexOf(k) < 0 || o[k] === E.preset[k]) delete o[k];
      });
      return o;
    }
    // a path for the shell: in single quotes, a leading ~/ as "$HOME" (a quoted ~ is not expanded)
    function qp(f) {
      var q = function (x) {
        return "'" + String(x).replace(/'/g, "'\\''") + "'";
      };
      return /^~\//.test(f) ? '"$HOME"' + q(f.slice(1)) : q(f);
    }
    // the command changes the file shown in the window: the host's themesFile goes into it (Codex 38)
    function sq(x) {
      return /^~?[\w@%+=:,.\/-]+$/.test(String(x)) ? String(x) : qp(x);
    } // a safe word as it is, else quoted
    function command() {
      return (
        'python3 ' +
        sq(script) +
        ' --theme ' +
        sq(id) +
        ' --values ' +
        b64(JSON.stringify(saveValues())) +
        (cfg.themesFile ? ' --file ' + qp(cfg.themesFile) : '')
      );
    } // every part quoted (a path with spaces; Gemini 38)
    function saveBox(copy) {
      var box = q('.te-savebox'),
        ch = saveValues(),
        P = E.preset,
        ks = Object.keys(ch),
        t = Object.assign({}, P, ch, E.tokens());
      var order = { page: 0, card: 1, box: 2, text: 3, other: 4 };
      ks.sort(function (a, b) {
        return order[layerOf(a)] - order[layerOf(b)];
      });
      var rows = ks
        .map(function (n) {
          var c = tokenContrast(t, n, E.pairs);
          return (
            '<tr><td>' +
            L.layers[layerOf(n)] +
            '</td><td><code>--' +
            n +
            '</code></td><td><span class="te-chip" style="background:' +
            P[n] +
            '"></span><code>' +
            P[n] +
            '</code></td><td><span class="te-chip" style="background:' +
            ch[n] +
            '"></span><code>' +
            ch[n] +
            '</code></td>' +
            '<td>' +
            (c
              ? '<span class="' +
                (c.r < c.need ? 'te-bad' : '') +
                '">' +
                nf(c.r, 2) +
                ':1</span> <span class="te-w">(' +
                nf(c.need, c.need % 1 ? 1 : 0) +
                ':1, --' +
                c.other +
                ')</span>'
              : '—') +
            '</td>' +
            '<td>' +
            nf(lch(P[n])[0] * 100, 1) +
            ' → ' +
            nf(lch(ch[n])[0] * 100, 1) +
            '</td></tr>'
          );
        })
        .join('');
      var cmd = command();
      box.innerHTML =
        '<div class="te-sbh"><b>' +
        L.saveTitle +
        '</b><button type="button" class="te-x" aria-label="' +
        esc(L.close) +
        '">×</button></div>' +
        (cfg.toolsNote
          ? '<p class="te-every">' + esc(cfg.toolsNote) + '</p>'
          : cfg.themesFile
            ? ''
            : '<p class="te-every">' + L.everyTool + '</p>') +
        (ks.length
          ? '<pre class="te-cmd" tabindex="0">' +
            esc(cmd) +
            '</pre><div class="te-sbr"><button type="button" class="te-btn te-copy">' +
            L.copy +
            '</button><span class="te-copied" role="status"></span></div>' +
            '<div class="te-tabwrap"><table class="te-tab"><thead><tr><th>' +
            L.thLayer +
            '</th><th>' +
            L.thToken +
            '</th><th>' +
            L.thNow +
            '</th><th>' +
            L.thNew +
            '</th><th>' +
            L.thCr +
            '</th><th>' +
            L.thTone +
            '</th></tr></thead><tbody>' +
            rows +
            '</tbody></table></div>'
          : '<p>' + L.nothing + '</p>') +
        '<dl class="te-dl"><dt>' +
        L.file +
        '</dt><dd><code>' +
        esc(file) +
        '</code></dd><dt>' +
        L.section +
        '</dt><dd><code>[data-theme-name="' +
        esc(id) +
        '"]</code></dd>' +
        '<dt>' +
        L.check +
        '</dt><dd><code>' +
        esc('python3 ' + sq(script) + (cfg.themesFile ? ' --file ' + qp(cfg.themesFile) : '') + ' --check') +
        '</code></dd></dl><p class="te-hint">' +
        L.after +
        '</p>';
      box.hidden = false;
      if (copy && ks.length) {
        var done = function (ok) {
          var s = q('.te-copied');
          if (s) {
            s.textContent = ok ? L.copied : L.copyFail;
            s.classList.toggle('te-fail', !ok);
          }
        };
        try {
          navigator.clipboard.writeText(cmd).then(
            function () {
              done(true);
            },
            function () {
              done(false);
            }
          );
        } catch (e) {
          done(false);
        }
      }
    }
    // dragging in the colour picker or the slider fires many input events: at most one solve per 16 ms
    var pend = null,
      raf = function (f) {
        return setTimeout(f, 16);
      };
    function flush() {
      var p = pend;
      pend = null;
      if (!p) return;
      if (p.k) E.set(p.k, p.v);
      else E.setGap(p.v);
      paint();
    }
    var HS = [],
      on = function (t, f) {
        el.addEventListener(t, f);
        HS.push([t, f]);
      };
    on('input', function (e) {
      var k = e.target.dataset.k,
        first = !pend;
      if (e.target.type === 'color' && k) pend = { k: k, v: e.target.value };
      else if (e.target.type === 'range') pend = { v: +e.target.value };
      else return;
      if (first) raf(flush);
    });
    // the radio group: one tab stop, arrows move and choose (WAI-ARIA APG radio group; Codex 24)
    on('keydown', function (e) {
      var b = e.target;
      if (!b.closest || !b.closest('.te-seg') || b.getAttribute('role') !== 'radio') return;
      var d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
      if (!d) return;
      e.preventDefault();
      e.stopPropagation();
      var bs = qa('.te-seg [role=radio]'),
        n = bs[(bs.indexOf(b) + d + bs.length) % bs.length];
      E.setSemantic(n.dataset.sem);
      paint();
      var f = q('.te-seg [data-sem="' + n.dataset.sem + '"]');
      if (f) f.focus();
    });
    on('change', function (e) {
      if (e.target.classList.contains('te-hex')) {
        var v = e.target.value.trim();
        if (/^[0-9a-f]{6}$/i.test(v)) v = '#' + v;
        E.set(e.target.dataset.k, v);
        paint();
      }
    });
    on('click', function (e) {
      var b = e.target.closest('button');
      if (!b || !el.contains(b)) return;
      if (b.classList.contains('te-lock')) {
        var k = b.dataset.k;
        E.lock(k, !E.state().locks[k]);
        paint();
      } else if (b.parentNode.classList.contains('te-seg')) {
        E.setSemantic(b.dataset.sem);
        paint();
      } else if (b.classList.contains('te-apply')) {
        E.applySuggestion();
        paint();
      } else if (b.classList.contains('te-reset')) {
        E.reset();
        var o = readStore(key);
        delete o[id];
        writeStore(key, o);
        q('.te-savebox').hidden = true;
        paint();
      } else if (b.classList.contains('te-save')) saveBox(true);
      else if (b.classList.contains('te-copy')) saveBox(true);
      else if (b.classList.contains('te-x')) {
        q('.te-savebox').hidden = true;
        q('.te-save').focus();
      }
    });
    paint();
    return {
      engine: E,
      tokens: E.tokens,
      command: command,
      destroy: function () {
        HS.forEach(function (h) {
          el.removeEventListener(h[0], h[1]);
        });
        HS = [];
        pend = null;
        el.innerHTML = '';
        el.classList.remove('te');
      },
    };
  }

  root.ThemeEditor = {
    DEFAULTS: DEFAULTS,
    SPEC: SPEC,
    PAIRS: PAIRS,
    pairsOf: pairsOf,
    create: create,
    mount: mount,
    swatch: swatch,
    parseThemes: parseThemes,
    measure: measure,
    stored: stored,
    applyStored: applyStored,
    contrast: ratio,
    oklch: lch,
    fit: fit,
    VERSION: '1.6.2',
    version: '1.6.1',
  };
})(typeof window !== 'undefined' ? window : this);
