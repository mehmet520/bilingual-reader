// sentence.js - a card's sentence on its two lines, the word in bold

// the card's sentence on its two lines, the word in bold; a word that would fall behind them is brought in: the sentence then starts a few
// words before it, after "…" (as a search result's excerpt; "keyword in context"). The item keeps the whole sentence (title, Copy for an AI)
function wordAt(t, w) {
  var L = /[\p{L}\p{N}]/u,
    i = w ? t.indexOf(w) : -1,
    i0 = i;
  while (i >= 0 && (L.test(t[i - 1] || '') || L.test(t[i + w.length] || ''))) i = t.indexOf(w, i + 1);
  return i >= 0 ? i : i0 >= 0 || !w ? i0 : t.toLowerCase().indexOf(w.toLowerCase());
}
function sentenceIn(s, c) {
  s._t = c.s;
  s._w = c.w;
  s._i = wordAt(c.s, c.w);
  put(s, 0);
}
function put(s, from) {
  var t = s._t,
    i = s._i;
  s.textContent = '';
  if (i < 0) {
    s.textContent = t;
    return;
  }
  var b = document.createElement('b');
  b.textContent = t.substr(i, s._w.length);
  s.append((from ? '… ' : '') + t.slice(from, i), b, t.slice(i + s._w.length));
  if (from) s.title = t;
  else s.removeAttribute('title');
}
function fit(el) {
  var S = [].filter.call(el.querySelectorAll('.wcl-s'), function (s) {
    return s._i > 0;
  });
  if (!S.length || !S[0].clientHeight) return;
  S.forEach(function (s) {
    put(s, 0);
  });
  [6, 3, 1, 0].forEach(function (n) {
    // so many words stay before it: first as many as go
    S = S.filter(function (s) {
      var b = s.querySelector('b').getClientRects(),
        z = b[b.length - 1];
      return z.bottom > s.getBoundingClientRect().bottom + 2;
    });
    S.forEach(function (s) {
      var a = s._t.slice(0, s._i).split(/(?<=\s)/);
      put(s, a.slice(0, Math.max(0, a.length - n)).join('').length);
    });
  });
}
