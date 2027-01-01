// page-sentences.js - PageCore.sentences: where the sentences of a text begin and end, one rule for every module and tool. The same rule in Python is
// scripts/page_sentences.py; the word lists of both are assets/page-sentences.json, and tests/fixtures/sentences.json holds both to one result.
//   PageCore.sentences(text, lang, {tex, long}) -> [[start, end], …]   places in the text, without the white space around
//   PageCore.sentences.cut(text, lang, o)       -> ['sentence', …]     the sentences, white space as one space
//   PageCore.sentences.of(element, {lang, skip}) -> [{text, range, lang}, …]   the sentences of an element; its DOM is not changed, a formula is
//                                                                      never cut and stands in the text as the core's plainText writes it
//   PageCore.sentences.align(a, b)              -> [[n of a, n of b], …]   which sentences of a translation belong together, by their lengths
// A sentence ends at . ! ? … (and ؟ 。 ！ ？ ۔ । ።) and the quotes and brackets that close after it, when white space follows and what comes next does not begin with a
// small letter. A full stop ends none after an abbreviation, an initial ("A. Demir"), an ordinal ("3. Oktober"; "1. Kapitel") or inside one ("z. B.", "e. V.").
// tex: a formula written $…$ or $$…$$ is never cut (default: $ is money). long: a sentence over 300 characters of a language that writes few full stops (Arabic)
// is cut at its clauses too (default: on for the languages of "long")
(function (PC) {
  'use strict';
  if (PC.sentences) return; // a second copy of the core on the page
  var DATA = null,
    MEMO = {};
  var ENDS = '.!?…؟。！？۔।።',
    WIDE = '。！？',
    CLOSE = ')]}"\'”“’‘»«›‹」』）',
    BRACKET = ')]}）',
    OPEN = '([{（',
    FORMULA = '\ue100',
    LEAD = OPEN + CLOSE + '„‚¿¡*_#~-–—',
    JOIN = '/>|=+&→';
  var LONG = 300,
    PIECE = 120,
    CLAUSE = '،؛:\u06d6\u06d7\u06d8\u06d9\u06da\u06db\u06dc';
  var TEX = /\$\$(?:\\[\s\S]|[^$\\])+\$\$|\$(?:\\[\s\S]|[^$\\])+\$/g;

  function letter(c) {
    return /^\p{L}/u.test(c);
  }
  function small(c) {
    return /^\p{Ll}/u.test(c);
  }
  function capital(c) {
    return /^[\p{Lu}\p{Lt}]/u.test(c);
  }
  function digit(c) {
    return /^\p{Nd}/u.test(c);
  }
  function space(c) {
    return /^\s/.test(c);
  }
  function charAt(s, i) {
    var c = s.codePointAt(i);
    return c === undefined ? '' : String.fromCodePoint(c);
  }
  function skipSpace(s, i) {
    while (i < s.length && space(s[i])) i++;
    return i;
  }
  function wordAt(s, i) {
    var a = i,
      c;
    while ((c = charAt(s, i)) && letter(c)) i += c.length;
    return s.slice(a, i);
  }

  // the word lists of a language ("" or one without lists: the common ones)
  function rules(lang) {
    var l = String(lang || '')
      .slice(0, 2)
      .toLowerCase();
    if (MEMO[l]) return MEMO[l];
    if (!DATA) DATA = (PC.DATA || {})['page-sentences'] || {};
    var set = function (name) {
      var d = DATA[name] || {},
        v = d[l] === undefined ? d['*'] || '' : d[l],
        o = new Set();
      v.split(' ').forEach(function (x) {
        if (x) o.add(x);
      });
      return o;
    };
    var has = function (name) {
      return (DATA[name] || '').split(' ').indexOf(l) >= 0;
    };
    var r = {
      never: set('never'),
      number: set('number'),
      maybe: set('maybe'),
      names: set('names'),
      units: set('units'),
      brands: set('brands'),
      elided: set('elided'),
      months: set('months'),
      starters: set('starters'),
      ordinals: has('ordinals'),
      long: has('long'),
      suffix: [],
    };
    r.number.forEach(function (x) {
      if (x[0] === '~') r.suffix.push(x.slice(1));
    });
    return (MEMO[l] = r);
  }

  // the word a full stop stands behind, without what opens before it
  function lastWord(s) {
    var z = s.length,
      a = z;
    while (a > 0 && !space(s[a - 1])) a--;
    while (a < z && LEAD.indexOf(s[a]) >= 0) a++;
    return [s.slice(a, z), a];
  }
  // "e. V" -> ["e.v", "v"]: the word with the short dotted words before it, the longest first
  function dotted(s, w, a) {
    var out = [w.toLowerCase()],
      i = a;
    for (;;) {
      var j = i;
      while (j > 0 && space(s[j - 1])) j--;
      if (s[j - 1] !== '.') break;
      var b = j;
      while (b > 0 && !space(s[b - 1])) b--;
      var t = s.slice(b, j - 1).replace(/^[^\p{L}]+/u, '');
      if (!t || !/^(?:\p{L}{1,3}\.)*\p{L}{1,3}$/u.test(t)) break;
      out.unshift((t + '.').toLowerCase() + out[0]);
      i = b;
    }
    return out;
  }

  // whether a sentence ends between s (from its beginning to the end mark) and the text from n on. mark: the end marks; shut: what closes behind them
  function endsHere(s, mark, shut, t, n, R) {
    // what comes next: its first letter or digit, and whether a bracket opens before it
    var i = n,
      c = '',
      bracket = false;
    if (JOIN.indexOf(t[n]) >= 0) return false; // "Settings… > Services"
    for (; i < t.length; i += c.length) {
      c = charAt(t, i);
      if (letter(c) || digit(c) || c === FORMULA || (c === '_' && t[i + 1] === '_')) break;
      if (OPEN.indexOf(c) >= 0) bracket = true;
      c = c || ' ';
    }
    if (i >= t.length) return false; // only marks are left
    var word = letter(c) ? wordAt(t, i) : '',
      near = i === n || !bracket;
    if (small(c)) {
      // it goes on with a small letter; Dutch "'s Morgens"
      if (!(R.elided.has(word) && /^['’]$/.test(t[i - 1] || ''))) return false;
      return capital(charAt(t, skipSpace(t, i + word.length)));
    }
    if (digit(c) && bracket) {
      var k = i,
        x = '';
      while (k < t.length && !letter((x = charAt(t, k)))) k += x.length;
      if (k >= t.length || !capital(x) || /[)\]}]/.test(t.slice(i, k))) return false;
    } // "(3 defa)", "(1990)"
    if (/^(?:…|\.{2,})$/.test(mark)) return !(s === '' || space(s[s.length - 1])); // " … " is an omission inside a sentence, "word…" may end one
    if (mark === '!' && R.brands.has(lastWord(s)[0].toLowerCase())) return false; // "FRITZ! Box"
    if (mark !== '.') return true;
    var inBracket = false;
    for (var q = 0; q < shut.length; q++) if (BRACKET.indexOf(shut[q]) >= 0) inBracket = true;
    if (shut && !inBracket) return true; // a closed quotation: "… Ende.“ Dann"
    var lw = lastWord(s),
      w = lw[0],
      a = lw[1];
    if (!w) return true;
    var alone = !/[\p{L}\p{Nd}\ue100]/u.test(s.slice(0, a)),
      one = letter(w) && charAt(w, 0).length === w.length,
      before = s.slice(0, a).trim(),
      starter = near && R.starters.has(word.toLowerCase());
    var num = digit(c) && near,
      low = w.toLowerCase();
    if (/^\p{Nd}[\p{Nd}.]*$/u.test(w)) {
      if (alone) return false; // "1. Kapitel", "2.1. Titel"
      if (w.length > 2 || num) return true;
      if (before.slice(-1) === '.' && R.number.has(lastWord(before.slice(0, -1))[0].toLowerCase())) return true; // "Siehe Abb. 1. Ende"
      return !(R.months.has(word.toLowerCase()) || (R.ordinals && capital(c) && !starter)); // "3. Oktober", "der 2. Weltkrieg"
    }
    if (alone && !inBracket && (one || /^[IVXLC]+$/.test(w))) return false; // "I. Kısım", "A. Allgemeines"
    var pair = low + '.' + word.toLowerCase();
    if (one && (R.never.has(pair) || R.maybe.has(pair))) return false; // "44 v. | Chr."
    if ((one || (w === low && R.units.has(w))) && /\p{Nd}$/u.test(before)) return true; // a unit: "0,6 s. Der"
    var D = dotted(s, w, a);
    for (q = 0; q < D.length; q++) {
      if (R.never.has(D[q])) return false;
      if (R.number.has(D[q]) && (num || (near && !starter && /^(?:[IVXLC]+|\p{Lu})(?!\p{L})/u.test(t.slice(i)))))
        return false; // "Abb. 1", "Kap. IV"
      if (R.maybe.has(D[q])) return starter;
    }
    if (num) for (q = 0; q < R.suffix.length; q++) if (low.slice(-R.suffix[q].length) === R.suffix[q]) return false; // "Hauptstr. 5"
    if ((one && D.length > 1) || /^(?:\p{L}{1,3}\.)+\p{L}{1,3}$/u.test(w))
      return starter && capital(charAt(w, w.length - 1)); // another dotted abbreviation: "(s.a.v.)", "U.S."
    if (one) {
      if (num || /^\p{L}{1,3}\.(?:[\s,;:)\]]|$)/u.test(t.slice(i))) return false; // "z. | B.", "v. 3"
      if (R.names.has(low) && capital(c) && /(?:^|[^\p{L}’'])\p{Lu}[\p{L}’']*$/u.test(before)) return false; // "Ahmed b. Hanbel"
      if (capital(w)) return starter; // an initial
    }
    return true;
  }

  // a missing space: "think of!Heuristics are" (not after a full stop: "z.B", ".NET")
  function unspaced(t, i, n) {
    return (
      (t[i] === '!' || t[i] === '?') &&
      /(?:^|\s)\p{L}{2,}$/u.test(t.slice(Math.max(0, i - 40), i)) &&
      capital(charAt(t, n)) &&
      wordAt(t, n).length > charAt(t, n).length
    );
  }

  function sentences(text, lang, o) {
    o = o || {};
    var R = rules(lang),
      t = String(text == null ? '' : text),
      cuts = [],
      start = skipSpace(t, 0),
      i = start,
      out = [];
    if (o.tex)
      t = t.replace(TEX, function (m) {
        return FORMULA.repeat(m.length);
      });
    while (i < t.length) {
      if (ENDS.indexOf(t[i]) < 0) {
        i++;
        continue;
      }
      var j = i;
      while (j < t.length && ENDS.indexOf(t[j]) >= 0) j++;
      var k = j;
      while (k < t.length && (CLOSE.indexOf(t[k]) >= 0 || ENDS.indexOf(t[k]) >= 0)) k++;
      var n = skipSpace(t, k);
      if (n >= t.length) break;
      if (
        (n > k || WIDE.indexOf(t[j - 1]) >= 0 || unspaced(t, i, n)) &&
        endsHere(t.slice(start, i), t.slice(i, j), t.slice(j, k), t, n, R)
      ) {
        cuts.push(n);
        start = n;
        i = n;
      } else i = k;
    }
    var from = skipSpace(t, 0);
    cuts.concat(t.length).forEach(function (z) {
      if (o.long === undefined ? R.long : o.long)
        clauses(t, from, z).forEach(function (m) {
          add(from, m);
          from = m;
        });
      add(from, z);
      from = z;
    });
    function add(a, z) {
      while (z > a && space(t[z - 1])) z--;
      if (z > a) out.push([a, z]);
    }
    return out;
  }
  function clauses(t, a, z) {
    var out = [],
      last = a;
    if (z - a <= LONG) return out;
    for (var i = a; i < z; i++) {
      if (CLAUSE.indexOf(t[i]) < 0) continue;
      var k = skipSpace(t, i + 1);
      if (k - last >= PIECE && t.slice(k, z).trim().length >= PIECE / 2) {
        out.push(k);
        last = k;
      }
    }
    return out;
  }
  sentences.cut = function (text, lang, o) {
    var t = String(text == null ? '' : text);
    return sentences(t, lang, o).map(function (r) {
      return t.slice(r[0], r[1]).replace(/\s+/g, ' ');
    });
  };

  // the sentences of an element: a line break (<br>) and a block inside it end one; a formula is one character of the text the rule sees. still: a StaticRange
  // instead of a live Range: a browser brings every live Range up to date at each change of the page, and thousands of them made changing it slow
  var BLOCK =
    'address, article, aside, blockquote, dd, div, dl, dt, figcaption, figure, h1, h2, h3, h4, h5, h6, li, ol, p, pre, section, summary, table, td, th, tr, ul';
  sentences.of = function (el, o) {
    o = o || {};
    var lang = o.lang || (el.closest('[lang]') || document.documentElement).lang || '',
      lines = [''],
      at = [[]],
      seen = null,
      block = null,
      out = [];
    var line = function () {
      if (/\S/.test(lines[lines.length - 1])) {
        lines.push('');
        at.push([]);
      }
    };
    var brs = Array.prototype.slice.call(el.querySelectorAll('br')).filter(function (b) {
      return !b.closest('.katex, math');
    });
    PC.textNodes(el, { skip: o.skip, base: o.base, accept: o.accept }).forEach(function (n) {
      var k = n.parentElement.closest('.katex, math'),
        b = ((k && k.closest('.katex')) || k || n.parentElement).closest(BLOCK),
        L;
      if (b !== block) {
        if (block) line();
        block = b;
      }
      while (brs.length && brs[0].compareDocumentPosition(n) & 4) {
        brs.shift();
        line();
      }
      L = lines.length - 1;
      if (k) {
        k = k.closest('.katex') || k;
        if (k !== seen) {
          seen = k;
          at[L].push([lines[L].length, k]);
          lines[L] += FORMULA;
        }
        return;
      }
      seen = null;
      at[L].push([lines[L].length, n]);
      lines[L] += n.nodeValue;
    });
    lines.forEach(function (t, L) {
      var A = at[L];
      // the node and the offset of a place; end: the place behind a character
      var place = function (i, end) {
        var m = A.length - 1;
        while (m > 0 && A[m][0] > (end ? i - 1 : i)) m--;
        return [A[m][1], i - A[m][0]];
      };
      var spot = function (p, end) {
        var n = p[0];
        return n.nodeType === 1
          ? [n.parentNode, Array.prototype.indexOf.call(n.parentNode.childNodes, n) + (end ? 1 : 0)]
          : p;
      };
      sentences(t, lang, o).forEach(function (r) {
        var a = spot(place(r[0])),
          z = spot(place(r[1], true), true),
          g;
        if (o.still && window.StaticRange)
          g = new StaticRange({ startContainer: a[0], startOffset: a[1], endContainer: z[0], endOffset: z[1] });
        else {
          g = document.createRange();
          g.setStart(a[0], a[1]);
          g.setEnd(z[0], z[1]);
        }
        var text = '';
        for (var i = r[0]; i < r[1]; i++) text += t[i] === FORMULA ? PC.plainText(place(i)[0], { flat: true }) : t[i];
        out.push({ text: text.replace(/\s+/g, ' ').trim(), range: g, lang: lang });
      });
    });
    return out;
  };

  // sentence groups of two languages by their lengths (after Gale and Church, simplified): 1-1, 1-2, 2-1, 1-3, 3-1, 2-2, the path with the smallest difference
  sentences.align = function (a, b) {
    var len = function (x) {
      return typeof x === 'number' ? x : x.length;
    };
    a = a.map(len);
    b = b.map(len);
    var n = a.length,
      m = b.length,
      sum = function (x) {
        return x.reduce(function (u, v) {
          return u + v;
        }, 0);
      },
      ra = sum(b) / Math.max(1, sum(a)),
      D = [],
      P = [],
      i,
      j;
    for (i = 0; i <= n; i++) {
      D.push(new Array(m + 1).fill(Infinity));
      P.push(new Array(m + 1).fill(null));
    }
    D[0][0] = 0;
    for (i = 0; i <= n; i++)
      for (j = 0; j <= m; j++) {
        if (D[i][j] === Infinity) continue;
        [
          [1, 1],
          [1, 2],
          [2, 1],
          [1, 3],
          [3, 1],
          [2, 2],
        ].forEach(function (d) {
          var I = i + d[0],
            J = j + d[1];
          if (I > n || J > m) return;
          var la = sum(a.slice(i, I)) * ra,
            lb = sum(b.slice(j, J)),
            c = D[i][j] + Math.abs(la - lb) / (la + lb + 1) + (d[0] === 1 && d[1] === 1 ? 0 : 0.15);
          if (c < D[I][J]) {
            D[I][J] = c;
            P[I][J] = [i, j];
          }
        });
      }
    if (D[n][m] === Infinity) return [[n, m]];
    var g = [];
    i = n;
    j = m;
    while (i || j) {
      var p = P[i][j];
      g.unshift([i - p[0], j - p[1]]);
      i = p[0];
      j = p[1];
    }
    return g;
  };
  PC.sentences = sentences;
})(window.PageCore);
