// entries.js - an entry: its languages, its order, its text as a tooltip

// the entries
// an entry with a sentence of its own ("s", its language "sl"): the word was asked for at a place that is no segment of the page's source (a figure's caption, a text
// a script writes, an AI's answer); its key begins with ~, or is a segment whose source has not the word
var ownLang = function (k) {
  var e = ((D.items || {})[k] || []).filter(function (x) {
    return x && x.sl;
  })[0];
  return e ? e.sl : '';
};
var segLang = function (k) {
  var c = cache();
  c.lang = c.lang || new Map();
  if (!c.lang.has(k)) {
    var p = elOf(k);
    c.lang.set(k, p ? langAt(p) : ownLang(k));
  }
  return c.lang.get(k);
};
var langShown = function (l) {
  var s = wm.shownLangs();
  return !l || s.indexOf(l) >= 0 || s.indexOf(l.slice(0, 2)) >= 0;
};
// The entry of a word in the segment el stands in: by the word as it stands, by its other spellings on the page ("f": Ladungen of Ladung) or by its dictionary form;
// always the whole word: "there" is not the beginning of "therefore"
wm.entry = function (w, el) {
  if (!D || !D.items) return null;
  var k = keyOf(el);
  if (!k) return ownEntry(w, el && window.PageCore.readText(el)) || generalEntry(w, langAt(el));
  if (!langShown(segLang(k))) return null;
  var ids = shownIds(),
    x = w.toLowerCase(),
    l = ((D.items || {})[k] || []).concat((D.more || {})[k] || []).filter(function (e) {
      return e && e.w && ids.has(k + '|' + e.w);
    });
  return (
    l.find(function (e) {
      return spellings(e).indexOf(flat1(w)) >= 0;
    }) ||
    l.find(function (e) {
      return e.w.toLowerCase() === x;
    }) ||
    l.find(function (e) {
      return (e.l || '').toLowerCase().replace(/^(der|die|das) /, '') === x;
    }) ||
    generalEntry(w, segLang(k) || langAt(el))
  );
};
// the entry of a word recorded somewhere else on the page: the word as it stands or one of its spellings, in the same language
function generalEntry(w, lang) {
  var m = known()[short(lang)],
    x = m && m.of(flat1(w));
  return x ? x.e : null;
}
// The entry for a word at its place on the page, w {w, node, i}: the word's own, else the one of a phrase the text has at this very place with the word in it
// (with an entry "lokalen Realismus" a click on "lokalen" or "Realismus" there opens it, on "lokalen Zug" it does not). -> {entry (or null), word: the word, or the phrase as it stands}
wm.entryAt = function (w, el) {
  var e = wm.entry(w.w, el);
  return (!e && w.node && phraseAt(w, el)) || { entry: e, word: w.w };
};
function phraseAt(w, el) {
  var k = keyOf(el),
    lang = (k && segLang(k)) || langAt(el);
  if (!D || !D.items || !langShown(lang)) return null;
  var all = shownAll().filter(function (x) {
      return !x.e.s && /\s/.test(x.e.w) && short(segLang(x.k) || D.src) === short(lang);
    }),
    here = all.filter(function (x) {
      return x.k === k;
    }),
    t = null,
    hit = null;
  [here, all].some(function (L) {
    var m = L.length && matcher(L);
    if (!m) return false;
    t = t || textAround(w.node, el);
    var at = t.at + w.i;
    hit = m.find(t.text).filter(function (h) {
      return h[0] <= at && at + w.w.length <= h[0] + h[1].length;
    })[0];
    return !!hit;
  });
  return hit ? { entry: hit[2].e, word: flat1(hit[1]) } : null;
}
// a segment's text as it stands, and where a text node begins in it; what is no text of it (a formula, code, a button, a segment of its own, another language) and
// the edge of a block stand as one character that no phrase has
function textAround(node, el) {
  var tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT),
    out = '',
    at = -1,
    block = null,
    off = cskip + ',' + (PageCore.FURNITURE || 'button'),
    n;
  var inside = function (x) {
    return !!x && x !== el && el.contains(x);
  };
  while ((n = tw.nextNode())) {
    if (n.nodeType !== 3) {
      if (n.localName === 'br') out += ' ';
      continue;
    }
    var p = n.parentElement,
      b = p;
    if (inside(p.closest(off)) || inside(p.closest(segment)) || langAt(p) !== langAt(node.parentElement)) {
      out += '\ue100';
      continue;
    }
    while (b !== el && /^(inline|contents)/.test(getComputedStyle(b).display)) b = b.parentElement;
    if (block && b !== block) out += '\ue100';
    block = b;
    if (n === node) at = out.length;
    out += n.nodeValue;
  }
  return { text: out, at: at < 0 ? -1e9 : at };
}
// the entry a mark belongs to
function markEntry(m) {
  var id = m.dataset.id || '',
    k = id.split('|')[0];
  return (
    ((D.items || {})[k] || []).concat((D.more || {})[k] || []).filter(function (e) {
      return e && k + '|' + e.w === id;
    })[0] || null
  );
}
// the entry with a sentence of its own that a word of this text belongs to: the same word in the same sentence
function ownEntry(w, text) {
  var t = letters(text || ''),
    x = w.toLowerCase(),
    hit = null;
  if (!t) return null;
  Object.keys(D.items || {}).some(function (k) {
    hit =
      (D.items[k] || []).filter(function (e) {
        return e && e.s && e.w && e.w.toLowerCase() === x && t.indexOf(letters(e.s)) >= 0;
      })[0] || null;
    return !!hit;
  });
  return hit;
}
// A further explanation language's fields of an entry ({m, t, xt}) or {}
var other = function (e, l) {
  return (e && e.o && e.o[l]) || {};
};
// The explanation-language fields of an entry in language l: the first data language's are flat in the entry (a term's "m" is
// its explanation in the text's language, not one of them), the others in "o"
var F = function (e, l) {
  var ls = langsOf(D);
  if (l !== ls[0]) return other(e, l);
  var k = kindOf(e);
  return k === 'word' ? { m: e.m, xt: e.xt } : k === 'term' ? { t: e.t, xt: e.xt, d: e.d } : { t: e.t };
};
// The explanation languages in display order: the data's order, or with langsOrder 'ui-first' the interface language first
// when it is one of them (a German interface: German, then English; an English one: English, then German); read at every
// render, so a change of the interface language reorders the next box and the lists drawn again (wm.relabel)
wm.order = function () {
  var ls = langsOf(D).slice();
  if (cfg.langsOrder === 'ui-first') {
    var u = uiLang(),
      i = ls.findIndex(function (l) {
        return l.slice(0, 2) === u;
      });
    if (i > 0) ls.unshift(ls.splice(i, 1)[0]);
  }
  return ls;
};
// The first language's meaning of a word, or of a term its equivalent, with the language it is in (the flat field when the
// first one has none)
var lead = function (e) {
  var ls = wm.order(),
    f = 'term' === kindOf(e) ? 't' : 'm';
  for (var i = 0; i < ls.length; i++) {
    var v = F(e, ls[i])[f];
    if (v && !(f === 't' && clean(v).toLowerCase() === clean(e.w).toLowerCase())) return [clean(v), ls[i]];
  } // an equivalent that is the word itself (Plasma) is not repeated
  return ['', ls[0] || ''];
};
// An abbreviation's parts in display order (ui-template.md 10.5): its own expansion when it comes from another language, the
// text's language, the explanation languages; an expansion equal to one before it is left out. No language codes: the page
// shows each part in its language's colour. -> [[text, lang]]
wm.abbrParts = function (e, textLang) {
  var m = clean(e.m),
    x = clean(e.e),
    out = [],
    seen = [],
    ls = wm.order();
  var add = function (t, l) {
    if (t && seen.indexOf(t.toLowerCase()) < 0) {
      out.push([t, l]);
      seen.push(t.toLowerCase());
    }
  };
  if (e.al && x && x.toLowerCase() !== m.toLowerCase()) add(x, e.al);
  add(m, textLang || D.src || '');
  ls.forEach(function (l) {
    add(clean(F(e, l).t), l);
  });
  return out;
};
wm.abbrText = function (e, textLang) {
  return wm
    .abbrParts(e, textLang)
    .map(function (p) {
      return p[0];
    })
    .join(' · ');
};
// The meaning line as text: a term "equivalent · explanation", an abbreviation its parts, a word its meaning
wm.meaningText = function (e, textLang) {
  if (e.k === 'abbr') return wm.abbrText(e, textLang);
  var h = lead(e)[0];
  return e.k === 'term' ? (h ? h + ' · ' + clean(e.m) : clean(e.m)) : h || clean(e.m);
};
