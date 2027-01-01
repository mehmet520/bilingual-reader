// card.js - an entry as the lists and the box show it

// the card: one entry as the lists and the word box show it (ui-template.md 10.5, 10.8)
// Wherever a translation shows, every language is in its own colour (--wm-l-<lang>: the host's --g-<lang>, else the module's,
// word-meanings.css); the interface language upright, the other languages italic; no language codes. The text itself keeps
// its colours: the marks there are bold, one tone darker and underlined (CSS .wm)
var lc = function (l) {
  return 'var(--wm-l-' + (l || '').slice(0, 2) + ',var(--wm-fg))';
};
var span = function (t, l, c) {
  var x = document.createElement('span');
  if (c) x.className = c;
  x.textContent = clean(t);
  if (l) {
    x.lang = l;
    x.style.color = lc(l);
    if (l.slice(0, 2) !== uiLang()) x.classList.add('wit');
  }
  return x;
};
// An entry's parts: head [text, lang] (the dictionary form; an abbreviation in the language it comes from); mean [[text, lang]]
// a word's meanings or a term's equivalents in the explanation languages, an abbreviation's expansions; expl a
// term's explanations [[text, lang]]: the short one in the text's language, then "d" in the explanation languages; ex [[text, lang]]
// the example sentence, then its translations (a term may have none)
wm.parts = function (e, src) {
  var k = kindOf(e),
    tl = wm.order(),
    P = {
      head: [clean(k === 'abbr' ? e.w : e.l || e.w), k === 'abbr' && e.al && clean(e.e) ? e.al : src],
      mean: [],
      expl: [],
      ex: [],
    };
  if (k === 'abbr') P.mean = wm.abbrParts(e, src);
  else {
    tl.forEach(function (l) {
      var v = clean(F(e, l)[k === 'term' ? 't' : 'm']);
      if (v) P.mean.push([v, l]);
    });
    if (k === 'term') {
      // its explanation: in the text's language, then in the explanation languages ("d")
      if (clean(e.m)) P.expl.push([clean(e.m), src]);
      tl.forEach(function (l) {
        var v = clean(F(e, l).d);
        if (v && l.slice(0, 2) !== (src || '').slice(0, 2)) P.expl.push([v, l]);
      });
    }
    if (k === 'word' && !P.mean.length && clean(e.m)) P.mean.push([clean(e.m), tl[0] || '']);
    if (clean(e.x)) {
      P.ex.push([clean(e.x), src]);
      tl.forEach(function (l) {
        var v = clean(F(e, l).xt);
        if (v) P.ex.push([v, l]);
      });
    }
  }
  return P;
};
// The body of a card into b: the meanings joined by " · ", a term's explanation, the example box
var cardBody = function (P, b) {
  if (P.mean.length) {
    var m = document.createElement('div');
    m.className = 'wmn';
    P.mean.forEach(function (p, i) {
      if (i) m.append(' · ');
      m.append(span(p[0], p[1]));
    });
    b.append(m);
  }
  if (P.expl.length) {
    var x = document.createElement('div');
    x.className = 'wle';
    P.expl.forEach(function (p) {
      x.append(span(p[0], p[1]));
    });
    b.append(x);
  }
  if (P.ex.length) {
    var bx = document.createElement('div');
    bx.className = 'wex';
    P.ex.forEach(function (p) {
      bx.append(span(p[0], p[1], 'wxl'));
    });
    b.append(bx);
  }
  return b;
};
// the word itself: bold in its language's colour, italic when that is not the interface language (as every other part)
var headEl = function (h, P) {
  var l = P.head[1] || '';
  h.textContent = P.head[0];
  h.lang = l;
  h.style.color = l ? lc(l) : '';
  h.classList.add('whw');
  h.classList.toggle('wit', !!l && l.slice(0, 2) !== uiLang());
  return h;
};
// meanings given without an entry (a host's gloss): [[text, lang]] or one text with plainLang; the interface language first
var plainParts = function (info) {
  var L = Array.isArray(info.plain)
    ? info.plain
        .map(function (p) {
          return [clean(p[0]), p[1] || ''];
        })
        .filter(function (p) {
          return p[0];
        })
    : clean(info.plain)
      ? [[clean(info.plain), info.plainLang || '']]
      : [];
  var u = uiLang();
  return L.filter(function (p) {
    return p[1].slice(0, 2) === u;
  }).concat(
    L.filter(function (p) {
      return p[1].slice(0, 2) !== u;
    })
  );
};
// The box's content, the list card's format (ui-template.md 10.8): the word in bold; its meanings; a term's explanation; the
// word's sentence and its translation (a host that gives them); the example box. info: {word, wordLang, entry (or null),
// plain (meanings without entry, e.g. a gloss: [[text, lang]], or one text with plainLang), sentence, translation, translationLang}
wm.fill = function (info) {
  wm.box();
  var e = info.entry,
    src = info.wordLang || D.src || '';
  var P = e ? wm.parts(e, src) : { head: [info.word, src], mean: plainParts(info), expl: [], ex: [] };
  var W = part('w'),
    M = part('m'),
    O = part('o'),
    X = part('x');
  headEl(W, P);
  if (!P.head[0]) W.textContent = info.word;
  M.textContent = '';
  P.mean.forEach(function (p, i) {
    if (i) M.append(' · ');
    M.append(span(p[0], p[1]));
  });
  M.hidden = !P.mean.length;
  if (O) {
    O.textContent = '';
    P.expl.forEach(function (p) {
      O.append(span(p[0], p[1]));
    });
    O.hidden = !P.expl.length;
  }
  var S = part('s'),
    Tr = part('t'),
    hasT = !!info.translation;
  S.textContent = '';
  Tr.textContent = '';
  if (hasT) {
    S.append(span(info.sentence, src));
    Tr.append(span(info.translation, info.translationLang || ''));
  }
  S.hidden = Tr.hidden = !hasT;
  X.textContent = '';
  P.ex.forEach(function (p) {
    X.append(span(p[0], p[1], 'wxl'));
  });
  X.hidden = !P.ex.length;
  wm.current = { word: info.word, entry: e, info: info, meaning: !!(e || P.mean.length) };
  syncActs();
  return wm.box();
};
