// matching.js - when a word is found: letters with and without marks, capitals, white space, formulas

// matching (the rule of Bilingual Reader and the study page, J-01/J-03): the text and the query are lowered in the text's
// language; a letter of the query without a mark also finds the marked ones; a marked letter of the query finds only itself
var BASE = {};
function noMark(c) {
  var b = BASE[c];
  if (b === undefined) {
    b = c.normalize('NFD').replace(/\p{M}/gu, '').replace('ı', 'i');
    BASE[c] = b;
  }
  return b;
}
function lowerIn(x, lg) {
  try {
    return x.toLocaleLowerCase(lg || undefined);
  } catch (e) {
    return x.toLowerCase();
  }
}
var plain = function (c) {
  return noMark(c) === c && c !== 'ı';
};
var WS = /\s/;
// the query as units: a letter, or ' ' (one or more white spaces; none needed next to a formula, whose glyphs have no spaces).
// A capital I typed on a Turkish page is ı in Turkish and i in every other language: it finds both (IORI), so "Information" finds
// the English word on a page whose interface is Turkish (Gemini 8)
var IORI = 'ı|i';
function queryUnits(q, lg) {
  var out = [],
    prevSpace = false,
    turkic = /^(tr|az)\b/i.test(lg || '');
  Array.from(q.normalize('NFC').trim()).forEach(function (ch) {
    (turkic && ch === 'I' ? [IORI] : Array.from(lowerIn(ch, lg))).forEach(function (c) {
      if (WS.test(c)) {
        if (!prevSpace) out.push(' ');
        prevSpace = true;
        return;
      }
      prevSpace = false;
      if (c === IORI || noMark(c)) out.push(c);
    });
  });
  return out;
}
// one character of the text into the units: a combining mark (a text written decomposed, NFD: u + ̈) joins the letter before it,
// so that "ü" finds it like a composed ü; e: where the unit ends in its node
function pushChar(U, ch, lg, n, o, k, g) {
  var lw = lowerIn(ch, lg);
  for (var x = 0; x < lw.length; x++) {
    var c = lw[x],
      b = noMark(c);
    if (b) {
      U.push({ c: c, b: b, n: n, o: o, e: o + 1, k: k, s: false, g: g });
      continue;
    }
    var p = U[U.length - 1];
    if (p && !p.s && p.n === n && p.g === g && /\p{M}/u.test(c)) {
      p.c = (p.c + c).normalize('NFC');
      p.e = o + 1;
    }
  }
}
// U: the text's units {c: lowered letter, b: its base, n: node index, o: offset, k: in a formula, s: white space, g: block}
function matchAll(U, Q) {
  var R = [];
  if (!Q.length) return R;
  for (var p = 0; p < U.length;) {
    if (U[p].s || Q[0] === ' ') {
      p++;
      continue;
    }
    var j = 0,
      k = p,
      g = U[p].g;
    while (j < Q.length && k < U.length && U[k].g === g) {
      var u = U[k],
        c = Q[j];
      if (c === ' ') {
        if (u.s) {
          while (k < U.length && U[k].s && U[k].g === g) k++;
          j++;
        } else if (u.k || (k > 0 && U[k - 1].k))
          j++; // no space between a formula's glyphs
        else break;
        continue;
      }
      if (u.s) {
        if (u.k) {
          k++;
          continue;
        }
        break;
      }
      if (u.c === 'ß' && c === 's' && Q[j + 1] === 's') {
        j += 2;
        k++;
      } else if (c === u.c || (plain(c) && c === u.b) || (c === IORI && u.b === 'i')) {
        j++;
        k++;
      } else break;
    }
    if (j === Q.length) {
      R.push([p, k - 1]);
      p = k;
    } else p++;
  }
  return R;
}
