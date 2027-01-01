// sentence.js - the sentence a word stands in, and its translation

// The sentence a word stands in, for a host without its own (cfg.sentence(unit, word) -> [sentence, translation, its lang])
// the page core's rule (PageCore.sentences), the same as the Python part's; a formula stands as one character (\ue100) and is never cut
function cutText(t, l) {
  return window.PageCore.sentences.cut(t, l || D.src || '');
}
wm.sentences = cutText;
var sentIn = function (t, w, l) {
  return (
    cutText(t, l).find(function (s) {
      return hasWord(s, w);
    }) || ''
  );
}; // the sentence of a text a word stands in, on one line (the box and the lists take the same one)
// the sentence in the page, and its translation from the data ("sents": {segment key: [{s, t: {language: text}}]}, $TeX$ for a formula) in the first explanation
// language that has one: the same words, signs and formulas in the same order (below: signsOf); each formula of the translation as the page writes it, or no translation
var FORM = /\$\$(?:\\[\s\S]|[^$\\])+\$\$|\$(?:\\[\s\S]|[^$\\])+\$/g;
var tight = function (x) {
  return String(x || '').replace(/[\s$]+/g, '');
};
// A sentence as the list of its words and signs, a formula as one of them. Left out is what a page's own rules may add or write in another way: spaces, quotation
// marks, a colon, a semicolon and a full stop that is not inside a number, the kind of dash. Capitals count (sie, Sie), and so do ? ! , < > and the signs of a number
function signsOf(t, formulas) {
  var n = 0;
  return (
    clean(t)
      .normalize('NFC')
      .replace(/[\u00ad\u200b-\u200d\u2060\ufeff"'`´‘’‚‛“”„‟«»‹›]/g, '')
      .replace(/[‐‑‒–—−]/g, '-')
      .replace(/(^|[^\p{N}])[.:;]+|[.:;]+(?!\p{N})/gu, '$1 ')
      .match(/[\p{L}\p{M}\p{N}]+|\S/gu) || []
  ).map(function (x) {
    return x === '\ue100' ? '$' + tight(formulas[n++]) : x;
  });
}
// The same sentence: the same signs in the same order. A page may show a term and its equivalent the other way round, as the reader's language wants:
// "Spiegelladung (image charge)" is "image charge (Spiegelladung)"; only such a pair may change places, never other words of the sentence
function sameSigns(a, b) {
  if (a.join('') === b.join('')) return true;
  if (a.length !== b.length || a.indexOf('(') < 0) return false;
  for (var i = 0; i < a.length; i++) {
    for (var o = a.indexOf('(', i + 1); o > 0; o = a.indexOf('(', o + 1)) {
      var z = a.indexOf(')', o),
        turned = a.slice(o + 1, z).concat('(', a.slice(i, o), ')');
      if (z < 0 || turned.join(' ') !== b.slice(i, z + 1).join(' ')) continue;
      if (sameSigns(a.slice(z + 1), b.slice(z + 1))) return true;
    }
    if (a[i] !== b[i]) return false;
  }
  return true;
}
function transOf(k, s, F) {
  if (!D || !D.sents) return null;
  var page = signsOf(
    s,
    F.map(function (f) {
      return f[1];
    })
  );
  var same = function (x) {
    return x && x.s && x.t && sameSigns(signsOf(x.s.replace(FORM, '\ue100'), x.s.match(FORM) || []), page);
  };
  var x = [].concat(D.sents[k] || []).filter(same)[0];
  if (!x)
    Object.keys(D.sents).some(function (o) {
      return (x = [].concat(D.sents[o] || []).filter(same)[0]);
    }); // a sentence is kept once: the same one in another text
  if (!x) return null;
  var l = wm.order().filter(function (l) {
    return x.t[l];
  })[0];
  if (!l) return null;
  var left = F.slice(),
    ok = true;
  var t = x.t[l].replace(FORM, function (m) {
    var i = left.findIndex(function (f) {
      return tight(f[1]) === tight(m);
    });
    if (i < 0) {
      ok = false;
      return m;
    }
    return left.splice(i, 1)[0][0];
  });
  return ok && !left.length ? [t, l] : null;
}
// at: the word that was opened {node, i}: the sentence it stands in; without it the first sentence with the word
function countWord(t, w) {
  var n = 0,
    i = t.indexOf(w);
  while (i >= 0) {
    if (!LETTER.test(t[i - 1] || '') && !LETTER.test(t[i + w.length] || '')) n++;
    i = t.indexOf(w, i + 1);
  }
  return n;
}
var sentence =
  cfg.sentence ||
  function (unit, w, at) {
    var F = [],
      n = 0,
      before = 0;
    if (at && at.node && unit.contains(at.node)) {
      var R = document.createRange();
      R.setStart(unit, 0);
      R.setEnd(at.node, at.i || 0);
      before = countWord(
        window.PageCore.readText(R, {
          formula: function () {
            return '\ue100';
          },
        }).replace(/\s+/g, ' '),
        w
      );
    }
    var L = cutText(
      window.PageCore.readText(unit, {
        formula: function (line, tex) {
          F.push([line, tex]);
          return '\ue100';
        },
      }),
      langAt(unit)
    );
    for (var i = 0; i < L.length; i++) {
      var c = L[i].split('\ue100').length - 1,
        f = F.slice(n, n + c),
        q = 0,
        tr;
      n += c;
      var has = countWord(L[i], w);
      if (has && before >= has) {
        before -= has;
        continue;
      }
      if (has) {
        tr = transOf(keyOf(unit), L[i], f) || ['', ''];
        return [
          L[i].replace(/\ue100/g, function () {
            return f[q++][0];
          }),
          tr[0],
          tr[1],
        ];
      }
    }
    return ['', '', ''];
  };
// a word in a part the page leaves out of its text (a result mark: PageCore.textRules) stands in that part's own text
var sentAt = function (unit, w, el, at) {
  var st = sentence(unit, w, at);
  if (!st[0] && at) st = sentence(unit, w);
  return st[0] || !el ? st : [window.PageCore.plainText(el, { flat: true }).slice(0, 300), st[1], st[2]];
};
Object.defineProperty(wm, 'unit', {
  get: function () {
    return PP ? PP.trigger() : null;
  },
  set: function () {},
});
Object.defineProperty(wm, 'hovered', {
  get: function () {
    return !!PP && PP.isOpen() && PP.hovered();
  },
  set: function () {},
});
Object.defineProperty(wm, 'kb', {
  get: function () {
    return !!PP && PP.how() === 'key';
  },
  set: function () {},
});
