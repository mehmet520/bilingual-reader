// color.js - colour maths: WCAG 2 contrast, OKLab and OKLCH, the nearest tone that meets its targets. Pure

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
