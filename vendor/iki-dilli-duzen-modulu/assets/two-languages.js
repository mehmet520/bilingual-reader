// two-languages.js - the same text in two languages on one page (iki-dilli-duzen-modulu skill): side by side, under each paragraph or under each
// sentence; one language alone; the two change places; the sentence being read stays where it is. A text stands in the page once in each language (its
// versions); nothing is copied: side by side the rows of one grid align both (CSS subgrid), under the text the second version's own paragraphs and
// sentences are moved, and go back to their place when the layout changes. A note, a word's mark or a search hit stays on the same element.
// The sentences, the place being read, texts, keys and notices are the page core's (sayfa-cekirdegi, PageCore); with the settings module
// (ayarlar-modulu) the languages and the layout are its rows. One global: TwoLanguages; needs PageCore (its head() brings it). No network.
// API and embedding: the skill's README.md.
var TwoLanguages = (function () {
  'use strict';
  var VERSION = '1.2.0';
  var TEXT = []; // [[en, tr, de]] (two-languages-text.json, pushed by head() or the host)
  var PC = window.PageCore;
  var LAYOUTS = ['side', 'paragraph', 'sentence'];
  var OLD = { sbs: 'side', p: 'paragraph', s: 'sentence' }; // the names Bilingual Reader stored before the module
  var NAME = { side: 'Side by Side', paragraph: 'Under Each Paragraph', sentence: 'Under Each Sentence' };
  var RTL = /^(?:ar|fa|he|ur|ps|yi|dv|ckb|sd|ug)(?:-|$)/;
  var SUB = '.tl-sub'; // a sentence of the second language inside a paragraph of the first
  // a block that is one unit of the text, whatever it holds; the boxes units stand in; what is cut into sentences; what a sentence's end may cut in two
  var UNIT_TAGS =
    /^(?:P|H[1-6]|LI|PRE|DT|DD|TABLE|FIGURE|DETAILS|HR|IMG|VIDEO|AUDIO|IFRAME|CANVAS|SVG|MATH|FORM|FIELDSET|DIALOG)$/i;
  var BOX_TAGS = /^(?:DIV|SECTION|ARTICLE|UL|OL|DL|BLOCKQUOTE|HEADER|FOOTER|MAIN|ASIDE)$/;
  var PROSE = /^(?:P|LI|DT|DD|TD|TH|DIV|BLOCKQUOTE|SECTION)$/;
  var INLINE = /^(?:STRONG|EM|B|I|A|U|S|SPAN|MARK|CITE|Q|SMALL|SUB|SUP|DFN|ABBR|INS|DEL|FONT)$/;
  var ONCE = /^(?:PRE|FIGURE|IMG|TABLE|MATH|SVG|HR)$/i; // the same in both languages (a program, a picture): shown once under the text
  var WHOLE = '.katex, math, svg, button, input, select, textarea, label, ruby, code, [data-wm-key], .tpair';
  var CLASSES = [
    'tl-side',
    'tl-box',
    'tl-cell',
    'tl-lines',
    'tl-under',
    'tl-sub',
    'tl-in',
    'tl-sent',
    'tl-low',
    'tl-split',
  ];
  var VARS = ['--tl-at', '--tl-gap', '--tl-base'];

  var ALONE = 0.7; // matchBlocks: what a paragraph without a counterpart costs (measured on four study pages with explanations in two languages)

  function slice(x) {
    return Array.prototype.slice.call(x);
  }
  function one(x) {
    return typeof x === 'string' ? document.querySelector(x) : x || null;
  }
  function flat(s) {
    return String(s == null ? '' : s)
      .replace(/\s+/g, ' ')
      .trim();
  }
  function elOf(u) {
    return u.el;
  }
  function inOrder(x, y) {
    return x.compareDocumentPosition(y) & 4 ? -1 : 1;
  }
  // the name of a language in that language: Türkçe, Deutsch
  function ownName(l) {
    try {
      var n = new Intl.DisplayNames([l], { type: 'language' }).of(l);
      return n.charAt(0).toLocaleUpperCase(l) + n.slice(1);
    } catch (e) {
      return String(l).toUpperCase();
    }
  }
  // the language a version is marked with: data-lang, data-v, or a class l-de
  function markedLang(el) {
    if (/^(?:BUTTON|OPTION|INPUT|SELECT|A)$/.test(el.tagName)) return '';
    var c = /(?:^|\s)l-([a-z]{2,3}(?:-[A-Za-z]+)?)(?:\s|$)/.exec(el.getAttribute('class') || '');
    return el.dataset.lang || el.dataset.v || (c && c[1]) || '';
  }
  function getDir(el) {
    var d = el && el.closest('[dir]');
    return d && /^rtl$/i.test(d.getAttribute('dir')) ? 'rtl' : 'ltr';
  }
  function bare(el, k) {
    if (el.getAttribute(k) === '') el.removeAttribute(k);
  }
  function margins(el) {
    if (!el) return { t: 0, b: 0 };
    var s = getComputedStyle(el);
    return { t: Math.max(0, parseFloat(s.marginTop) || 0), b: Math.max(0, parseFloat(s.marginBottom) || 0) };
  }
  function inlinePart(v) {
    return INLINE.test(v.tagName) && !/^(?:block|flex|grid|table)/.test(getComputedStyle(v).display);
  }

  function create(cfg) {
    cfg = cfg || {};
    var P = cfg.key || 'two-languages',
      SP = cfg.settings && cfg.settings.row ? cfg.settings : null,
      PAGE = cfg.page || PC.pagePath(),
      html = document.documentElement,
      mt = PC.texts(TEXT, cfg),
      hooks = [],
      groups = [],
      UNIT = new WeakMap(), // element -> unit {el, key, lang, v: the version's language, g: its group, i, raw, spans, cuts}
      ROWS = new WeakMap(), // a row of a table that stands in the other language's table -> its unit
      SPAN = new WeakMap(), // sentence element -> {u: unit, raw: [first, last sentence in it]}
      languages = (cfg.languages || []).slice(),
      layouts = (cfg.layouts || LAYOUTS).filter(function (x) {
        return LAYOUTS.indexOf(x) >= 0;
      }),
      sideFrom = cfg.sideFrom == null ? 700 : +cfg.sideFrom,
      siblings = cfg.versions === 'siblings',
      wantSentences = !!cfg.sentences,
      state = { main: '', second: '', layout: 'side' },
      shown = '',
      lastSecond = '',
      lastWidth = 0,
      printing = false,
      ready = false;
    if (!layouts.length) layouts = ['paragraph'];

    function langName(l) {
      var x = cfg.labels && cfg.labels[l];
      return x ? (typeof x === 'string' ? x : x[mt.lang()] || x.en || ownName(l)) : ownName(l);
    }

    // a language named inside a sentence: in the interface language (the buttons and lists keep its own name)
    function sayName(l) {
      try {
        return new Intl.DisplayNames([mt.lang()], { type: 'language' }).of(l) || langName(l);
      } catch (e) {
        return langName(l);
      }
    }

    // ================================================================ the texts of the page and their versions
    // a group: one text in its languages {el: the element its versions stand in, parts: {de: element}, sib: the versions follow each other in the running text}
    function readGroups() {
      var sel = cfg.scope || 'main',
        scopes = typeof sel === 'string' ? slice(document.querySelectorAll(sel)) : [].concat(sel),
        list = [];
      if (typeof cfg.versions === 'function')
        scopes.forEach(function (s) {
          (cfg.versions(s) || []).forEach(function (x) {
            var l = Object.keys(x.parts);
            if (l.length) list.push({ el: x.el || x.parts[l[0]].parentElement, parts: x.parts, sib: !x.el });
          });
        });
      else list = markedGroups(scopes);
      list.forEach(function (g) {
        g.langs = Object.keys(g.parts);
        g.langs.forEach(function (l) {
          if (languages.indexOf(l) < 0) languages.push(l);
        });
        clearGroup(g);
      });
      return list;
    }
    function markedGroups(scopes) {
      var langOf = cfg.version || markedLang,
        known = new Set(),
        list = [],
        run = null;
      scopes.forEach(function (s) {
        s.querySelectorAll(cfg.versionAt || '[data-lang], [data-v], [class*="l-"]').forEach(function (e) {
          var l = langOf(e);
          if (known.has(e) || !l || (cfg.languages && cfg.languages.indexOf(l) < 0)) return;
          for (var p = e.parentElement; p; p = p.parentElement) if (known.has(p)) return; // a version inside a version is part of it
          known.add(e);
          p = e.parentElement;
          if (!run || run.el !== p || run.parts[l] || (siblings && !follows(run.last, e)))
            list.push((run = { el: p, parts: {}, sib: siblings }));
          run.parts[l] = run.last = e;
        });
      });
      // several texts in one element: that element cannot be the grid of one of them
      list.forEach(function (g, i) {
        if (list[i + 1] && list[i + 1].el === g.el) g.sib = list[i + 1].sib = true;
      });
      return list;
    }
    function follows(a, b) {
      for (var n = a.nextSibling; n && n !== b; n = n.nextSibling)
        if (n.nodeType === 1 || (n.nodeType === 3 && /\S/.test(n.nodeValue))) return false;
      return n === b;
    }
    function clearGroup(g) {
      g.units = {};
      g.pairs = {};
      g.moved = [];
      g.marked = [];
      g.given = [];
      g.langs.forEach(function (l) {
        var v = g.parts[l],
          give = function (k, x) {
            if (v.getAttribute(k)) return;
            v.setAttribute(k, x);
            g.given.push([v, k]);
          };
        give('lang', l);
        if (RTL.test(v.lang)) give('dir', 'rtl');
        v.classList.add('tl-v');
      });
    }
    function versionsOf(g) {
      return g.langs
        .map(function (l) {
          return g.parts[l];
        })
        .sort(inOrder);
    }

    // the units of a version, in order: those the page numbers (unit: '[data-p]'; the same number is the same paragraph), else its blocks
    var unitAttr = cfg.unit && (/\[([\w-]+)/.exec(cfg.unit) || [])[1];
    function unitsOf(g, l) {
      if (g.units[l]) return g.units[l];
      var v = g.parts[l],
        els = v && cfg.unit ? slice(v.querySelectorAll(cfg.unit)) : [],
        keyed = els.length > 0;
      if (v && !keyed) blocks(v, els);
      return (g.units[l] = els.map(function (el, i) {
        var key = !keyed ? '' : cfg.keyOf ? cfg.keyOf(el) : unitAttr ? el.getAttribute(unitAttr) : i,
          u = { el: el, key: String(key), lang: el.getAttribute('lang') || l, v: l, g: g, i: i };
        if (el.tagName === 'TABLE') u.rows = slice(el.rows);
        UNIT.set(el, u);
        return u;
      }));
    }
    function blocks(box, out) {
      var kids = slice(box.children).filter(function (k) {
          return UNIT_TAGS.test(k.tagName) || BOX_TAGS.test(k.tagName);
        }),
        own = slice(box.childNodes).some(function (n) {
          return n.nodeType === 3
            ? /\S/.test(n.nodeValue)
            : n.nodeType === 1 && kids.indexOf(n) < 0 && n.tagName !== 'BR';
        });
      // text beside its blocks, or a box the page lays out its own way (cards, columns): the box as a whole
      if (!kids.length || own || /flex|grid|inline|table/.test(getComputedStyle(box).display))
        return void out.push(box);
      kids.forEach(function (k) {
        if (UNIT_TAGS.test(k.tagName)) out.push(k);
        else blocks(k, out);
      });
    }

    // which units of two languages belong together: [{a: [units], b: [units], n}]; a unit without a counterpart has an empty side
    function pairsOf(g, a, b) {
      var k = a + '|' + b,
        back = g.pairs[b + '|' + a],
        out;
      if (g.pairs[k]) return g.pairs[k];
      if (back)
        out = back.map(function (p) {
          return { a: p.b, b: p.a };
        });
      else {
        var A = unitsOf(g, a),
          B = b ? unitsOf(g, b) : [];
        if (!b)
          out = A.map(function (u) {
            return { a: [u], b: [] };
          });
        else out = A[0] && A[0].key && B[0] && B[0].key ? byKey(A, B) : byOrder(A, B);
      }
      out.forEach(function (p, i) {
        p.n = i;
      });
      return (g.pairs[k] = out);
    }
    function byKey(A, B) {
      var at = {},
        out = [],
        j = 0;
      B.forEach(function (u, i) {
        if (!(u.key in at)) at[u.key] = i;
      });
      A.forEach(function (u) {
        var i = at[u.key];
        if (i === undefined || i < j) return void out.push({ a: [u], b: [] });
        while (j < i) out.push({ a: [], b: [B[j++]] });
        out.push({ a: [u], b: [B[j++]] });
      });
      while (j < B.length) out.push({ a: [], b: [B[j++]] });
      return out;
    }
    // without numbers: one to one where the blocks are of the same kinds, else by their lengths, from heading to heading
    function byOrder(A, B) {
      var tags = function (L) {
          return L.map(function (u) {
            return u.el.tagName;
          }).join();
        },
        heads = function (L) {
          return L.filter(function (u) {
            return /^H[1-6]$/.test(u.el.tagName);
          });
        },
        ha = heads(A),
        hb = heads(B),
        out = [],
        i = 0,
        j = 0;
      if (tags(A) === tags(B))
        return A.map(function (u, k) {
          return { a: [u], b: [B[k]] };
        });
      var part = function (x, y) {
        var m = 0,
          n = 0;
        matchBlocks(x, y).forEach(function (s) {
          out.push({ a: x.slice(m, (m += s[0])), b: y.slice(n, (n += s[1])) });
        });
      };
      if (ha.length && tags(ha) === tags(hb))
        ha.forEach(function (h, k) {
          var x = A.indexOf(h),
            y = B.indexOf(hb[k]);
          part(A.slice(i, x), B.slice(j, y));
          out.push({ a: [h], b: [hb[k]] });
          i = x + 1;
          j = y + 1;
        });
      part(A.slice(i), B.slice(j));
      return out;
    }

    // paragraphs of two versions with other numbers of them: [[how many of x, how many of y]]. Two belong together when their lengths fit and when they share
    // words (names, numbers, the examples both versions quote); a paragraph may stand in one version alone (1-0, 0-1) or answer to two (1-2, 2-1)
    function matchBlocks(x, y) {
      var see = function (u) {
          var t = flat(u.el.textContent),
            words = new Set();
          (t.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).forEach(function (w) {
            if (w.length > 2 || /\p{N}/u.test(w)) words.add(w);
          });
          return { n: Math.max(1, t.length), words: words, tag: u.el.tagName };
        },
        A = x.map(see),
        B = y.map(see),
        sum = function (L) {
          return L.reduce(function (n, q) {
            return n + q.n;
          }, 0);
        },
        best = [[{ c: 0 }]],
        out = [],
        i,
        j;
      var cost = function (a, b) {
        var la = sum(a),
          lb = sum(b),
          all = new Set(),
          both = 0,
          fewer = Infinity;
        [a, b].forEach(function (L, k) {
          var own = new Set();
          L.forEach(function (q) {
            q.words.forEach(function (w) {
              own.add(w);
            });
          });
          fewer = Math.min(fewer, own.size);
          if (k)
            own.forEach(function (w) {
              if (all.has(w)) both++;
            });
          all = own;
        });
        return (
          Math.abs(la - lb) / (la + lb) +
          1 -
          both / Math.max(4, fewer) +
          (a[0].tag === b[0].tag ? 0 : 0.3) +
          (a.length + b.length > 2 ? 0.3 : 0)
        );
      };
      for (i = 0; i <= A.length; i++)
        for (j = 0; j <= B.length; j++) {
          best[i] = best[i] || [];
          if (!i && !j) continue;
          [
            [1, 1],
            [1, 0],
            [0, 1],
            [1, 2],
            [2, 1],
          ].forEach(function (d) {
            var q = i >= d[0] && j >= d[1] && best[i - d[0]][j - d[1]];
            if (!q) return;
            var c = q.c + (d[0] && d[1] ? cost(A.slice(i - d[0], i), B.slice(j - d[1], j)) : ALONE);
            if (!best[i][j] || c < best[i][j].c) best[i][j] = { c: c, d: d };
          });
        }
      for (i = A.length, j = B.length; i || j;) {
        var d = best[i][j].d;
        out.unshift(d);
        i -= d[0];
        j -= d[1];
      }
      return out;
    }

    // ================================================================ sentences
    var skip = [SUB, cfg.skip].filter(Boolean).join(', ');
    // uncut: paragraphs that stay whole (a verse with one recording): a selector, or a function of the element
    function prose(u) {
      var no = cfg.uncut;
      if (no && (typeof no === 'function' ? no(u.el) : u.el.matches(no))) return false;
      return PROSE.test(u.el.tagName) && !u.el.querySelector('table, pre, figure, details');
    }
    // the sentences of a unit as the core cuts them: [text]. Their places (StaticRanges: thousands of living ones slow every change of the page down) hold
    // while the texts are laid out (turn), else they are asked again
    var turn = 0;
    function places(u) {
      if (!u.spots || u.turn !== turn) {
        u.spots = prose(u) ? cutText(u, u.el) : [];
        u.turn = turn;
      }
      return u.spots;
    }
    // what the core says; a paragraph of lines (a poem, a prayer: <br>) has its lines instead, and one whose sentences the page wrote as elements (Edit Text) those
    function cutText(u, el) {
      var own = el === u.el ? givenOf(u) : null;
      if (own)
        return own.map(function (e) {
          return {
            text: flat(PC.plainText(e)),
            range: new StaticRange({
              startContainer: e,
              startOffset: 0,
              endContainer: e,
              endOffset: e.childNodes.length,
            }),
          };
        });
      var S = PC.sentences.of(el, { lang: u.lang, skip: skip, still: true }),
        breaks = slice(u.el.querySelectorAll(':scope > br, :scope > .tl-s > br')),
        out = [],
        line = -1;
      if (!breaks.length) return S;
      S.forEach(function (x) {
        var n = x.range.startContainer,
          k;
        if (n.nodeType === 1) n = n.childNodes[x.range.startOffset] || n;
        k = breaks.filter(function (b) {
          return b.compareDocumentPosition(n) & 4;
        }).length;
        if (k !== line) out.push({ text: x.text, range: x.range });
        else {
          var last = out[out.length - 1];
          last.text += ' ' + x.text;
          last.range = new StaticRange({
            startContainer: last.range.startContainer,
            startOffset: last.range.startOffset,
            endContainer: x.range.endContainer,
            endOffset: x.range.endOffset,
          });
        }
        line = k;
      });
      return out;
    }
    function givenOf(u) {
      var k = cfg.sentenceClass,
        L = (k ? slice(u.el.children) : []).filter(function (e) {
          return e.tagName.toLowerCase() !== 'svg'; // what the page draws over the text
        }),
        all =
          L.length &&
          L.every(function (e) {
            return e.classList.contains(k) && !e.classList.contains('tl-s');
          });
      return all ? L : null;
    }
    function raw(u) {
      if (!u.raw)
        u.raw = places(u).map(function (s) {
          return s.text;
        });
      return u.raw;
    }
    // the sentences as elements. What an end falls into is cut in two (<b>A. B</b>); where that is not possible (a word with a meaning, a field) the two
    // sentences stay one element. force: one sentence alone gets an element too
    function wrap(u, force) {
      if (u.spans || !prose(u)) return u.spans || [];
      var own = givenOf(u);
      if (own && (own.length > 1 || force)) {
        raw(u);
        own.forEach(function (e, i) {
          e.classList.add('tl-s');
          SPAN.set(e, { u: u, raw: [i, i] });
        });
        u.given = true;
        u.cuts = [];
        u.el.classList.add('tl-has-s');
        return (u.spans = own);
      }
      var R = places(u),
        starts = new Map(),
        list = [],
        span = null;
      if (!R.length || (R.length < 2 && !force)) return [];
      u.cuts = [];
      for (var i = R.length - 1; i > 0; i--) {
        var n = cutAt(u, R[i].range);
        if (n && !starts.has(n)) starts.set(n, i);
      }
      slice(u.el.childNodes).forEach(function (n) {
        if (!span || starts.has(n)) {
          var from = span ? starts.get(n) : 0;
          if (span) SPAN.get(span).raw[1] = from - 1;
          span = document.createElement('span');
          span.className = ('tl-s ' + (cfg.sentenceClass || '')).trim();
          span.dataset.s = list.length;
          SPAN.set(span, { u: u, raw: [from, R.length - 1] });
          list.push(span);
          n.before(span);
        }
        span.appendChild(n);
      });
      u.el.classList.add('tl-has-s');
      raw(u);
      u.spots = null; // the text nodes were moved
      return (u.spans = list);
    }
    // the child of the unit that begins at the place, made by cutting what stands around it
    function cutAt(u, range) {
      var n = range.startContainer,
        o = range.startOffset;
      if (n.nodeType === 1) n = n.childNodes[o];
      else if (o) n = n.splitText(o);
      while (n && n.parentNode !== u.el) {
        var p = n.parentNode;
        if (n.previousSibling) {
          if (!INLINE.test(p.tagName) || p.matches(WHOLE) || (cfg.whole && p.closest(cfg.whole))) return null;
          var c = p.cloneNode(false);
          c.removeAttribute('id');
          while (n) {
            var x = n.nextSibling;
            c.appendChild(n);
            n = x;
          }
          p.after(c);
          u.cuts.push([p, c]);
          n = c;
        } else n = p;
      }
      return n;
    }
    function unwrap(u) {
      if (u.spans) {
        u.spans.forEach(function (s) {
          if (u.given) s.classList.remove('tl-s');
          else if (s.parentNode) s.replaceWith.apply(s, slice(s.childNodes));
        });
        u.cuts.forEach(function (c) {
          if (!c[1].parentNode) return;
          c[0].append.apply(c[0], slice(c[1].childNodes));
          c[1].remove();
        });
        u.el.classList.remove('tl-has-s');
        bare(u.el, 'class');
        u.el.normalize();
      }
      u.spans = u.cuts = u.raw = u.spots = u.given = null;
    }
    // the element that holds sentence i of a unit
    function spanAt(u, i) {
      return (u.spans || []).filter(function (x) {
        var w = SPAN.get(x).raw;
        return w[0] <= i && i <= w[1];
      })[0];
    }
    // the place of sentence i of a unit, as the page stands now
    function sentenceRange(u, i) {
      var span = spanAt(u, i),
        from = span ? SPAN.get(span).raw[0] : 0,
        r = document.createRange(),
        s;
      if (!raw(u)[i] || (u.spans && !span)) return null;
      if (span && SPAN.get(span).raw[1] === from) {
        r.selectNodeContents(span);
        return r;
      }
      s = cutText(u, span || u.el)[i - from];
      if (!s) return null;
      r.setStart(s.range.startContainer, s.range.startOffset);
      r.setEnd(s.range.endContainer, s.range.endOffset);
      return r;
    }
    function sentenceRanges(u) {
      if (u.spans)
        return raw(u).map(function (s, i) {
          return sentenceRange(u, i);
        });
      turn++;
      return places(u).map(function (s) {
        var r = document.createRange();
        r.setStart(s.range.startContainer, s.range.startOffset);
        r.setEnd(s.range.endContainer, s.range.endOffset);
        return r;
      });
    }
    // a paragraph of lines (a poem, a prayer: <br>) with as many lines in both languages: line to line. A last line in italics alone (the source) may be
    // missing in one of them
    function lineUp(p) {
      var broken = ':scope > br, :scope > .tl-s > br';
      if (p.a.length !== 1 || p.b.length !== 1 || !p.a[0].el.querySelector(broken) || !p.b[0].el.querySelector(broken))
        return false;
      var A = raw(p.a[0]),
        B = raw(p.b[0]),
        d = A.length - B.length;
      if (A.length < 2 || B.length < 2 || Math.abs(d) > 1) return false;
      if (!d) return true;
      var u = d > 0 ? p.a[0] : p.b[0],
        r = sentenceRange(u, raw(u).length - 1),
        t = r && flat(r.toString()),
        all = slice(u.el.querySelectorAll('em, i'));
      // whether the italics hold the whole line
      return (
        !!t &&
        all.some(function (e) {
          return r.intersectsNode(e) && flat(e.textContent) === t;
        })
      );
    }
    // the sentences of a pair of units that belong together: [{a: [[unit, i]], b: [[unit, i]]}]
    function sentencePairs(p) {
      if (p.s) return p.s;
      var list = function (L) {
          var out = [];
          L.forEach(function (u) {
            raw(u).forEach(function (s, i) {
              out.push([u, i, s.length]);
            });
          });
          return out;
        },
        len = function (x) {
          return x[2];
        },
        A = list(p.a),
        B = list(p.b),
        i = 0,
        j = 0,
        cut = [];
      if (A.length && B.length && (A.length === B.length || lineUp(p)))
        for (var k = 0; k < Math.max(A.length, B.length); k++) cut.push([k < A.length ? 1 : 0, k < B.length ? 1 : 0]);
      else if (A.length && B.length) cut = PC.sentences.align(A.map(len), B.map(len));
      return (p.s = cut.map(function (g) {
        return { a: A.slice(i, (i += g[0])), b: B.slice(j, (j += g[1])) };
      }));
    }
    // the same as elements: [[elements], [elements]]; two groups that share an element are one. Less than two groups: the paragraph stays whole
    function sentenceElements(p) {
      var S = sentencePairs(p),
        out = [];
      if (S.length < 2) return out;
      p.a.concat(p.b).forEach(function (u) {
        wrap(u, true);
      });
      S.forEach(function (g) {
        var got = [g.a, g.b].map(function (L) {
            return L.map(function (x) {
              return spanAt(x[0], x[1]);
            });
          }),
          last = out[out.length - 1];
        if (!last || (last[0].indexOf(got[0][0]) < 0 && last[1].indexOf(got[1][0]) < 0)) out.push((last = [[], []]));
        got.forEach(function (L, k) {
          L.forEach(function (s) {
            if (s && last[k].indexOf(s) < 0) last[k].push(s);
          });
        });
      });
      return out.length < 2 ? [] : out;
    }

    // ================================================================ laying out
    function pick(g, first, not) {
      return [first].concat(cfg.fallback || [], languages).filter(function (x) {
        return x && x !== not && g.parts[x];
      })[0];
    }
    function mark(g, el, cls) {
      if (cls) el.classList.add(cls);
      g.marked.push(el);
    }
    // everything back to where the page has it
    function reset(g) {
      for (var i = g.moved.length - 1; i >= 0; i--) {
        var m = g.moved[i];
        if (m[1].parentNode) m[1].replaceWith(m[0]);
      }
      g.marked.forEach(function (el) {
        el.classList.remove.apply(el.classList, CLASSES);
        VARS.forEach(function (v) {
          el.style.removeProperty(v);
        });
        ROWS.delete(el);
        bare(el, 'style');
        bare(el, 'class');
        el.removeAttribute('data-tl-label');
        ['lang', 'dir'].forEach(function (k) {
          if (el.hasAttribute('data-tl-' + k)) {
            el.removeAttribute(k);
            el.removeAttribute('data-tl-' + k);
          }
        });
      });
      g.moved = [];
      g.marked = [];
      if (g.box) g.box.replaceWith.apply(g.box, slice(g.box.childNodes));
      g.box = null;
    }
    // el goes to another place (to: 'after', 'append' or 'prepend' of the element at); a comment keeps the old one
    function move(g, el, to, at, cls, lang) {
      var hold = document.createComment('tl');
      el.replaceWith(hold);
      g.moved.push([el, hold]);
      at[to](el);
      mark(g, el, cls);
      if (!el.hasAttribute('lang')) {
        el.lang = lang;
        el.setAttribute('data-tl-lang', '');
      }
      var dir = RTL.test(el.lang) ? 'rtl' : 'ltr';
      if (!el.hasAttribute('dir') && getDir(el.parentElement) !== dir) {
        el.dir = dir;
        el.setAttribute('data-tl-dir', '');
      }
    }

    // one text: first what is read from the page (plan), then what is written (apply), so that a long page is laid out once
    function plan(g) {
      g.main = pick(g, state.main);
      g.second = (state.second && pick(g, state.second, g.main)) || '';
      var v = g.parts[g.main];
      g.inline = !!g.second && inlinePart(v);
      g.how = !g.second ? '' : shown;
      // rows, list items and words cannot stand in two columns of their own
      if (g.how === 'side' && g.sib && (g.inline || /^(?:LI|TR|TD|TH|DT|DD)$/.test(v.tagName))) g.how = 'paragraph';
      g.grid = g.how === 'side' ? gridOf(g) : null;
    }
    function apply(g) {
      var a = g.parts[g.main],
        b = g.second && g.parts[g.second],
        pairs = pairsOf(g, g.main, g.second);
      g.langs.forEach(function (l) {
        g.parts[l].dataset.tl = l === g.main ? 'main' : l === g.second && g.how === 'side' ? 'second' : 'off';
      });
      if (g.how === 'side') sideBySide(g, a, b);
      else if (g.how && g.inline) {
        move(g, b, 'after', a, 'tl-in', g.second);
        b.dataset.tl = 'second';
      } else if (g.how) {
        pairs.forEach(function (p, i) {
          under(g, p, pairs[i - 1], a);
        });
        // the first line of the second language says which language it is
        if (g.moved.length && cfg.label !== false)
          g.moved
            .map(function (m) {
              return m[0];
            })
            .sort(inOrder)[0]
            .setAttribute('data-tl-label', g.second.slice(0, 2).toUpperCase());
      }
      number(g, pairs);
    }
    // the second language's paragraph under the first's, or its sentences under the sentences
    function under(g, p, before, box) {
      var A = p.a,
        B = p.b;
      p.at = A.length ? A[A.length - 1].el : before ? before.at : null;
      if (!B.length) return;
      if (A.length === 1 && B.length === 1) {
        var x = A[0].el,
          y = B[0].el;
        if (ONCE.test(x.tagName) && x.tagName === y.tagName && same(x, y)) return;
        if (x.tagName === 'TABLE' && y.tagName === 'TABLE' && x.rows.length === y.rows.length) {
          var rows = B[0].rows;
          return A[0].rows.forEach(function (r, i) {
            if (same(r, rows[i])) return;
            move(g, rows[i], 'after', r, 'tl-under', B[0].lang);
            ROWS.set(rows[i], B[0]);
          });
        }
      }
      var S = g.how === 'sentence' && A.length ? sentenceElements(p) : [];
      if (S.length) {
        A.forEach(function (u) {
          mark(g, u.el, 'tl-sent');
        });
        var at = null;
        S.forEach(function (s) {
          if (s[0].length) at = s[0][s[0].length - 1];
          s[1].forEach(function (e) {
            move(g, e, 'after', at, 'tl-sub', SPAN.get(e).u.lang);
            at = e;
          });
        });
        return;
      }
      // after the last paragraph it belongs to; one without a counterpart after the one before it
      B.forEach(function (u) {
        var inside = p.at && p.at.tagName === 'LI' && u.el.tagName !== 'LI';
        move(g, u.el, !p.at ? 'prepend' : inside ? 'append' : 'after', p.at || box, 'tl-under', u.lang);
        if (!inside) p.at = u.el;
        if (u.el === g.parts[g.second]) u.el.dataset.tl = 'second';
      });
    }
    function same(x, y) {
      var key = function (e) {
        return e.tagName === 'IMG' ? e.src : flat(e.textContent) + slice(e.querySelectorAll('img')).map(key);
      };
      return key(x) === key(y);
    }
    // what belongs together has the same number: data-g on the sentences, and the host's onPair (a palette gives a pair its colour)
    function number(g, pairs) {
      var want = wantSentences || g.how === 'sentence';
      [g.main, g.second].forEach(function (l) {
        (g.units[l] || []).forEach(function (u) {
          (u.spans || []).forEach(function (e) {
            delete e.dataset.g;
          });
        });
      });
      pairs.forEach(function (p) {
        var all = p.a.concat(p.b),
          n = /^\d+$/.test(all[0].key) ? +all[0].key : p.n,
          S = [];
        if (want && g.second) S = sentenceElements(p);
        else if (want)
          p.a.forEach(function (u) {
            wrap(u).forEach(function (e) {
              S.push([[e], []]);
            });
          });
        // a paragraph whose sentences have no counterparts is cut too: the page acts on its sentences (reading aloud)
        if (wantSentences) all.forEach(cut);
        S.forEach(function (s, i) {
          var both = s[0].concat(s[1]);
          both.forEach(function (e) {
            e.dataset.g = i;
          });
          if (cfg.onPair) cfg.onPair(both, n + i, 'sentence');
        });
        if (S.length)
          all.forEach(function (u) {
            mark(g, u.el, 'tl-split');
          });
        if (cfg.onPair) cfg.onPair(all.map(elOf), n, 'paragraph', S.length > 0);
      });
    }
    function cut(u) {
      wrap(u);
    }

    // ---------------------------------------------------------------- side by side: both versions share the rows of one grid
    // what stands in a version, in order: cells (a paragraph, a list item), each with the boxes (a list, a quotation) around it
    function cellsOf(g, l) {
      var out = [],
        boxes = new Set();
      unitsOf(g, l).forEach(function (u) {
        for (var p = u.el.parentElement; p && p !== g.parts[l]; p = p.parentElement) boxes.add(p);
      });
      (function walk(box, chain) {
        slice(box.children).forEach(function (el) {
          if (UNIT.has(el)) out.push({ el: el, chain: chain });
          else if (boxes.has(el)) walk(el, chain.concat(el));
          else if (/\S/.test(el.textContent) || ONCE.test(el.tagName) || el.querySelector('img, svg, video'))
            out.push({ el: el, chain: chain });
        });
      })(g.parts[l], []);
      return out;
    }
    function gridOf(g) {
      var a = g.parts[g.main],
        b = g.parts[g.second],
        pairs = pairsOf(g, g.main, g.second);
      if (UNIT.has(a) || UNIT.has(b)) return null; // the version is a paragraph itself: one row
      var A = cellsOf(g, g.main),
        B = cellsOf(g, g.second),
        rows = [],
        i = 0,
        j = 0;
      var find = function (L, k, u) {
        for (var m = k; u && m < L.length; m++) if (L[m].el === u.el) return m;
        return k;
      };
      // what has no number (a rule, a picture): the same kind at the same place stands in one row
      var loose = function (x, y) {
        while (x.length || y.length) {
          var b = !x.length || (y.length && x[0].el.tagName === y[0].el.tagName) ? y.splice(0, 1) : [];
          rows.push({ a: x.splice(0, 1), b: b });
        }
      };
      pairs.forEach(function (p) {
        var x = find(A, i, p.a[0]),
          y = find(B, j, p.b[0]);
        loose(A.slice(i, x), B.slice(j, y));
        i = x + p.a.length;
        j = y + p.b.length;
        rows.push({ a: A.slice(x, i), b: B.slice(y, j), lines: linesOf(p) });
      });
      loose(A.slice(i), B.slice(j));
      // the rows, and the space above each: what the margins of the paragraphs give in running text, where two margins fall together
      var at = 1,
        begun = new Set(),
        end = { a: margins(a.previousElementSibling).b, b: 0 };
      rows.forEach(function (r) {
        var n = Math.max(r.a.length, r.b.length);
        r.at = at;
        r.n = Math.max(n, r.lines || 1);
        at += r.n;
        for (var k = 0; k < n; k++) {
          var up = 0;
          ['a', 'b'].forEach(function (s) {
            if (!r[s][k]) return;
            var m = spaceOf(r[s][k]);
            up = Math.max(up, m.t, end[s]);
            end[s] = m.b;
          });
          ['a', 'b'].forEach(function (s) {
            var c = r[s][k];
            if (!c) return;
            // the space goes to the outermost box that begins here
            c.first =
              c.chain.filter(function (x) {
                return !begun.has(x);
              })[0] || c.el;
            c.chain.forEach(function (x) {
              begun.add(x);
            });
            c.gap = up ? inEm(up, c.first) : '0';
          });
        }
      });
      return { rows: rows, n: at - 1 };
    }
    // the margins of a cell with those of the boxes that begin or end with it
    function spaceOf(c) {
      var m = margins(c.el),
        first = c.el,
        last = c.el;
      for (var x = c.chain.length - 1; x >= 0; x--) {
        var box = c.chain[x],
          q = margins(box);
        if (first && box.firstElementChild === first) m.t = Math.max(m.t, q.t);
        else first = null;
        if (last && box.lastElementChild === last) m.b = Math.max(m.b, q.b);
        else last = null;
        first = first && box;
        last = last && box;
      }
      return m;
    }
    function linesOf(p) {
      if (!lineUp(p) || p.a[0].el.tagName === 'LI') return 0;
      return Math.max(wrap(p.a[0]).length, wrap(p.b[0]).length);
    }
    function sideBySide(g, a, b) {
      var box = g.el,
        G = g.grid,
        top = 0,
        r = 1;
      if (g.sib) {
        var V = versionsOf(g);
        box = g.box = document.createElement('div');
        box.className = 'tl-pair';
        V[0].before(box);
        box.append.apply(box, V);
      }
      mark(g, box, 'tl-side');
      var put = function (el, at, n) {
        el.style.setProperty('--tl-at', at + (n > 1 ? ' / span ' + n : ''));
        el.style.setProperty('--tl-gap', '0'); // a list's own is not its items'
        mark(g, el, 'tl-cell');
      };
      g.rows = G ? G.n : 1;
      inRows(g, box, g.rows);
      if (!G) return;
      [
        ['a', a],
        ['b', b],
      ].forEach(function (s) {
        var boxes = new Map();
        mark(g, s[1], 'tl-box');
        G.rows.forEach(function (w) {
          w[s[0]].forEach(function (c, k, all) {
            var at = w.at + k,
              n = k === all.length - 1 ? w.n - k : 1,
              base = 1;
            c.chain.forEach(function (x) {
              if (!boxes.has(x)) {
                boxes.set(x, { from: at });
                x.style.setProperty('--tl-gap', '0');
              }
              boxes.get(x).to = at + n - 1;
              base = boxes.get(x).from;
            });
            put(c.el, at - base + 1, n);
            if (w.lines) c.el.classList.add('tl-lines');
            c.first.style.setProperty('--tl-gap', c.gap);
          });
        });
        boxes.forEach(function (q, x) {
          var up = boxes.get(x.parentElement);
          x.style.setProperty('--tl-at', q.from - (up ? up.from : 1) + 1 + ' / span ' + (q.to - q.from + 1));
          mark(g, x, 'tl-cell');
          x.classList.add('tl-box');
        });
      });
    }
    // in the element's own size, so that it grows with the text
    function inEm(px, el) {
      return Math.round((px / (parseFloat(getComputedStyle(el).fontSize) || 16)) * 1000) / 1000 + 'em';
    }
    // what stands above and below the two versions (rows n high) keeps its order; again when the page puts something beside them later (a button at the end)
    function inRows(g, box, n) {
      var top = 0,
        r = 1;
      slice(box.children).forEach(function (el) {
        var at = r;
        if (el.dataset.tl === 'off') return;
        if (el.dataset.tl === 'main' || el.dataset.tl === 'second') {
          if (!top) {
            top = r;
            r += n;
          }
          at = top + (n > 1 ? ' / span ' + n : '');
        } else r++;
        if (el.style.getPropertyValue('--tl-at') === String(at)) return;
        el.style.setProperty('--tl-at', String(at));
        el.style.setProperty('--tl-gap', '0');
        mark(g, el, 'tl-cell');
      });
    }
    // Arabic script stands lower in its line than Latin: half the difference of the two baselines goes above the other column's paragraphs (the boxes stay level)
    function baselines(list) {
      list
        .filter(function (g) {
          return g.how === 'side' && RTL.test(g.parts[g.main].lang) !== RTL.test(g.parts[g.second].lang);
        })
        .map(function (g) {
          var r = RTL.test(g.parts[g.main].lang) ? g.main : g.second,
            o = r === g.main ? g.second : g.main;
          return [g, g.parts[o], (baseline(g, r) - baseline(g, o)) / 2];
        })
        .forEach(function (x) {
          if (!(x[2] > 0)) return;
          x[1].style.setProperty('--tl-base', x[2].toFixed(1) + 'px');
          mark(x[0], x[1], 'tl-low');
        });
    }
    function baseline(g, l) {
      var u = unitsOf(g, l).filter(function (x) {
        return x.el.tagName === 'P';
      })[0];
      if (!u) return NaN;
      var s = document.createElement('span');
      s.style.cssText = 'display:inline-block;width:0;height:0';
      u.el.prepend(s);
      var d = s.getBoundingClientRect().bottom - u.el.getBoundingClientRect().top;
      s.remove();
      return d;
    }

    // ---------------------------------------------------------------- all texts
    // below sideFrom px of text width two columns are too narrow to read: the second language stands under the text until there is room again
    function area() {
      var g = groups.filter(function (x) {
        return x.el.isConnected && x.el.getClientRects().length;
      })[0];
      return one(cfg.area) || (g && (g.sib ? g.el : g.el.parentElement)) || document.body;
    }
    // room(): how wide the text would be with two columns, where a panel beside it makes room for them
    function width() {
      if (cfg.room) return +cfg.room() || 0;
      var el = area(),
        s = getComputedStyle(el),
        w = el.clientWidth - (parseFloat(s.paddingLeft) || 0) - (parseFloat(s.paddingRight) || 0);
      if (w > 0) lastWidth = w;
      return lastWidth || innerWidth;
    }
    function offered() {
      var L = layouts.filter(function (x) {
        return x !== 'side' || width() >= sideFrom;
      });
      return L.length ? L : ['paragraph'];
    }
    function layoutNow() {
      var L = state.second ? offered() : [''];
      return L.indexOf(state.layout) >= 0 ? state.layout : L[0];
    }
    function lay(list) {
      var back = holdFocus();
      list.forEach(reset);
      turn++;
      shown = layoutNow();
      html.dataset.tlLayout = shown || 'one';
      list.forEach(plan);
      list.forEach(apply);
      baselines(list);
      back();
      drawBars();
    }
    // an element that is moved loses the focus and the marked text in it
    function holdFocus() {
      var f = document.activeElement,
        s = getSelection(),
        k = s && s.rangeCount && !s.isCollapsed ? [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset] : null;
      return function () {
        if (f && f !== document.activeElement && f !== document.body && f.isConnected) f.focus({ preventScroll: true });
        if (k && k[0].isConnected && k[2].isConnected)
          try {
            getSelection().setBaseAndExtent(k[0], k[1], k[2], k[3]);
          } catch (e) {} // the text node was cut at the end of a sentence: the marked text is gone
      };
    }

    // ================================================================ which text, language, paragraph and sentence a place is in
    function locate(x) {
      if (!x) return null;
      var R = x instanceof Range ? x : x.range instanceof Range ? x.range : null,
        n = R ? R.startContainer : x.nodeType ? x : x.el,
        w = { from: -1, to: -1 },
        u = null;
      if (!n) return null;
      if (R && n.nodeType === 1 && n.childNodes[R.startOffset]) n = n.childNodes[R.startOffset];
      for (var e = n; e && !u; e = e.parentNode) u = SPAN.has(e) ? SPAN.get(e).u : ROWS.get(e) || UNIT.get(e) || null;
      if (!u || groups.indexOf(u.g) < 0) return null;
      if (n !== u.el) {
        var r = R || document.createRange();
        if (!R) r.selectNodeContents(n);
        sentenceRanges(u).forEach(function (q, i) {
          if (!q) return;
          // a place alone is in the sentence that holds it, a marked text in every sentence it touches
          var hit = r.collapsed
            ? q.comparePoint(r.startContainer, r.startOffset) === 0
            : r.compareBoundaryPoints(Range.START_TO_END, q) > 0 && r.compareBoundaryPoints(Range.END_TO_START, q) < 0;
          if (hit && (w.from < 0 || !r.collapsed)) {
            if (w.from < 0) w.from = i;
            w.to = i;
          }
        });
      }
      w.g = u.g;
      w.u = u;
      w.v = u.v;
      w.node = n;
      return w;
    }
    // the counterpart of a place in another language of its text: {u, from, last: [unit, sentence], units}
    function partner(w, lang) {
      var g = w.g,
        L = lang || (w.v === g.main ? g.second || pick(g, lastSecond, w.v) : g.main);
      if (!L || L === w.v || !g.parts[L]) return null;
      var p = pairsOf(g, w.v, L).filter(function (x) {
        return x.a.indexOf(w.u) >= 0;
      })[0];
      if (!p || !p.b.length) return null;
      // near: the sentence before, where this one has no counterpart (the source under a poem)
      var out = { u: p.b[0], from: -1, last: null, units: p.b, near: null },
        S = w.from >= 0 ? sentencePairs(p) : [],
        past = false;
      if (S.length)
        S.forEach(function (s) {
          var mine = s.a.some(function (x) {
            return x[0] === w.u && x[1] >= w.from && x[1] <= w.to;
          });
          past = past || mine;
          if (s.b.length && (!past || !out.near)) out.near = s.b[s.b.length - 1];
          if (!mine || !s.b.length) return;
          if (out.from < 0) {
            out.u = s.b[0][0];
            out.from = s.b[0][1];
          }
          out.last = s.b[s.b.length - 1];
        });
      return out;
    }
    // whether the sentences of a unit stand in the other language's paragraph now
    function away(u) {
      return !!u.spans && !u.el.contains(u.spans[0]);
    }
    function textOfUnit(u) {
      return away(u) ? raw(u).join(' ') : flat(PC.readText(u.el, { skip: skip }));
    }
    function pair(x, o) {
      var w = locate(x),
        p = w && partner(w, o && o.lang);
      if (!p || (p.near && p.from < 0)) return null; // this sentence stands in one language alone
      var r = document.createRange(),
        el = p.u.el,
        text = '',
        cell = w.u.el.tagName === 'TABLE' && el.tagName === 'TABLE' && cellOf(w, p);
      if (cell === null) return null;
      if (cell) {
        el = cell;
        r.selectNodeContents(el);
        text = flat(PC.readText(el, { skip: skip }));
      } else if (p.from >= 0) {
        var a = sentenceRange(p.u, p.from),
          z = p.last[0] === p.u && !away(p.u) ? sentenceRange(p.u, p.last[1]) : a; // under the sentences they stand apart: the first one's place
        r.setStart(a.startContainer, a.startOffset);
        r.setEnd(z.endContainer, z.endOffset);
        text = p.units
          .map(function (u) {
            return raw(u)
              .filter(function (s, i) {
                var k = p.units.indexOf(u),
                  f = p.units.indexOf(p.u),
                  t = p.units.indexOf(p.last[0]);
                return (k > f || (k === f && i >= p.from)) && (k < t || (k === t && i <= p.last[1]));
              })
              .join(' ');
          })
          .filter(Boolean)
          .join(' ');
      } else {
        r.selectNodeContents(away(p.u) ? p.u.spans[0] : el);
        text = p.units.map(textOfUnit).join(' ');
      }
      return {
        el: el,
        range: r,
        text: text,
        sentences: p.from >= 0 && !cell ? spansOf(p) : [],
        lang: p.u.lang,
        key: p.u.key || String(p.u.i),
        elements: p.units.map(elOf),
      };
    }
    // the sentences of a counterpart as elements, where they are
    function spansOf(p) {
      var out = [],
        f = p.units.indexOf(p.u),
        t = p.units.indexOf(p.last[0]);
      p.units.slice(f, t + 1).forEach(function (u) {
        (u.spans || []).forEach(function (e) {
          var w = SPAN.get(e).raw;
          if ((u !== p.u || w[1] >= p.from) && (u !== p.last[0] || w[0] <= p.last[1])) out.push(e);
        });
      });
      return out;
    }
    // a cell of a table: the cell at the same place (false: the place is in no cell; null: there is none)
    function cellOf(w, p) {
      var t = (w.node.nodeType === 1 ? w.node : w.node.parentElement).closest('td, th'),
        row = t && p.u.rows[w.u.rows.indexOf(t.parentElement)];
      return !t ? false : (row && row.cells[t.cellIndex]) || null;
    }

    // ================================================================ a change: the sentence being read stays where it is, and shows itself for a moment
    function change(fn, o) {
      o = o || {};
      var places = PC.places || {},
        // the sentence read aloud goes before the reading line. The width has changed already: the place is the one of before, as the core kept it
        said = cfg.reading && cfg.reading(),
        now =
          (said && {
            el: said.nodeType ? said : said.startContainer.parentElement,
            range: said.nodeType ? inside(said) : said,
          }) ||
          (o.resized && places.last && places.last()) ||
          (places.atLine ? places.atLine() : null),
        w = now && (locate(now.range) || locate(now.el)),
        off = w && now.range ? lettersBefore(w, now.range) : -1,
        goal = null,
        leaves = false; // the language being read leaves the screen: its sentence in the new main language comes to its height
      if (w && o.to) leaves = !shows(w.g, w.v, o.to);
      var at = leaves && w.from >= 0 ? sentenceRange(w.u, w.from) : said ? now.range : now;
      var target = function () {
        goal = !w ? null : w.v !== w.g.main && w.v !== w.g.second ? partner(w, w.g.main) : w;
        if (!goal) return null;
        if (goal.near && goal.from < 0) goal = { u: goal.near[0], from: goal.near[1] };
        if (goal === w && off >= 0) return lettersFrom(w, off);
        return (goal.from >= 0 && sentenceRange(goal.u, goal.from)) || (away(goal.u) ? goal.u.spans[0] : goal.u.el);
      };
      // a page at its beginning stays there
      if (places.keep && at && scrollY > 1) places.keep(fn, { at: at, to: target });
      else {
        fn();
        target();
      }
      if (o.flash !== false && cfg.flash !== false && goal) flash(goal, w.g);
    }
    function inside(e) {
      var r = document.createRange();
      r.selectNodeContents(e);
      return r;
    }
    function shows(g, l, x) {
      var m = pick(g, x.main);
      return l === m || (!!x.second && l === pick(g, x.second, m));
    }
    // the letter of a sentence that stands at the reading line: its number in the sentence, and its place again after the change
    function placeOf(w) {
      var r = w.from >= 0 ? sentenceRange(w.u, w.from) : document.createRange();
      if (w.from < 0) r.selectNodeContents(w.u.el);
      return r;
    }
    function lettersBefore(w, range) {
      var q = placeOf(w),
        r = document.createRange();
      if (!q) return -1;
      r.setStart(q.startContainer, q.startOffset);
      r.setEnd(range.startContainer, range.startOffset);
      return r.toString().length;
    }
    function lettersFrom(w, off) {
      var q = placeOf(w),
        r = document.createRange(),
        n,
        t;
      if (!q) return null;
      var walk = document.createTreeWalker(q.commonAncestorContainer, NodeFilter.SHOW_TEXT);
      if (q.commonAncestorContainer.nodeType === 3) return part(q.startContainer, q.startOffset + off);
      while ((t = walk.nextNode())) {
        if (!q.intersectsNode(t)) continue;
        n = t === q.startContainer ? q.startOffset : 0;
        if (off < t.length - n) return part(t, n + off);
        off -= t.length - n;
      }
      return q;
      function part(t, i) {
        r.setStart(t, Math.min(i, t.length));
        r.setEnd(t, Math.min(t.length, i + 12));
        return r.collapsed ? q : r;
      }
    }
    // what belongs together on the screen: the sentence and its counterpart where sentences are elements, else the paragraphs
    function matesOf(w, g) {
      var p = pairsOf(g, g.main, g.second).filter(function (q) {
          return q.a.indexOf(w.u) >= 0 || q.b.indexOf(w.u) >= 0;
        })[0],
        here = w.from >= 0 && w.u.spans && spanAt(w.u, w.from),
        s =
          here &&
          p &&
          g.second &&
          sentenceElements(p).filter(function (q) {
            return q[0].concat(q[1]).indexOf(here) >= 0;
          })[0];
      return (s ? s[0].concat(s[1]) : here ? [here] : p ? p.a.concat(p.b).map(elOf) : [w.u.el]).filter(function (e) {
        return e.getClientRects().length;
      });
    }
    var flashing = [];
    function unflash(e) {
      e.classList.remove('tl-flash');
      bare(e, 'class');
    }
    function flash(x, g) {
      flashing.forEach(unflash);
      flashing = matesOf(x, g);
      void document.body.offsetWidth; // the same paragraph again: its animation begins anew
      var mine = flashing;
      mine.forEach(function (e) {
        e.classList.add('tl-flash');
      });
      // a page that stops every animation (Reduce Motion) gives no end of this one
      setTimeout(function () {
        if (flashing === mine) mine.forEach(unflash);
      }, 1700);
    }
    // once it is over the mark goes: left behind, it would run again whenever a hidden text is shown
    ['animationend', 'animationcancel'].forEach(function (t) {
      document.addEventListener(t, function (e) {
        if (/^tl-(?:flash|still)$/.test(e.animationName)) unflash(e.target);
      });
    });

    // ================================================================ the choice: main language, second language (or none), layout
    function known(l) {
      return languages.indexOf(l) >= 0;
    }
    function wished(o) {
      var x = { main: state.main, second: state.second, layout: state.layout },
        l = OLD[o.layout] || o.layout;
      if (layouts.indexOf(l) >= 0) x.layout = l;
      if (known(o.main)) {
        if (o.second === undefined && o.main === x.second) x.second = x.main; // the second language becomes the main one: the two change places
        x.main = o.main;
      }
      if (o.second !== undefined) {
        if (known(o.second) && o.second === x.main && o.main === undefined && x.second) x.main = x.second;
        x.second = known(o.second) ? o.second : '';
      }
      if (x.second === x.main) x.second = '';
      return x;
    }
    // info: {source, say: a notice tells what is shown, flash: false}
    function set(o, info) {
      info = info || {};
      var was = { main: state.main, second: state.second || null, layout: state.layout, shown: shown },
        x = wished(o || {});
      if (ready && x.main === state.main && x.second === state.second && x.layout === state.layout) return false;
      var run = function () {
        if (state.second) lastSecond = state.second;
        state = x;
        lay(groups);
      };
      if (ready) {
        change(run, { flash: info.flash, to: x });
        store();
      } else run();
      emit(was, info.source || 'api');
      if (ready && info.say) say(was);
      return true;
    }
    function defaultSecond(main) {
      var d = typeof cfg.second === 'function' ? cfg.second(main) : cfg.second;
      return (
        (d !== main && known(d) && d) ||
        languages.filter(function (l) {
          return l !== main;
        })[0] ||
        ''
      );
    }
    // the second language that comes back when two languages are shown again
    function nextSecond() {
      var v = (SP && SP.get(ROW.second)) || lastSecond;
      return v !== state.main && known(v) ? v : defaultSecond(state.main);
    }
    function emit(was, source) {
      var x = Object.assign(get(), { was: was, source: source });
      hooks.forEach(function (f) {
        try {
          f(x);
        } catch (e) {
          console.error(e);
        }
      });
    }
    function get() {
      return { main: state.main, second: state.second || null, layout: state.layout, shown: shown };
    }
    function say(was) {
      if (cfg.notices === false) return;
      var second = state.second && mt('Second language: {l}', { l: sayName(state.second) }),
        first = mt('Main language: {l}', { l: sayName(state.main) });
      if (was && state.main === was.main) {
        if (!state.second) return void PC.notify(mt('Second language: off'));
        if (state.second === was.second) return void PC.notify(sayName(state.second) + ': ' + mt(NAME[shown]));
      }
      PC.notify(first + (second ? ' | ' + second : ''));
    }
    var BY = { source: 'user', say: true };
    // the next layout in turn; while one language is shown, the second one comes back first
    function cycle(info) {
      if (!state.second) return set({ second: nextSecond() }, info || BY);
      var L = offered();
      return set({ layout: L[(L.indexOf(shown) + 1) % L.length] }, info || BY);
    }

    // ---------------------------------------------------------------- kept: rows of the settings module, else a record of the module's own
    var ROW = Object.assign(
        { main: 'lang', two: 'two', second: 'side', layout: 'layout', terms: 'terms' },
        cfg.rows || {}
      ),
      self = false,
      REC = null,
      kept = null;
    function tip(s, k) {
      return k ? s.replace('{k}', k) : s.replace(/ ?\(\{k\}\)/, '');
    }
    function letters(second) {
      return languages
        .map(function (l) {
          return PC.keys.shown('languages.' + (second ? 'second.' : 'main.') + l);
        })
        .filter(Boolean)
        .join(' · ');
    }
    function addRows() {
      var base = {
          tab: cfg.settingsTab || 'languages',
          group: cfg.settingsGroup,
          scope: cfg.remember === 'tool' ? undefined : 'page',
        },
        row = function (key, type, label, o) {
          SP.row(
            Object.assign(
              {
                key: key,
                id: key,
                type: type,
                label: function () {
                  return mt(label);
                },
              },
              base,
              o
            )
          );
        },
        opts = function () {
          return languages.map(function (l) {
            return [l, langName(l)];
          });
        },
        several = function () {
          return languages.length > 1;
        },
        two = function (get) {
          return several() && !!get(ROW.two);
        };
      row(ROW.main, 'select', 'Main language', {
        default: known(cfg.main) ? cfg.main : languages[0],
        options: opts,
        showIf: several,
        tip: function () {
          return tip(mt('Chooses the language the texts are read in ({k})'), letters(false));
        },
      });
      row(ROW.two, 'switch', 'Two languages', {
        default: cfg.second !== null,
        showIf: several,
        tip: function () {
          return mt('Shows a second language beside or under the text ({key:languages.layout})');
        },
      });
      row(ROW.second, 'select', 'Second language', {
        default: function () {
          return defaultSecond(SP.get(ROW.main));
        },
        options: opts,
        showIf: two,
        tip: function () {
          return tip(
            mt(
              'Chooses the language beside or under the text ({k}); the main language chosen here changes places with it'
            ),
            letters(true)
          );
        },
      });
      if (layouts.length > 1) {
        row(ROW.layout, 'select', 'Layout', {
          tab: cfg.layoutTab || 'appearance',
          group: cfg.layoutGroup,
          scope: cfg.rememberLayout === 'page' ? 'page' : undefined,
          default: firstLayout(),
          options: function () {
            return layouts.map(function (x) {
              var room = offered().indexOf(x) >= 0;
              return [x, mt(room ? NAME[x] : 'Side by Side (in a wider window)'), null, !room];
            });
          },
          display: function () {
            return shown || state.layout;
          },
          showIf: two,
          tip: function () {
            return mt(
              'Chooses where the second language stands; without room for two columns it stands under each paragraph ({key:languages.layout})'
            );
          },
        });
        carryLayout();
      }
      if (terms)
        row(ROW.terms, 'switch', 'Terms in the other language', {
          tab: cfg.termsTab || base.tab,
          group: cfg.termsGroup,
          scope: undefined,
          default: true,
          showIf: terms.any,
          tip: function () {
            return mt('Shows the other language of a term in brackets ({key:languages.terms})');
          },
        });
      SP.on('*', function (v, key, info) {
        if (key === (cfg.marks || 'marks')) return marks();
        if (
          !ready ||
          self ||
          !(key === ROW.main || key === ROW.second || key === ROW.two || key === ROW.layout || key === ROW.terms)
        )
          return;
        // Reset All Settings…, the cleared page, another open copy, older keys: what the rows say now, without a notice
        if (/^(?:reset|clear|storage|migrate)$/.test(info.source)) {
          var x = fromRows();
          if (terms) setTerms(x.terms, true);
          self = true;
          set(x, { source: info.source });
          self = false;
        } else if (key === ROW.main) set({ main: v }, BY);
        else if (key === ROW.second && state.second) set({ second: v }, BY);
        else if (key === ROW.two) set({ second: v ? nextSecond() : null }, { source: 'user' });
        else if (key === ROW.layout) set({ layout: v }, { source: 'user' });
        else if (key === ROW.terms && terms) setTerms(v);
      });
    }
    function fromRows() {
      var m = SP.get(ROW.main),
        s = SP.get(ROW.second),
        l = layouts.length > 1 ? SP.get(ROW.layout) : layouts[0];
      return {
        main: m,
        second: !SP.get(ROW.two) ? null : s !== m ? s : defaultSecond(m),
        layout: l,
        terms: SP.get(ROW.terms) !== false,
      };
    }
    // a layout stored under Bilingual Reader's older names
    function carryLayout() {
      var get =
          (cfg.store && cfg.store.get) ||
          function (k) {
            return localStorage.getItem(k);
          },
        v = null;
      try {
        v = JSON.parse(get(SP.storageKey(ROW.layout)));
      } catch (e) {}
      if (typeof v === 'string' && OLD[v] && layouts.indexOf(OLD[v]) >= 0) SP.set(ROW.layout, OLD[v]);
    }
    function firstLayout() {
      var l = OLD[cfg.layout] || cfg.layout;
      return layouts.indexOf(l) >= 0 ? l : layouts[0];
    }
    // Differentiate without color: ✓ on the chosen language button
    function marks() {
      html.classList.toggle('tl-marks', SP.get(cfg.marks || 'marks') === true);
    }
    function record() {
      var S = { main: 'string', second: 'string', layout: 'string', terms: 'boolean' };
      REC = PC.record(P + '@' + PAGE + '.languages', {
        page: true,
        store: cfg.store,
        valid: function (v) {
          return !!v && typeof v === 'object' && !Array.isArray(v);
        },
        mend: function (v, lost) {
          Object.keys(S).forEach(function (k) {
            if (k in v && typeof v[k] !== S[k]) {
              lost();
              delete v[k];
            }
          });
          return v;
        },
        value: function () {
          return kept;
        },
        merge: function () {}, // the choice made last is the one kept; a page that is open does not change under the reader
        clear: function () {
          kept = null;
        },
      });
      kept = REC.load();
    }
    function keep(o) {
      kept = Object.assign({}, kept, o);
      REC.save();
    }
    function store() {
      if (self) return;
      if (!SP) return keep({ main: state.main, second: state.second, layout: state.layout });
      self = true;
      SP.set(ROW.main, state.main);
      SP.set(ROW.two, !!state.second);
      if (state.second) SP.set(ROW.second, state.second);
      if (layouts.length > 1) SP.set(ROW.layout, state.layout);
      self = false;
    }
    // what the page opens with: the reader's choice, else the tool's
    function opening() {
      var x = { main: known(cfg.main) ? cfg.main : languages[0], layout: firstLayout() },
        two = cfg.second !== null,
        on = true;
      if (SP) {
        x = fromRows();
        two = !!x.second;
        on = x.terms;
      } else {
        var v = kept || {};
        if (known(v.main)) x.main = v.main;
        if (v.second !== undefined) two = !!v.second;
        x.second = v.second;
        if (layouts.indexOf(v.layout) >= 0) x.layout = v.layout;
        on = v.terms !== false;
      }
      var q = cfg.address && new RegExp('[?&]' + cfg.address + '=([\\w-]+)').exec(location.search);
      if (q && known(q[1])) x.main = q[1];
      if (terms && !on) html.dataset.tlTerms = 'off';
      x.second = !two ? null : x.second !== x.main && known(x.second) ? x.second : defaultSecond(x.main);
      return x;
    }

    // ================================================================ a term's other language in brackets: Spiegelladung (image charge)
    function inlineTerms(o) {
      if (typeof o === 'string') o = { select: o };
      var front = o.front || '.t',
        bracket = o.bracket || '.g';
      // the term of the interface language stands first (first: 'text': always the text's; on paper too). The two elements change places, each with its
      // text, language and marks; only the class of the front one stays in front
      function order(print) {
        if (!o.select) return;
        document.querySelectorAll(o.select).forEach(function (tp) {
          var t = tp.querySelector(':scope > ' + front),
            b = tp.querySelector(':scope > ' + bracket + ' > [lang]');
          if (!t || !b) return;
          if (!tp.dataset.tlFront) tp.dataset.tlFront = t.lang;
          var want = mt.lang(),
            w = !print && o.first !== 'text' && (t.lang === want || b.lang === want) ? want : tp.dataset.tlFront;
          if (t.lang === w || b.lang !== w) return;
          var hold = document.createComment(''),
            c = t.className;
          t.replaceWith(hold);
          b.replaceWith(t);
          hold.replaceWith(b);
          t.className = b.className;
          b.className = c;
        });
      }
      function dress() {
        document.querySelectorAll((o.select ? o.select + ' > ' : '') + bracket).forEach(function (b) {
          b.classList.add('tl-br');
        });
        order(printing);
      }
      dress();
      return {
        order: order,
        dress: dress,
        any: function () {
          return !!document.querySelector('.tl-br');
        },
      };
    }
    function setTerms(on, quiet) {
      if (!!on === (html.dataset.tlTerms !== 'off')) return;
      change(
        function () {
          if (on) delete html.dataset.tlTerms;
          else html.dataset.tlTerms = 'off';
        },
        { flash: false }
      );
      if (quiet) return;
      if (SP) {
        self = true;
        SP.set(ROW.terms, !!on);
        self = false;
      } else keep({ terms: !!on });
      if (cfg.notices !== false)
        PC.notify(mt(on ? 'Terms in the other language: on' : 'Terms in the other language: off'));
    }

    // ================================================================ language buttons: above each text, or one control in the tool's bar
    var bars = [],
      controls = [];
    // a radio group (one Tab stop, the arrows choose): {cls, name(), options() -> [{v, text, tip, lang, name}], value(), pick(v)}
    function radios(o) {
      var box = document.createElement('div'),
        drawn = '';
      box.className = 'tl-seg pc-hits ' + o.cls;
      box.setAttribute('role', 'radiogroup');
      box.addEventListener('click', function (e) {
        var b = e.target.closest('[role=radio]');
        if (b) o.pick(b.dataset.l);
      });
      box.addEventListener('keydown', function (e) {
        var d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key],
          b = e.target.closest('[role=radio]');
        if (!d || !b || e.metaKey || e.ctrlKey || e.altKey) return;
        var all = slice(box.children),
          n = all[(all.indexOf(b) + d + all.length) % all.length];
        e.preventDefault();
        e.stopPropagation();
        n.focus();
        o.pick(n.dataset.l);
      });
      box.tlDraw = function () {
        var L = o.options(),
          sig = JSON.stringify([L, mt.lang()]),
          on = o.value();
        box.setAttribute('aria-label', o.name());
        box.lang = mt.lang();
        if (sig !== drawn) {
          var had = box.contains(document.activeElement) && document.activeElement.dataset.l;
          drawn = sig;
          box.textContent = '';
          L.forEach(function (x) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'tl-b pc-hit';
            b.setAttribute('role', 'radio');
            b.dataset.l = x.v;
            b.textContent = x.text;
            b.title = x.tip;
            if (x.lang) b.lang = x.lang;
            if (x.lang && RTL.test(x.lang)) b.dir = 'rtl';
            if (x.name) b.setAttribute('aria-label', x.name);
            box.appendChild(b);
            if (had === x.v) b.focus({ preventScroll: true });
          });
        }
        slice(box.children).forEach(function (b) {
          b.setAttribute('aria-checked', String(b.dataset.l === on));
          b.tabIndex = b.dataset.l === on ? 0 : -1;
        });
        if (box.firstChild && !box.querySelector('[tabindex="0"]')) box.firstChild.tabIndex = 0;
      };
      return box;
    }
    function keyTip(s, l, id) {
      return tip(mt(s, { l: sayName(l), k: '{k}' }), PC.keys.shown(id + l));
    }
    function makeBars() {
      bars.forEach(function (b) {
        b.remove();
      });
      bars = [];
      if (cfg.buttons === false) return;
      var list = groups.filter(function (g) {
        return !g.sib && g.langs.length > 1;
      });
      list.forEach(function (g) {
        var many = list.length > 1,
          half = function (second) {
            return radios({
              cls: second ? 'tl-n' : 'tl-m',
              name: function () {
                return mt((second ? 'Second language' : 'Main language') + (many ? ' (all texts)' : ''));
              },
              options: function () {
                return languages
                  .filter(function (l) {
                    return g.parts[l];
                  })
                  .map(function (l) {
                    return {
                      v: l,
                      text: langName(l),
                      lang: l,
                      tip: second
                        ? keyTip('Shows {l} as the second language of all texts ({k})', l, 'languages.second.')
                        : keyTip('Shows all texts in {l} ({k})', l, 'languages.main.'),
                    };
                  });
              },
              value: function () {
                return second ? g.second : g.main;
              },
              pick: function (v) {
                choose(v, second);
              },
            });
          },
          bar = document.createElement('div'),
          all = [half(false), half(true)];
        bar.className = 'tl-bar';
        all.forEach(function (x) {
          var c = document.createElement('div');
          c.className = 'tl-half';
          c.append(x);
          if (many) c.append(Object.assign(document.createElement('span'), { className: 'tl-all' }));
          bar.append(c);
        });
        bar.tlDraw = function () {
          bar.dataset.how = g.how || 'one';
          all.forEach(function (x) {
            x.tlDraw();
            if (many) x.nextSibling.textContent = mt('All texts');
          });
        };
        versionsOf(g)[0].before(bar);
        bars.push(bar);
      });
    }
    // the reader's choice by a button or a key. The language that stands there already: the sentence being read shows itself, the notice says what is shown
    function choose(l, second) {
      if (l !== (second ? state.second : state.main)) {
        if (second && l === state.main && !state.second)
          return void PC.notify(mt('{l} is the main language already.', { l: sayName(l) }));
        return void set(second ? { second: l } : { main: l }, BY);
      }
      if (!cfg.same || cfg.same() !== true) change(function () {});
      say();
    }
    // one control for the tool's bar: Türkçe · Deutsch · Both
    function control(el, o) {
      o = o || {};
      el = one(el);
      if (!el) return null;
      var C = radios({
        cls: 'tl-c',
        name: function () {
          return o.name ? mt.host(o.name) : mt('Language of the text');
        },
        options: function () {
          var L = languages.map(function (l) {
            var n = langName(l);
            return {
              v: l,
              text: o.short ? l.toUpperCase() : n,
              name: o.short ? n : '',
              lang: l,
              tip: keyTip('Shows only {l} ({k})', l, 'languages.main.'),
            };
          });
          if (L.length > 1)
            L.push({
              v: '+',
              text: mt('Both'),
              tip: mt('Shows the second language with the first ({key:languages.layout})'),
            });
          return L;
        },
        value: function () {
          return state.second ? '+' : state.main;
        },
        pick: function (v) {
          set(v === '+' ? { second: state.second || nextSecond() } : { main: v, second: null }, BY);
        },
      });
      el.textContent = '';
      el.append(C);
      controls.push(C);
      if (ready) C.tlDraw();
      return C;
    }
    function drawBars() {
      bars.concat(controls).forEach(function (b) {
        b.tlDraw();
      });
    }

    // ================================================================ keys: a language's letter, ⇧ with it for the second language, numbers, the layout
    function addKeys() {
      var K = PC.keys,
        add = function (k, id, label, fn) {
          K.add(k, fn, {
            id: 'languages.' + id,
            label: label,
            owner: 'two-languages',
            standalone: !!cfg.standaloneKeys,
          });
        },
        named = function (s, l) {
          return function () {
            return mt(s, { l: sayName(l) });
          };
        },
        press = function (l, second) {
          return function () {
            choose(l, second);
          };
        };
      if (terms && cfg.termsKey && terms.any())
        add(cfg.termsKey, 'terms', named('Terms in the other language'), function () {
          setTerms(html.dataset.tlTerms === 'off');
        });
      if (languages.length < 2) return;
      languages.forEach(function (l) {
        var k = cfg.keys && cfg.keys[l];
        if (!k) return;
        add(k.toLowerCase(), 'main.' + l, named('Main language: {l}', l), press(l, false));
        add(k.toUpperCase(), 'second.' + l, named('Second language: {l}', l), press(l, true));
      });
      if (cfg.layoutKey)
        add(cfg.layoutKey, 'layout', named('Layout of the two languages'), function () {
          cycle();
        });
      if (!cfg.numbers) return;
      languages.slice(0, 9).forEach(function (l, i) {
        add(String(i + 1), 'main' + (i + 1), named('Main language: {l}', l), press(l, false));
      });
      // ⇧ with a number writes another character on every keyboard: the key itself counts
      document.addEventListener('keydown', function (e) {
        var d = e.shiftKey && /^Digit([1-9])$/.exec(e.code || ''),
          l = d && languages[d[1] - 1];
        if (!l || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || PC.editable(e.target) || PC.modalOpen())
          return;
        if (!K.key('languages.main' + d[1]) || !(K.enabled() || (K.enabled() === null && cfg.standaloneKeys))) return;
        e.preventDefault();
        choose(l, true);
      });
    }

    // ================================================================ the page's text changed
    function forget(g) {
      reset(g);
      g.langs.forEach(function (l) {
        (g.units[l] || []).forEach(function (u) {
          unwrap(u);
          UNIT.delete(u.el);
        });
        g.parts[l].classList.remove('tl-v');
        bare(g.parts[l], 'class');
        delete g.parts[l].dataset.tl;
      });
      g.given.forEach(function (x) {
        x[0].removeAttribute(x[1]);
      });
    }
    // fn changes the text while it stands as it was written (nothing moved, the paragraph's sentences no elements)
    function refresh(section, fn) {
      var s = one(section),
        u = null,
        list = groups.filter(function (g) {
          return s && (s.contains(g.el) || g.el.contains(s));
        });
      for (var e = s; e && !u; e = e.parentElement) u = UNIT.get(e);
      var run = function () {
        if (u) {
          reset(u.g);
          unwrap(u);
          u.g.pairs = {};
          if (fn) fn(s);
          list = [u.g];
        } else if (list.length) {
          list.forEach(forget);
          if (fn) fn(s);
          list.forEach(clearGroup);
        } else {
          groups.forEach(forget);
          if (fn) fn(s);
          groups = readGroups();
          makeBars();
          list = groups;
          if (ready) watchPage();
        }
        if (terms) terms.dress();
        if (ready) lay(list);
      };
      if (ready) change(run, { flash: false });
      else run();
      return api;
    }
    function groupOf(el) {
      return groups.filter(function (x) {
        return (
          x.el === el ||
          x.langs.some(function (l) {
            return x.parts[l].contains(el);
          })
        );
      })[0];
    }

    // ================================================================ what the page gets (README, section 4)
    var api = {
      set: function (o, info) {
        return set(o, info);
      },
      swap: function (info) {
        return state.second ? set({ main: state.second }, info) : false;
      },
      cycle: cycle,
      get: get,
      languages: function () {
        return languages.slice();
      },
      name: langName,
      pair: pair,
      textOf: function (x) {
        var w = locate(x);
        if (!w) return null;
        var s = w.g.el.closest('[id]'),
          role = w.v === w.g.main ? 'main' : w.v === w.g.second ? 'second' : '';
        return {
          lang: w.v,
          key: w.u.key || String(w.u.i),
          section: s ? s.id : '',
          unit: w.u.el,
          sentence: w.from,
          role: role,
          text: w.g.el,
          main: w.g.main || '',
          second: w.g.second || '',
        };
      },
      mates: function (x) {
        var w = locate(x);
        return w ? matesOf(w, w.g) : [];
      },
      // the languages a text shows now: {main, second, how}
      shown: function (el) {
        var g = groupOf(el);
        return g ? { main: g.main || '', second: g.second || '', how: g.how || '' } : null;
      },
      // the paragraphs of a text in a language, in order; the one with a number; the sentence elements of one (make: they are made when there are none yet)
      units: function (el, lang) {
        var g = groupOf(el);
        return g && g.parts[lang || g.main] ? unitsOf(g, lang || g.main).map(elOf) : [];
      },
      unit: function (el, key, lang) {
        var g = groupOf(el),
          l = g && (lang || g.main || g.langs[0]);
        return (
          (g &&
            g.parts[l] &&
            unitsOf(g, l)
              .filter(function (u) {
                return (u.key || String(u.i)) === String(key);
              })
              .map(elOf)[0]) ||
          null
        );
      },
      cuts: function (el, make) {
        var u = UNIT.get(el);
        if (u && make && !u.spans) {
          turn++;
          wrap(u);
        }
        return ((u && u.spans) || []).slice();
      },
      text: function (x) {
        var w = locate(x);
        return w ? textOfUnit(w.u) : '';
      },
      flash: function (x) {
        var w = locate(x);
        if (w) flash(w, w.g);
        return !!w;
      },
      fit: function (el) {
        var list = groups.filter(function (g) {
          return g.how === 'side' && (!el || g.el.contains(el) || el.contains(g.el));
        });
        if (ready && list.length) lay(layoutNow() === shown ? list : groups);
      },
      parts: function (x) {
        var w = locate(x);
        return !w ? [] : away(w.u) ? w.u.spans.slice() : [w.u.el];
      },
      sentences: function (on) {
        if (on === undefined || !!on === wantSentences) return wantSentences;
        wantSentences = !!on;
        if (!ready) return wantSentences;
        change(
          function () {
            lay(groups);
          },
          { flash: false }
        );
        return wantSentences;
      },
      refresh: refresh,
      plain: function (fn) {
        var back = holdFocus(),
          stood = bars.map(function (b) {
            return b.nextSibling;
          });
        flashing.forEach(unflash);
        groups.forEach(forget);
        bars.forEach(function (b) {
          b.remove();
        });
        try {
          return fn();
        } finally {
          bars.forEach(function (b, i) {
            stood[i].before(b);
          });
          groups.forEach(clearGroup);
          if (ready) lay(groups);
          back();
        }
      },
      control: control,
      on: function (name, fn) {
        if (name === 'change') hooks.push(fn);
        return api;
      },
      groups: function () {
        return groups.map(function (g) {
          return { el: g.el, parts: Object.assign({}, g.parts), main: g.main, second: g.second || null, how: g.how };
        });
      },
      pairs: function (el) {
        var of = function (test) {
            return groups.filter(test)[0];
          },
          g =
            of(function (x) {
              return x.langs.some(function (l) {
                return x.parts[l].contains(el);
              });
            }) ||
            of(function (x) {
              return x.el === el || x.el.contains(el) || el.contains(x.el);
            });
        return !g
          ? []
          : pairsOf(g, g.main, g.second).map(function (p) {
              return [p.a.map(elOf), p.b.map(elOf)];
            });
      },
    };

    // ================================================================ start
    groups = readGroups();
    if (!groups.length) console.warn('TwoLanguages: no text with a language in "' + (cfg.scope || 'main') + '"');
    var terms = cfg.inline ? inlineTerms(cfg.inline) : null;
    // the sentences of the second language inside a paragraph are not that paragraph's text (a quote, a question to an AI, a word's sentence)
    var rules = PC.textRules();
    if (rules.skip.indexOf(SUB) < 0) rules.skip = [rules.skip, SUB].filter(Boolean).join(', ');
    makeBars();
    if (cfg.control) control(cfg.control, cfg.controlOptions);
    if (SP) {
      addRows();
      marks();
    } else record();
    addKeys();
    function begin() {
      if (ready) return api;
      set(opening(), { source: 'start' });
      ready = true;
      drawBars();
      watchPage();
      watchWidth();
      return api;
    }
    PC.onLang(function () {
      drawBars();
      if (terms)
        change(
          function () {
            terms.order(false);
          },
          { flash: false }
        );
    });
    PC.keys.onChange(function () {
      setTimeout(drawBars, 0);
    });
    PC.onClear(function () {
      kept = null;
    });
    addEventListener('beforeprint', function () {
      printing = true;
      if (terms) terms.order(true);
    });
    addEventListener('afterprint', function () {
      printing = false;
      if (terms) terms.order(false);
    });
    function watchPage() {
      if (layouts.indexOf('side') < 0) return;
      var kids = new MutationObserver(function (L) {
          groups.forEach(function (g) {
            var hit =
              g.how === 'side' &&
              !g.sib &&
              L.some(function (m) {
                return m.target === g.el;
              });
            if (hit) inRows(g, g.el, g.rows);
          });
        }),
        look = function () {
          kids.disconnect();
          groups.forEach(function (g) {
            if (!g.sib) kids.observe(g.el, { childList: true });
          });
        };
      look();
      watchPage = look; // again when texts came or went
    }
    function watchWidth() {
      if (layouts.indexOf('side') < 0 || !window.ResizeObserver) return;
      var seen = null,
        sizes = new ResizeObserver(function () {
          if (printing || layoutNow() === shown) return;
          var was = Object.assign(get(), {});
          change(
            function () {
              lay(groups);
            },
            { flash: false, resized: true }
          );
          if (SP && SP.isOpen()) SP.refresh();
          emit(was, 'width');
        }),
        watch = function () {
          var el = area();
          if (el === seen) return;
          if (seen) sizes.unobserve(seen);
          sizes.observe((seen = el));
        };
      watch();
      hooks.push(watch);
    }
    api.start = begin;
    return cfg.start === false ? api : begin();
  }

  return { create: create, TEXT: TEXT, VERSION: VERSION, SKIP: SUB, LAYOUTS: LAYOUTS.slice() };
})();
