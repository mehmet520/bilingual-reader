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
// language that has one: compared by its words, in any order (a page may show a term and its equivalent the other way round), and by the number of formulas; each formula of the translation as the page writes it, or no translation
var FORM = /\$\$(?:\\[\s\S]|[^$\\])+\$\$|\$(?:\\[\s\S]|[^$\\])+\$/g;
function transOf(k, s, F) {
  if (!D || !D.sents) return null;
  var L = Array.isArray(D.sents[k]) ? D.sents[k] : [];
  var tight = function (x) {
      return String(x || '').replace(/[\s$]+/g, '');
    },
    words = function (x) {
      return (
        clean(x)
          .toLowerCase()
          .match(/[\p{L}\p{N}]+/gu) || []
      )
        .sort()
        .join(' ');
    },
    b = letters(s),
    bw = words(s);
  var same = function (x) {
    return (
      x &&
      x.s &&
      x.t &&
      (x.s.match(FORM) || []).length === F.length &&
      (letters(x.s.replace(FORM, ' ')) === b || words(x.s.replace(FORM, ' ')) === bw)
    );
  };
  var x = L.filter(same)[0];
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
