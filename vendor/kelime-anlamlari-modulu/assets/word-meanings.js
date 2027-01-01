// word-meanings.js - the page part of the word meanings module (kelime-anlamlari-modulu skill). It brings everything of its own: the
// marks in the text (words, technical terms, abbreviations), the word popover (the page core's popover, sayfa-cekirdegi: hover, hover
// with ⌥, double-click, double tap or Enter; Auto, Below, Above), the lists Abbreviations, Terms, Words (the marked entries: ↓ moves one to its off-list, 🗑 Remove removes)
// and Off-list words, Off-list terms (the candidates not shown: ↑ moves one into the list, ≡ or ⌥↑ ⌥↓ reorders, 🗑 Remove removes; Undo), the Words settings tab with its ⓘ topics, and the
// print options, and (cfg.requests) Add Meaning with the Requested list. The host only fills five hooks (README.md "Hooks"): a mount point for the settings tab, Contents headings,
// the segments and their languages, the default triggers, a slot in its print dialog. One global: WordMeanings.
// Never marked: formulas (KaTeX, MathML), code, figure labels (SKIP); the host adds its own places with cfg.skip. Needs PageCore (the
// page core: page.head() brings it).
var WordMeanings = (function () {
  'use strict';
  var KINDS = ['abbr', 'term', 'word'];
  var LIST_NAMES = { abbr: 'Abbreviations', term: 'Terms', word: 'Words' };
  var ALL_NAMES = { word: 'Off-list words', term: 'Off-list terms' }; // the candidates not shown (transfer lists)
  var REQ_NAME = 'Requested'; // the words the reader asked a meaning for (cfg.requests: Add Meaning in the word box)
  // why a request could not get a meaning when the page was made again (the data's "requested"[].why; engine.requested_meanings)
  var REQ_WHY = {
    gone: 'The word is no longer in its paragraph.',
    listed: 'Already in the lists, marked where it first stands.',
    kind: 'Its kind is switched off for this file.',
    engine: 'No AI engine gave a meaning.',
    check: 'The meaning did not pass the check.',
    lang: 'Words of this text language are not marked in this file.',
  };
  var PER_NAMES = { word: 'Words per 1000 words', term: 'Technical terms per 1000 words' };
  var SWITCH_NAMES = { word: 'Words', term: 'Technical terms', abbr: 'Abbreviations' }; // the same names as Bilingual Reader's Settings > Words
  var SKIP =
    '.katex,.katex-display,.katex-mathml,math,mjx-container,code,pre,kbd,samp,svg,figcaption,.fig-label,' +
    'script,style,textarea,input,select,button,.wm,.gl,[data-wm-skip]';
  // an engine's tags (a language code in brackets, with a level after a colon): never shown
  var TRASH =
    '<svg class="wdel-ic" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4.5h11M6.3 4.5V2.8h3.4v1.7M4 4.5l.7 8.7h6.6l.7-8.7M6.7 6.8v4.4M9.3 6.8v4.4"/></svg>';
  var TAGS = /\[[a-z]{2,3}(?::[A-Za-z0-9]+)?\]\s*/g;
  var clean = function (t) {
    return (t || '').replace(TAGS, '').trim();
  };
  var kindOf = function (e) {
    return e && (e.k === 'term' || e.k === 'abbr') ? e.k : 'word';
  };
  var LETTER = /[\p{L}\p{M}]/u;
  var MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  var COARSE = matchMedia('(pointer:coarse)').matches;
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  };

  // A word as a whole word in a text ("Haus" not in "Krankenhaus")
  function hasWord(x, w) {
    var i = x.indexOf(w);
    while (i >= 0) {
      if (!LETTER.test(x[i - 1] || '') && !LETTER.test(x[i + w.length] || '')) return true;
      i = x.indexOf(w, i + 1);
    }
    return false;
  }
  // The explanation languages: "langs", else the one "lang" of a page made before the list
  function langsOf(d) {
    return d ? (Array.isArray(d.langs) && d.langs.length ? d.langs : d.lang ? [d.lang] : []) : [];
  }
  // The kinds the data has switched on: "kinds", else words and terms, and abbreviations when "abbr" is true (pages made before)
  function kindsOf(d) {
    if (!d) return [];
    if (Array.isArray(d.kinds))
      return KINDS.filter(function (k) {
        return d.kinds.indexOf(k) >= 0;
      });
    return KINDS.filter(function (k) {
      return k !== 'abbr' || !!d.abbr;
    });
  }
  // The interface strings: rows [en, tr, de] (word-meanings-text.json; the host gives them as cfg.text or WordMeanings.TEXT)
  function table(rows) {
    var m = {};
    (rows || []).forEach(function (r) {
      m[r[0]] = { tr: r[1], de: r[2] };
    });
    return m;
  }

  function create(cfg) {
    cfg = cfg || {};
    var D = cfg.data || {};
    var I18N = table(cfg.text || WordMeanings.TEXT);
    // The interface language, read at every use: cfg.uiLang(), else cfg.lang, else <html lang>
    var uiLang = function () {
      return ((cfg.uiLang ? cfg.uiLang() : cfg.lang) || document.documentElement.lang || 'en').slice(0, 2);
    };
    var T =
      cfg.t ||
      function (s, o) {
        var l = uiLang(),
          r = (l !== 'en' && I18N[s] && I18N[s][l]) || s;
        if (o)
          r = r.replace(/\{(\w+)\}/g, function (m, k) {
            return k in o ? o[k] : m;
          });
        return r;
      };
    // Reset All Settings… of the settings module (cfg.settings) resets the Words choices; the reader's list edits stay (ui-template §4; Claude L19)
    if (cfg.settings && cfg.settings.resetKeys && !cfg.store)
      cfg.settings.resetKeys(
        [
          'wordPos',
          'wordShow',
          'wordKindsOff',
          'wordLangsOff',
          'wordPrintOff',
          'wordsPer1000:word',
          'wordsPer1000:term',
        ].map(function (k) {
          return 'wm.' + k;
        })
      );
    var store = cfg.store || {
      get: function (k) {
        try {
          return localStorage.getItem('wm.' + k);
        } catch (e) {
          return null;
        }
      },
      set: function (k, v) {
        try {
          if (v === '' || v == null) localStorage.removeItem('wm.' + k);
          else localStorage.setItem('wm.' + k, v);
          return true;
        } catch (e) {
          return false;
        }
      },
    };
    // Hook 4: the triggers the host allows (defaults); double-click "select" leaves the browser's selection (a host that uses
    // double-click itself), "open" opens the box
    var trig = Object.assign(
      { hover: true, alt: true, dblclick: 'open', touch: true, keyboard: true },
      cfg.triggers || {}
    );
    var byId = function (i) {
      return document.getElementById(i);
    };
    // Hook 3: the segments: elOf(key) -> element, keyOf(el) -> key; a segment's language is its lang attribute (or cfg.langOf)
    var hostElOf =
      cfg.elOf ||
      function (k) {
        return document.querySelector('[data-wm-key="' + CSS.escape(k) + '"]');
      };
    // A segment's element and text are looked up once (a long page has hundreds; every list, count and mark needs them)
    var segEl = new Map(),
      segText = new Map(),
      segWords = new Map();
    var elOf = function (k) {
      var e = segEl.get(k);
      if (e && e.isConnected) return e;
      e = hostElOf(k);
      if (e) segEl.set(k, e);
      else segEl.delete(k);
      segText.delete(k);
      segWords.delete(k);
      return e;
    };
    // cfg.partsOf(el) -> [elements]: where a segment's text stands now, for a page that puts parts of it into another segment (a translation under each sentence);
    // cfg.foreign: a selector of such parts, no text of the segment they stand in
    var partsOf = function (p) {
      var L = cfg.partsOf && cfg.partsOf(p);
      return L && L.length ? L : [p];
    };
    var textOf = function (k) {
      var p = elOf(k);
      if (!p) return '';
      var t = segText.get(k);
      if (t == null) {
        t = partsOf(p)
          .map(function (e) {
            return window.PageCore.readText(e);
          })
          .join(' ');
        segText.set(k, t);
      } // a formula once, without buttons and the page's own marks (PageCore.textRules)
      return t;
    };
    var keyOf =
      cfg.keyOf ||
      function (el) {
        var s = el && el.closest('[data-wm-key]');
        return s ? s.dataset.wmKey : null;
      };
    var langAt =
      cfg.langOf ||
      function (el) {
        var l = el && el.closest('[lang]');
        return l ? l.lang : D.src || '';
      };
    var skip = SKIP + (cfg.skip ? ',' + cfg.skip : '');
    // A segment's words (the base of the numbers per 1000 words): the words a reader reads in it, not the places never marked
    // (formulas with their MathML and TeX, code, figure labels: skip) and not a segment inside it (a task box, a part in another
    // language: counted under its own key); a left-out place stands for a space. segs: the elements of every segment
    var cskip = skip
      .split(',')
      .filter(function (s) {
        return s !== '.wm' && s !== '.gl';
      })
      .join(',');
    var wordsOf = function (k, segs) {
      var p = elOf(k);
      if (!p) return 0;
      var n = segWords.get(k);
      if (n != null) return n;
      var buf = [],
        from = partsOf(p),
        t;
      from.forEach(function (root) {
        buf.push(' ');
        var tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
          acceptNode: function (x) {
            if (x.nodeType === 3) return NodeFilter.FILTER_ACCEPT;
            if (segs.has(x) || x.matches(cskip) || (cfg.foreign && x.matches(cfg.foreign))) {
              buf.push(' ');
              return NodeFilter.FILTER_REJECT;
            }
            return NodeFilter.FILTER_SKIP;
          },
        });
        while ((t = tw.nextNode())) buf.push(t.nodeValue);
      });
      n = (buf.join('').match(/[\p{L}\p{N}]+/gu) || []).length;
      segWords.set(k, n);
      return n;
    };
    var scope = cfg.scope || 'main';
    var note =
      cfg.note ||
      function (t) {
        window.PageCore.notify(t, { lang: uiLang() });
      }; // the page core's notice, or the host's own
    var wm = {
      data: D,
      T: T,
      store: store,
      langs: function () {
        return langsOf(D);
      },
    };

    // ---- the reader's choices (the Words tab) ---------------------------------------------------------------------------------
    var list = function (k) {
      var v = store.get(k);
      return v == null || v === '' ? null : v.split(',').filter(Boolean);
    };
    // The kinds shown: the data's kinds the reader has not switched off on the Words tab
    wm.kinds = function () {
      var off = list('wordKindsOff') || [];
      return kindsOf(D).filter(function (k) {
        return off.indexOf(k) < 0;
      });
    };
    // The text languages the data marks (text_langs, else every segment's language) and those the reader shows
    wm.textLangs = function () {
      if (Array.isArray(D.text_langs) && D.text_langs.length) return D.text_langs.slice();
      var c = cache();
      if (c.tl) return c.tl.slice();
      var s = {};
      Object.keys(D.items || {}).forEach(function (k) {
        var p = elOf(k);
        if (p) s[langAt(p)] = 1;
      });
      return (c.tl = Object.keys(s)).slice();
    };
    wm.shownLangs = function () {
      var c = cache();
      if (c.sl) return c.sl;
      var off = list('wordLangsOff') || [];
      return (c.sl = wm.textLangs().filter(function (l) {
        return off.indexOf(l) < 0;
      }));
    };
    // The triggers the host allows (hook 4): hover, alt (hover with ⌥), dblclick (only when double-click opens the box)
    var allowed = function () {
      return [
        trig.hover && 'hover',
        trig.alt && 'alt',
        (trig.dblclick === 'open' || trig.dblclick === true) && 'dblclick',
      ].filter(Boolean);
    };
    wm.triggers = allowed;
    // Show meaning: hover (default), alt (hover with ⌥ / Alt held) or dblclick; the reader's choice before the page's (data "show")
    wm.show = function () {
      var ok = function (v) {
          return allowed().indexOf(v) >= 0;
        },
        u = store.get('wordShow'),
        v = D && D.show,
        a = allowed();
      return ok(u) ? u : ok(v) ? v : a[0] || 'hover';
    };
    wm.pos = function () {
      var ok = function (v) {
          return v === 'auto' || v === 'below' || v === 'above' || v === 'right';
        },
        u = store.get('wordPos'),
        v = D && D.pos;
      return ok(u) ? u : ok(v) ? v : 'auto';
    };
    // The marked lists that go into print and PDF (the print options; default all)
    wm.printKinds = function () {
      if (PRW)
        return wm.kinds().filter(function (k) {
          return PRW.isOn('words-wl-' + k);
        });
      var off = list('wordPrintOff') || [];
      return wm.kinds().filter(function (k) {
        return off.indexOf(k) < 0;
      });
    };

    // ---- the entries ------------------------------------------------------------------------------------------------------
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
    // The entry of a word in the segment el stands in: by the word, by its dictionary form, or by the start of either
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
          return e.w.toLowerCase() === x;
        }) ||
        l.find(function (e) {
          return (e.l || '').toLowerCase().replace(/^(der|die|das) /, '') === x;
        }) ||
        l.find(function (e) {
          return e.w.toLowerCase().indexOf(x) === 0 || x.indexOf(e.w.toLowerCase()) === 0;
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

    // ---- marking ----------------------------------------------------------------------------------------------------------
    // A shown entry is marked (.wm) at every place its word stands in: first as recorded, the first whole-word match in its own segment, then everywhere else in
    // the segments of its language, the word as it stands or one of its other spellings on the page ("f", found when the page is made; an abbreviation as it is
    // written). What is recorded in a segment comes before the match of an entry recorded elsewhere. Every mark has a dotted line; the first one of an entry in a
    // section is bold too (.wm1; ui-template.md §10.8). Never in the SKIP places, nor (elsewhere than recorded) in a link or a control
    var NEAR = /[\p{L}\p{M}\p{N}]/u;
    var RX = function (t) {
        return t.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&').replace(/\s+/g, '\\s+');
      },
      flat1 = function (t) {
        return t.replace(/\s+/g, ' ');
      };
    function spellings(e) {
      return [e.w].concat(kindOf(e) !== 'abbr' && Array.isArray(e.f) ? e.f : []);
    }
    // the one matcher of words in a text (the marks, wm.entry, the places of a list's row in print): of a list [{id, e}] in one language; find(text) -> [[index,
    // spelling, x]], the longest first; a spelling of two entries belongs to the one written so, else to none
    function matcher(L) {
      var own = new Map(),
        by = new Map();
      L.forEach(function (x) {
        own.set(x.e.w, own.has(x.e.w) ? null : x);
      });
      L.forEach(function (x) {
        spellings(x.e)
          .slice(1)
          .forEach(function (f) {
            by.set(f, by.has(f) ? null : x);
          });
      });
      own.forEach(function (x, w) {
        by.set(w, x);
      });
      var ws = Array.from(by.keys())
        .filter(function (w) {
          return by.get(w);
        })
        .sort(function (a, b) {
          return b.length - a.length;
        });
      if (!ws.length) return null;
      // the word's edges are looked at outside the expression: one with \p{L} takes long to compile, and there is one a segment (174 ms at the first opening of a page with 1000 marks, without it 10)
      var re = new RegExp(ws.map(RX).join('|'), 'g'),
        edge = function (t, a, z) {
          return (
            !NEAR.test(t[a - 1] || '') &&
            !NEAR.test(t[z] || '') &&
            !(/[-‑]/.test(t[a - 1] || '') && LETTER.test(t[a - 2] || '')) &&
            !(/[-‑]/.test(t[z] || '') && LETTER.test(t[z + 1] || ''))
          );
        };
      return {
        find: function (t) {
          var out = [],
            m;
          re.lastIndex = 0;
          while ((m = re.exec(t))) {
            var a = m.index,
              w = m[0];
            if (!edge(t, a, a + w.length))
              w = ws.filter(function (x) {
                return x.length < w.length && t.startsWith(x, a) && edge(t, a, a + x.length);
              })[0];
            if (w) {
              out.push([a, w, by.get(flat1(w))]);
              re.lastIndex = a + w.length;
            } else re.lastIndex = a + 1;
          }
          return out;
        },
        of: function (w) {
          return by.get(w) || null;
        },
      };
    }
    // the segments of the page: {el, k: its key, lang}, in document order, not those in the module's own lists
    function segments() {
      return [].filter
        .call(document.querySelectorAll(segment), function (el) {
          return el.closest(scope) && !el.closest('.wpan');
        })
        .map(function (el) {
          return { el: el, k: keyOf(el), lang: langAt(el) };
        });
    }
    var short = function (l) {
      return String(l || '').slice(0, 2);
    };
    function byLang(L) {
      var o = {};
      L.forEach(function (x) {
        var l = short(segLang(x.k) || D.src);
        (o[l] = o[l] || []).push(x);
      });
      Object.keys(o).forEach(function (l) {
        o[l] = matcher(o[l]);
      });
      return o;
    }
    function shownAll() {
      var L = [];
      wm.kinds().forEach(function (kd) {
        L = L.concat(shown(kd));
      });
      return L;
    }
    // the matchers of the shown entries, one a language
    function known() {
      var c = cache();
      return (
        c.known ||
        (c.known = byLang(
          shownAll().filter(function (x) {
            return langShown(segLang(x.k));
          })
        ))
      );
    }
    var BLANK = document.createElement('span');
    BLANK.className = 'wm';
    BLANK.tabIndex = -1;
    BLANK.setAttribute('role', 'button');
    BLANK.setAttribute('aria-haspopup', 'dialog');
    function wrap(t, i, w, id, e) {
      // the text node cut in three, the middle in a mark
      var n = i ? t.splitText(i) : t;
      if (n.length > w.length) n.splitText(w.length);
      var sp = BLANK.cloneNode(false);
      sp.setAttribute('data-w', flat1(w));
      sp.setAttribute('data-k', kindOf(e));
      sp.setAttribute('data-id', id);
      n.parentNode.replaceChild(sp, n);
      sp.appendChild(n);
      return sp;
    }
    wm.mark = function () {
      if (settled === null) {
        settled = false;
        settled = settleRequests();
      } // requests the new page has filled
      fresh = false;
      if (!D || !D.items) return 0;
      var n = 0,
        by = {},
        local = {};
      shownAll().forEach(function (x) {
        (by[x.k] = by[x.k] || []).push(x);
      });
      Object.keys(by).forEach(function (k) {
        var p = elOf(k);
        if (!p || !langShown(langAt(p))) return;
        var sl = langAt(p);
        by[k].forEach(function (y) {
          var e = y.e;
          if (e.s) return; // it stands in a text a script writes (its own sentence): a mark there would be written over, or break that script's text
          partsOf(p).some(function (root) {
            var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT),
              t;
            while ((t = tw.nextNode())) {
              if (t.parentElement.closest(skip)) continue;
              if (root.contains(t.parentElement.closest('[lang]')) && langAt(t.parentElement) !== sl) continue; // a part in another language
              var x = t.textContent,
                i = x.indexOf(e.w);
              while (i >= 0 && (LETTER.test(x[i - 1] || '') || LETTER.test(x[i + e.w.length] || '')))
                i = x.indexOf(e.w, i + 1);
              if (i < 0) continue;
              wrap(t, i, e.w, y.id, e);
              n++;
              return true;
            }
            return false;
          });
        });
        local[k] = matcher(
          by[k].filter(function (y) {
            return !y.e.s;
          })
        );
      });
      var M = known();
      segments().forEach(function (g) {
        // a text a script writes is left alone: a read-out (output, aria-live), a segment with a request of its own sentence
        if (
          g.el.closest('output,[aria-live]') ||
          ((D.items || {})[g.k] || []).some(function (e) {
            return e && e.s;
          })
        )
          return;
        var here = local[g.k],
          all = M[short(g.lang)];
        if ((!here && !all) || !langShown(g.lang)) return;
        var tw = document.createTreeWalker(g.el, NodeFilter.SHOW_TEXT),
          t,
          T_ = [];
        while ((t = tw.nextNode())) if (t.length > 1) T_.push(t);
        T_.forEach(function (t) {
          var hit = here ? here.find(t.nodeValue) : [];
          if (all)
            all.find(t.nodeValue).forEach(function (h) {
              if (
                !hit.some(function (o) {
                  return h[0] < o[0] + o[1].length && o[0] < h[0] + h[1].length;
                })
              )
                hit.push(h);
            });
          if (!hit.length) return;
          var q = t.parentElement;
          if (q.closest(segment) !== g.el || q.closest(NOMARK) || langAt(q) !== g.lang) return;
          hit
            .sort(function (a, b) {
              return b[0] - a[0];
            })
            .forEach(function (h) {
              wrap(t, h[0], h[1], h[2].id, h[2].e);
              n++;
            }); // from the end: the node before keeps its place
        });
      });
      firsts();
      return n;
    };
    // the section a place is in, for the bold mark: cfg.section (a selector, or a function: element -> anything that names it), else what stands under one heading
    // of the page's main level (h2, else h1)
    function firsts() {
      var A = [].slice.call(document.querySelectorAll(scope + ' .wm')).filter(function (m) {
          return !m.closest('.wpan');
        }),
        H = [],
        sec = 0,
        seen = null,
        last = null,
        segs = new Set(),
        stop = null;
      if (!cfg.section) {
        H = [].slice.call(document.querySelectorAll(scope + ' h2'));
        if (!H.length) H = [].slice.call(document.querySelectorAll(scope + ' h1'));
      }
      A.forEach(function (m) {
        var s;
        if (cfg.section) s = typeof cfg.section === 'function' ? cfg.section(m) : m.closest(cfg.section);
        else {
          while (sec < H.length && (H[sec].contains(m) || H[sec].compareDocumentPosition(m) & 4)) sec++;
          s = sec;
        }
        if (!seen || s !== last) {
          seen = new Set();
          last = s;
          stop = {};
        }
        var first = !seen.has(m.dataset.id);
        seen.add(m.dataset.id);
        m.classList.toggle('wm1', first);
        m._sec = stop;
        // one Tab stop per segment with a bold mark; ← → go on through the marks of the section (roving tabindex): a page is not a Tab path through every occurrence
        var g = m.closest(segment);
        m.tabIndex = first && !segs.has(g) ? (segs.add(g), 0) : -1;
      });
    }
    document.addEventListener(
      'keydown',
      function (e) {
        if ((e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey)
          return;
        var m = e.target && e.target.closest && e.target.closest(scope + ' .wm');
        if (!m || !m._sec) return;
        var all = [].filter.call(document.querySelectorAll(scope + ' .wm'), function (x) {
            return x._sec === m._sec && x.offsetParent !== null;
          }),
          nx = all[all.indexOf(m) + (e.key === 'ArrowRight' ? 1 : -1)];
        if (!nx) return;
        var g = m.closest(segment);
        if (nx.closest(segment) === g) {
          m.tabIndex = -1;
          nx.tabIndex = 0;
        } // Tab comes back to the word the reader left
        e.preventDefault();
        e.stopPropagation();
        nx.focus();
      },
      true
    );
    wm.unmark = function () {
      var P = new Set();
      document.querySelectorAll(scope + ' .wm').forEach(function (m) {
        var p = m.parentNode;
        while (m.firstChild) p.insertBefore(m.firstChild, m);
        p.removeChild(m);
        P.add(p);
      });
      P.forEach(function (p) {
        p.normalize();
      });
    };
    // A marked word (.wm) opens with its own entry: the whole term, also when it has several words or breaks over two lines
    wm.wordOf = function (m) {
      var n = m && m.firstChild;
      return n && n.nodeType === 3 ? { w: m.dataset.w || n.textContent, node: n, lang: langAt(m), i: 0 } : null;
    };

    // ---- the word box -------------------------------------------------------------------------------------------------------
    // cfg.actions: the host's buttons at the box's foot [{id, label, onClick(current)}] (Bilingual Reader: Add to Word Cards)
    var PP = null,
      uid = 'wm' + Math.random().toString(36).slice(2, 7),
      opening = null,
      openingAt = null;
    var part = function (c) {
      var b = wm.box();
      return b.querySelector('.wpop-' + c);
    };
    wm.part = part; // the popover's parts: 'w' word, 'm' meanings, 'o' explanation, 's' sentence, 't' translation, 'x' examples, 'close'
    wm.box = function () {
      if (PP) return PP.el;
      var d = document.createElement('div');
      d.innerHTML = WordMeanings.boxHTML(cfg.actions || [], T, uid);
      var b = d.firstChild;
      PP = window.PageCore.popover({
        el: b,
        role: 'dialog',
        place: wm.pos,
        sheet: sheet,
        mode: wm.show,
        canHover: function () {
          return !!(D && D.items) && (!cfg.canHover || cfg.canHover());
        },
        hoverTarget: function (t) {
          return t && t.closest ? t.closest(cfg.hoverScope || scope + ' .wm') : null;
        },
        keyTarget: function (t) {
          return t && t.closest ? t.closest(scope + ' .wm') : null;
        },
        keyboard: trig.keyboard ? 'activate' : false,
        touch: !!trig.touch,
        dblclick: trig.dblclick === 'open' || trig.dblclick === true,
        open: triggered,
      });
      (cfg.actions || []).forEach(function (a) {
        var e = b.querySelector('[data-act="' + a.id + '"]');
        if (!e) return;
        if (a.onClick)
          e.addEventListener('click', function () {
            a.onClick(wm.current);
          });
        if (a.title) e.title = T(a.title);
      });
      syncActs();
      b.querySelector('.wpop-close').addEventListener('click', function () {
        wm.close('close');
      });
      var In = b.querySelector('.wpin'),
        scr = function () {
          b.toggleAttribute('data-scroll', In.scrollHeight > In.clientHeight + 1);
        }; // the box scrolls: room for × above the scroll bar
      if (window.ResizeObserver) {
        var ro = new ResizeObserver(scr);
        ro.observe(In);
        [].forEach.call(In.children, function (c) {
          ro.observe(c);
        });
      }
      return b;
    };
    function triggered(how, target, x, y) {
      var b = how === 'dblclick' || how === 'touch' ? control(target) : null,
        p = b && pressed(b),
        wd = p ? p.w : undefined;
      if (b && !p) return false;
      opening = how;
      openingAt = target;
      try {
        if (!wm.open(x, y, target, how === 'hover' || how === 'alt', how === 'key' ? wm.wordOf(target) : wd))
          return false;
      } finally {
        opening = null;
        openingAt = null;
      }
      if (b) tellPage(b, how, x, y, p);
      return true;
    }
    // The box's buttons for the word shown (an action's when(current): shown only while true, e.g. Add to Word Cards only for a word
    // with a meaning; state(current) -> {disabled, label}: e.g. Meaning Requested); the button row goes when none is shown
    var syncActs = function () {
      if (!PP) return;
      var b = PP.el,
        any = false;
      (cfg.actions || []).forEach(function (a) {
        var e = b.querySelector('[data-act="' + a.id + '"]');
        if (!e) return;
        var on = !a.when || !!a.when(wm.current),
          st = on && a.state ? a.state(wm.current) || {} : {};
        e.hidden = !on;
        e.disabled = !!st.disabled;
        e.textContent = T(st.label || a.label);
        if (on) any = true;
        noteOf(a, e, on && !st.disabled);
      });
      var lv = b.querySelector('.wpin > .lv');
      if (lv) lv.hidden = !any;
    };
    // an action's note: what the button does, small under it and always seen (a tooltip is not, on touch), its description for a screen reader; not while the button is off
    function noteOf(a, e, on) {
      if (!a.note) return;
      var id = a.id + '-n',
        n = e.parentNode.querySelector('[data-note="' + a.id + '"]');
      if (!n) {
        n = document.createElement('p');
        n.className = 'wact-n';
        n.id = id;
        n.dataset.note = a.id;
        e.after(n);
      }
      n.textContent = T(a.note);
      n.hidden = !on;
      if (on) e.setAttribute('aria-describedby', id);
      else e.removeAttribute('aria-describedby');
    }
    // whether the word shown has a meaning: its entry, or meanings the host gave without one (a gloss)
    wm.hasMeaning = function (c) {
      c = c || wm.current;
      return !!(c && (c.entry || c.meaning));
    };
    // wm.addAction({id, label, title?, onClick(current), when(current)?, state(current)?}): another module adds its button to the box (the actions hook; the word
    // cards module adds Add to Word Cards this way, so the button is there only when that module is on the page). A box the host
    // wrote at build time gets the button in its foot; a box made later gets it with the others
    wm.addAction = function (a) {
      if (
        !a ||
        !a.id ||
        (cfg.actions || []).some(function (x) {
          return x.id === a.id;
        })
      )
        return wm;
      (cfg.actions = cfg.actions || []).push(a);
      if (!PP) return wm;
      var b = PP.el,
        bt = b.querySelector('[data-act="' + a.id + '"]');
      if (!bt) {
        var lv = b.querySelector('.lv');
        if (!lv) {
          lv = document.createElement('div');
          lv.className = 'lv';
          (b.querySelector('.wpin') || b).appendChild(lv);
        }
        bt = document.createElement('button');
        bt.id = a.id;
        bt.type = 'button';
        bt.dataset.act = a.id;
        bt.textContent = T(a.label);
        if (a.title) bt.title = T(a.title);
        lv.appendChild(bt);
      }
      if (a.onClick)
        bt.addEventListener('click', function () {
          a.onClick(wm.current);
        });
      syncActs();
      return wm;
    };
    var sheet = function () {
      return COARSE || matchMedia('(max-width:600px)').matches;
    }; // a bottom sheet on a phone
    // ---- the card: one entry as the lists and the word box show it (ui-template.md 10.5, 10.8) ---------------------------------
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
    // Word box position (ui-template.md 10.8): Auto puts the box right under the sentence being read (above it when there is no
    // room), 8 px away, so the sentence stays readable; a sentence taller than a third of the window, Below the Word and Above the
    // Word use the word's line. No room on the chosen side: the other side. The notch points at the word; a phone: bottom sheet
    var anchor = function (x, y, unit, wd) {
      var L = null,
        W = null;
      try {
        var t = wd.node.textContent,
          i = wd.i != null && t.substr(wd.i, wd.w.length) === wd.w ? wd.i : t.indexOf(wd.w);
        if (i >= 0) {
          var r = document.createRange();
          r.setStart(wd.node, i);
          r.setEnd(wd.node, i + wd.w.length);
          var rs = [].slice.call(r.getClientRects());
          L =
            rs.find(function (b) {
              return y >= b.top - 2 && y <= b.bottom + 2;
            }) ||
            rs[0] ||
            null;
          W = L && r.getBoundingClientRect(); // the whole word, also when it breaks over two lines
        }
      } catch (e) {}
      if (!L) {
        var lh = parseFloat(getComputedStyle(unit).lineHeight) || 24;
        L = { top: y - lh / 2, bottom: y + lh / 2 };
      }
      // Right: in the free space right of the text column (in a side-by-side layout the column of the word's language), at the word's line
      var col = (unit.closest && unit.closest(scope)) || unit,
        cr = col.getBoundingClientRect(),
        cx = cr.right - (parseFloat(getComputedStyle(col).paddingRight) || 0);
      // the free space ends where the next column begins (side by side: the other language's column at this height; the review's M2):
      // the box never covers the translation; without room there, Auto
      var lim = 0;
      var kind = function (e) {
        return e.tagName + '.' + (e.classList[0] || '');
      }; // a column of the same kind (side by side: the other language's .v)
      if (col.parentElement)
        [].forEach.call(col.parentElement.children, function (sb) {
          var cs = getComputedStyle(sb);
          if (
            sb === col ||
            kind(sb) !== kind(col) ||
            /^(fixed|absolute|sticky)$/.test(cs.position) ||
            cs.visibility === 'hidden'
          )
            return;
          var b = sb.getBoundingClientRect();
          if (
            b.width &&
            b.height &&
            b.left >= cr.right - 1 &&
            b.top < L.bottom &&
            b.bottom > L.top &&
            (!lim || b.left < lim)
          )
            lim = b.left;
        });
      return {
        x: x,
        y: y,
        line: L,
        word: W,
        block: unit.getBoundingClientRect(),
        right: { left: cx, right: cx, top: L.top, bottom: L.bottom, limit: lim || undefined },
      };
    };
    // the anchor as a function: the page core places the box again when the window is resized, then at the word's line as it is now
    // (centred on the word; the pointer's x was where the word stood before)
    var anchorOf = function (x, y, unit, wd) {
      var first = true;
      return function () {
        var a = anchor(x, y, unit, wd);
        if (first) first = false;
        else if (a.line && a.line.left !== undefined) a.x = (a.line.left + a.line.right) / 2;
        return a;
      };
    };
    // a promise of the box's last placing (the page core places it asynchronously; a host or a test that measures the box waits for it)
    wm.placed = function () {
      return PP ? PP.placed() : Promise.resolve();
    };
    // the box placed for a word (an open box: at once; hosts that open it themselves call wm.present)
    wm.place = function (pop, x, y, unit, wd) {
      wm.box();
      PP.place(anchorOf(x, y, unit, wd));
    };
    // the filled box opened at a word: x, y the pointer (or the word's middle), unit its sentence, wd the word {w, node, i}, hov: opened by
    // hovering; trigger: what gets the focus back on closing (default the unit; opened by a key, the marked word)
    wm.present = function (x, y, unit, wd, hov, trigger) {
      wm.box();
      var how = opening || (hov ? 'hover' : 'click');
      PP.el.setAttribute('lang', uiLang()); // the interface language (its texts), each language part keeps its own
      if (wm.current) {
        wm.current.unit = unit;
        wm.current.key = wm.current.info.key || placeKey(unit);
        syncActs();
      } // the word's segment (Add Meaning needs it)
      PP.show(how === 'key' && openingAt ? openingAt : trigger || unit, anchorOf(x, y, unit, wd), how);
      return true;
    };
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
    // Any word of a segment (cfg.requests): the word at a point, for a word that is not marked. -> {w, node, i, lang} or null: the text's caret there
    // widened to the word (Intl.Segmenter in the text's language), and the point on the word (a caret beside a line snaps to its last word)
    // Under an invisible part of a formula (KaTeX's struts reach over the lines beside it and take the pointer) it is the word drawn at the point
    wm.wordAt = function (x, y) {
      var n = null,
        o = 0,
        c,
        w = null;
      if (document.caretPositionFromPoint) {
        c = document.caretPositionFromPoint(x, y);
        if (c) {
          n = c.offsetNode;
          o = c.offset;
        }
      } else if (document.caretRangeFromPoint) {
        c = document.caretRangeFromPoint(x, y);
        if (c) {
          n = c.startContainer;
          o = c.startOffset;
        }
      }
      if (n && n.nodeType === 3 && n.parentElement)
        w = wordsIn(n).filter(function (g) {
          return o >= g.i && o <= g.i + g.w.length;
        })[0];
      if (w && drawnAt(n, w.i, w.i + w.w.length, x, y, 6))
        return Object.assign(w, { node: n, lang: langAt(n.parentElement) });
      return wordUnder(x, y);
    };
    // the word of an element drawn at a point, not one of a formula or code. For a button: the browser may give no text caret in it
    function wordDrawn(el, x, y) {
      var tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT),
        t;
      while ((t = tw.nextNode())) {
        var q = t.parentElement.closest(cskip);
        if (!t.nodeValue.trim() || (q && q !== el && el.contains(q)) || !drawnAt(t, 0, t.nodeValue.length, x, y, 2))
          continue;
        var w = wordsIn(t).filter(function (g) {
          return drawnAt(t, g.i, g.i + g.w.length, x, y, 2);
        })[0];
        if (w) return Object.assign(w, { node: t, lang: langAt(t.parentElement) });
      }
      return null;
    }
    // ---- a control whose text is the page's: a button that is a segment (data-wm-key: an answer of a quiz) and the line of an explanation (summary). It does its own work at every click, and
    // a double-click or double tap on a word in it opens the box. Then it gets the event 'word-box-open' (it bubbles; detail {word, lang, key, pointer: 'mouse' | 'touch'}): the page takes back
    // what the clicks did; an explanation is put back here. Any other button is none of ours
    function control(t) {
      var b = t && t.closest ? t.closest('a,label,input,select,textarea,button,summary') : null;
      return b &&
        (b.localName === 'summary' ? !b.matches(cskip) : b.localName === 'button' && b.matches(segment)) &&
        !b.parentElement.closest(NOWORD)
        ? b
        : null;
    }
    // both presses were on this control (two answers one after the other are two choices); the word as it stood at the first one: the click between them may move the text (a ✓ in front)
    var presses = [],
      tapped = false;
    document.addEventListener(
      'pointerdown',
      function (e) {
        tapped = false;
        var b = trig.dblclick === 'open' || trig.dblclick === true || trig.touch ? control(e.target) : null;
        presses = presses.slice(-1).concat({
          b: b,
          w: b && wordDrawn(b, e.clientX, e.clientY),
          open: !!b && b.parentElement.open,
          touch: e.pointerType === 'touch',
        });
      },
      true
    );
    function pressed(b) {
      var p = presses[0],
        q = presses[1];
      presses = [];
      return q && p.w && p.b === b && q.b === b && b.contains(p.w.node) ? p : null; // the last: the page did not draw the control anew
    }
    // the page core opens nothing at a double-click while several words are marked, because it may have drawn them. A button whose text cannot be marked leaves those marked before in other text
    if (trig.dblclick === 'open' || trig.dblclick === true)
      document.addEventListener('dblclick', function (e) {
        var b = control(e.target),
          s = getSelection();
        if (!b || !PP || !presses[1] || presses[1].touch || (s.rangeCount && s.getRangeAt(0).intersectsNode(b))) return;
        triggered('dblclick', e.target, e.clientX, e.clientY);
      });
    // a finger's second click has not come yet and must not (it would answer again): the end of the touch is ours. The box is placed again, the page may have moved the text back
    document.addEventListener(
      'touchend',
      function (e) {
        if (tapped && e.cancelable) e.preventDefault();
        tapped = false;
      },
      { capture: true, passive: false }
    );
    function tellPage(b, how, x, y, p) {
      tapped = how === 'touch';
      if (b.localName === 'summary' && b.parentElement.open !== p.open) b.parentElement.open = p.open; // as it was before the first click
      b.dispatchEvent(
        new CustomEvent('word-box-open', {
          bubbles: true,
          detail: {
            word: wm.current.word,
            lang: p.w.lang || '',
            key: wm.current.key,
            pointer: how === 'touch' ? 'touch' : 'mouse',
          },
        })
      );
      if (PP.isOpen()) wm.place(PP.el, x, y, b, p.w);
    }
    function wordsIn(n) {
      // the words of a text node: [{w, i}] (Intl.Segmenter in the text's language)
      var t = n.nodeValue,
        out = [],
        m,
        L = /[\p{L}\p{M}\p{N}'’-]+/gu;
      try {
        if (window.Intl && Intl.Segmenter) {
          for (var g of new Intl.Segmenter(langAt(n.parentElement) || undefined, { granularity: 'word' }).segment(t))
            if (g.isWordLike) out.push({ w: g.segment, i: g.index });
          return out.filter(letter);
        }
      } catch (e) {
        out = [];
      }
      while ((m = L.exec(t))) out.push({ w: m[0], i: m.index });
      return out.filter(letter);
    }
    function letter(g) {
      return /\p{L}/u.test(g.w);
    }
    function drawnAt(n, a, z, x, y, d) {
      var r = document.createRange();
      r.setStart(n, a);
      r.setEnd(n, z);
      return [].some.call(r.getClientRects(), function (q) {
        return q.width > 0 && x >= q.left - d && x <= q.right + d && y >= q.top - d && y <= q.bottom + d;
      });
    }
    function wordUnder(x, y) {
      var L = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [],
        k = L[0] && L[0].closest('.katex'),
        t;
      if (!k) return null;
      var tw = document.createTreeWalker(k.querySelector('.katex-html') || k, NodeFilter.SHOW_TEXT);
      while ((t = tw.nextNode()))
        if (/[^\s\u200b]/.test(t.nodeValue) && drawnAt(t, 0, t.nodeValue.length, x, y, 0)) return null; // the formula itself is drawn here
      for (var i = 0; i < L.length; i++)
        if (!L[i].closest('.katex'))
          for (t = L[i].firstChild; t; t = t.nextSibling) {
            if (t.nodeType !== 3 || !t.nodeValue.trim() || !drawnAt(t, 0, t.nodeValue.length, x, y, 0)) continue;
            var w = wordsIn(t).filter(function (g) {
              return drawnAt(t, g.i, g.i + g.w.length, x, y, 0);
            })[0];
            if (w) return Object.assign(w, { node: t, lang: langAt(L[i]) });
          }
      return null;
    }
    // the segment element a word at this place belongs to, or null: not in a control, the page's furniture, a formula or code
    var segment = cfg.segment || '[data-wm-key]',
      CAPTION = 'figcaption,.fig-label',
      NOWORD =
        'a,label,summary,[contenteditable="true"],.wpop,.wpan,' +
        (window.PageCore.FURNITURE || 'button') +
        ',' +
        cskip
          .split(',')
          .filter(function (s) {
            return CAPTION.split(',').indexOf(s) < 0;
          })
          .join(',');
    var NOMARK = NOWORD + ',' + skip;
    // a caption is no segment (nothing is marked in it), but its words are read: a double-click opens them too
    function wordHost(t) {
      var h = control(t) || (t && t.closest && !t.closest(NOWORD) ? t.closest(segment) || t.closest(CAPTION) : null);
      return h && h.closest(scope) ? h : null;
    }
    // the key of a place that is no segment: ~ and the nearest id around it
    function placeKey(el) {
      var k = keyOf(el);
      if (k) return k;
      var i = el && el.closest && el.closest('[id]');
      return '~' + (i && i.closest(scope) ? i.id : '');
    }
    // The module's opener: a marked word with its entry; with cfg.requests any other word too, its meanings from the host (cfg.gloss) or none (Add Meaning)
    wm.openWord = function (x, y, target, hov, wd) {
      if (target && target.closest && target.closest(scope + ' .wm')) return wm.openMarked(x, y, target, hov, wd);
      // on purpose only (a double-click, a double tap, the host): resting the pointer and ⌥ open marked words alone, whatever Show meaning says
      var host = !hov && (reqOn || control(target)) ? wordHost(target) : null;
      if (!host || (cfg.canOpen && !cfg.canOpen(target))) return false;
      var w = wd || wm.wordAt(x, y);
      if (!w || (!reqOn && !wm.entry(w.w, host))) return false; // without requests a word in a control (nothing is marked there) opens only with a meaning
      var p = w.node.parentElement,
        m = p.closest('.wm');
      if (m) return wm.openMarked(x, y, m, hov);
      var unit = p.closest('.s[data-s]') || host,
        st = sentAt(unit, w.w, p, w);
      wm.fill({
        word: w.w,
        wordLang: w.lang,
        entry: wm.entry(w.w, host),
        plain: cfg.gloss ? cfg.gloss(w, unit) || '' : '',
        sentence: st[0],
        translation: clean(st[1]),
        translationLang: st[2],
      });
      return wm.present(x, y, unit, w, hov, unit);
    };
    // The opener of a marked word (its entry)
    wm.openMarked = function (x, y, target, hov, wd) {
      if (cfg.canOpen && !cfg.canOpen(target)) return false;
      var m = target.closest && target.closest('.wm');
      if (!m || !m.closest(scope)) return false;
      var w = wd || wm.wordOf(m);
      if (!w) return false;
      var e = markEntry(m) || wm.entry(w.w, m),
        unit = m.closest('.s[data-s]') || m.closest(segment) || m.parentElement;
      var st = sentAt(unit, w.w, m.parentElement, w);
      wm.fill({
        word: w.w,
        wordLang: w.lang,
        entry: e,
        sentence: st[0],
        translation: clean(st[1]),
        translationLang: st[2],
      });
      return wm.present(x, y, unit, w, hov, m);
    };
    // a word at a place the page cannot reach itself (an answer of the AI in its sandboxed frame): q {word, lang, text: the paragraph (its sentence is cut
    // here, as everywhere) or sentence, key ("~…"), el: the element on the page, line: the word's rectangle in the window}
    wm.openAt = function (q) {
      if (!q || !q.word || (cfg.canOpen && !cfg.canOpen(q.el))) return false;
      var s = q.sentence || sentIn(String(q.text || ''), q.word, q.lang),
        e = ownEntry(q.word, s);
      if (!e && !reqOn) return false;
      wm.box();
      wm.fill({ word: q.word, wordLang: q.lang || '', entry: e, sentence: s, key: q.key });
      wm.current.unit = q.el;
      wm.current.key = q.key;
      syncActs();
      PP.el.setAttribute('lang', uiLang());
      var L = q.line || q.el.getBoundingClientRect();
      PP.show(q.el, { x: (L.left + L.right) / 2, line: L, block: L }, 'dblclick');
      return true;
    };
    wm.open = function (x, y, target, hov, wd) {
      if (!hov && !wd && target && target.closest && target.closest('.katex')) {
        var u = wordUnder(x, y);
        if (u) target = u.node.parentElement;
      } // the word seen there, not the formula's invisible part above it
      return (cfg.open || wm.openWord)(x, y, target, hov, wd);
    };
    // closes with Esc, a click or tap outside it, or × (Space stays the host's); the focus goes back to the word (the page core's popover)
    wm.close = function (why) {
      if (PP) PP.close(why || 'host');
    };
    wm.isOpen = function () {
      return !!PP && PP.isOpen();
    };
    // the triggers (hook 4) are the page core popover's: hover, hover with ⌥, double-click, double tap, Enter / Space; its light dismiss,
    // Esc and the closing of a box opened by a key when the focus leaves it (the module's own copies are gone)
    function listen() {
      wm.box();
    }
    // The first-use note: how a meaning opens on this device with the reader's choice
    wm.hint = function () {
      return COARSE
        ? T('Words with a dotted underline have a meaning: double-tap one.')
        : wm.show() === 'dblclick'
          ? T('Words with a dotted underline have a meaning: double-click one.')
          : wm.show() === 'alt'
            ? T('Words with a dotted underline have a meaning: hold {k} and point at one.', { k: MAC ? '⌥' : 'Alt' })
            : T('Words with a dotted underline have a meaning: rest the pointer on one.');
    };

    // cfg.firstNote: the first page with word meanings in this browser shows that sentence once in a line at the bottom of the page, until its ×
    // (ui-template §10.12; kept as "wordsTip" in the store). --wm-note-bottom: the room a host's own bar at the bottom takes
    var tip = null;
    function tipText() {
      if (tip) {
        tip.setAttribute('lang', uiLang());
        tip.firstChild.textContent = wm.hint();
        var x = tip.lastChild;
        x.title = T('Close');
        x.setAttribute('aria-label', T('Close'));
      }
    }
    wm.firstNote = function () {
      if (tip || !D.items || !Object.keys(D.items).length || store.get('wordsTip') === '1' || !document.body) return wm;
      tip = document.createElement('div');
      tip.className = 'wm-tip';
      tip.setAttribute('role', 'status');
      tip.innerHTML = '<span></span><button type="button">×</button>';
      tip.lastChild.addEventListener('click', function () {
        store.set('wordsTip', '1');
        tip.remove();
        tip = null;
      });
      document.body.appendChild(tip);
      tipText();
      return wm;
    };

    // ---- the lists ------------------------------------------------------------------------------------------------------------
    // One card of every list (ui-template.md 10.5), the word box's format: the dictionary form in bold (left on a computer or tablet,
    // above on a phone); its meanings or equivalents, a term's explanation, the example box
    wm.row = function (e, on, textLang) {
      var P = wm.parts(e, textLang || D.src || '');
      var t = document.createElement('div');
      t.className = 'wlt';
      t.setAttribute('translate', 'no');
      t.append(headEl(document.createElement('b'), P), cardBody(P, document.createElement('div')));
      t.lastChild.className = 'wbd';
      return t;
    };
    // Document order of the segments
    var cmpEl = function (A, B) {
      return A && B && A !== B ? (A.compareDocumentPosition(B) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1) : 0;
    };
    // Derived values (the marked and ranked entries, the word count, the document order) are computed once and kept until the data,
    // the list edits or a reader's choice changes: cache() starts afresh when its signature differs (the host may change the data)
    var ver = 0,
      memo = { sig: null },
      fresh = false;
    var cache = function () {
      if (fresh) return memo; // within one task the signature is computed once
      fresh = true;
      Promise.resolve().then(function () {
        fresh = false;
      });
      var n = 0;
      ['items', 'more'].forEach(function (g) {
        var v = D[g] || {};
        for (var k in v) n += (v[k] || []).length + 1;
      });
      var ed = wm.ed || {},
        eo = ed.order || {},
        en = (ed.removed || []).length;
      for (var kk in eo) en += 1000 * (eo[kk] || []).length;
      var sig = [
        ver,
        n,
        en,
        list('wordKindsOff'),
        list('wordLangsOff'),
        store.get('wordsPer1000:word'),
        store.get('wordsPer1000:term'),
      ].join('|');
      if (memo.sig !== sig) memo = { sig: sig, base: {}, pool: {}, shown: {}, sorted: {} };
      return memo;
    };
    wm.invalidate = function () {
      ver++;
      fresh = false;
      segText.clear();
      segWords.clear();
    };
    var order = function (k) {
      // a segment's place in the document
      var c = cache();
      if (!c.order || !c.order.has(k)) {
        var keys = {};
        ['h', 'items', 'more'].forEach(function (g) {
          Object.keys(D[g] || {}).forEach(function (x) {
            keys[x] = 1;
          });
        });
        var L = Object.keys(keys)
          .map(function (x) {
            return [x, elOf(x)];
          })
          .filter(function (x) {
            return x[1];
          });
        L.sort(function (a, b) {
          return cmpEl(a[1], b[1]);
        });
        c.order = new Map(
          L.map(function (x, i) {
            return [x[0], i];
          })
        );
      }
      return c.order.has(k) ? c.order.get(k) : 1e9;
    };
    var shownKey = function (k) {
      return langShown(segLang(k));
    };
    // The marked entries of a kind in document order: [{k, e}] (a kind switched off or a hidden text language: none)
    // The marked entries of a kind: the data's "items", or, once the reader changed the number per 1000 words or edited the ranked
    // list (order, ×), the first ones of the ranked candidates ("items" and "more"): the page follows at once, no rebuild, no AI.
    // Abbreviations: all of them (no number). -> [{k, e}] in document order
    wm.marked = function (kind) {
      if (wm.kinds().indexOf(kind) < 0) return [];
      var c = cache();
      if (c.sorted[kind]) return c.sorted[kind];
      var L = shown(kind)
        .slice()
        .sort(function (a, b) {
          return order(a.k) - order(b.k) || a.at - b.at;
        });
      if (kind === 'abbr') {
        // an abbreviation with entries in two text languages (Abb., KIT): listed once, the first one
        var seen = {};
        L = L.filter(function (x) {
          var w = x.e.w.toLowerCase();
          return seen[w] ? false : (seen[w] = 1);
        });
      }
      return (c.sorted[kind] = L);
    };
    var base = function (kind) {
      // the data's marked entries of a kind
      var c = cache();
      if (c.base[kind]) return c.base[kind];
      var out = [];
      Object.keys(D.items || {})
        .filter(shownKey)
        .forEach(function (k) {
          var t = textOf(k);
          D.items[k].forEach(function (e) {
            if (e && e.w && e.m && kindOf(e) === kind) out.push({ id: k + '|' + e.w, k: k, e: e, at: t.indexOf(e.w) });
          });
        });
      return (c.base[kind] = out);
    };
    var shown = function (kind) {
      var c = cache();
      if (c.shown[kind]) return c.shown[kind];
      return (c.shown[kind] = shownNow(kind));
    };
    var shownNow = function (kind) {
      var rm = new Set(wm.ed.removed || []),
        b = base(kind).filter(function (x) {
          return !rm.has(x.id);
        }),
        cnt = (wm.ed.count || {})[kind];
      if (
        kind === 'abbr' ||
        (cnt == null && wm.per1000(kind) == null && !(wm.ed.order || {})[kind] && !(wm.ed.removed || []).length)
      )
        return b;
      // the reader's moves set how many are shown (count); else the number per 1000 words, else the file's own
      var v = wm.per1000(kind),
        n = typeof cnt === 'number' ? cnt : v == null ? base(kind).length : countAt(kind, v);
      // an entry the file marks and the edited order has not (a requested word filled since) is shown too: it was added after the reader's count
      var ord = (wm.ed.order || {})[kind];
      if (typeof cnt === 'number' && ord) {
        var known = new Set(ord);
        n += pool(kind).filter(function (x) {
          return x.on && !known.has(x.id);
        }).length;
      }
      return pool(kind).slice(0, Math.max(0, n));
    };
    // The file's own number per 1000 words of a kind: what the Words tab shows before the reader changes it
    var perOf = function (kind) {
      return Math.round((base(kind).length * 1000) / wm.wordCount());
    };
    // How many entries a number per 1000 words marks: the file's own number exactly the file's marked entries (entering it again
    // brings them back: rounding twice would give one more or less), any other round(number × words / 1000), never across the
    // file's own count
    var countAt = function (kind, v) {
      var b = base(kind).length,
        v0 = perOf(kind),
        n = Math.round((v * wm.wordCount()) / 1000);
      return v === v0 ? b : v < v0 ? Math.min(n, b) : Math.max(n, b);
    };
    var shownIds = function () {
      var c = cache();
      if (c.ids) return c.ids;
      var s = new Set();
      wm.kinds().forEach(function (k) {
        shown(k).forEach(function (x) {
          s.add(x.id);
        });
      });
      return (c.ids = s);
    };
    // The words of the shown segments (the base of the numbers per 1000 words): the segments of "h", "items" and "more"
    wm.wordCount = function () {
      var c = cache();
      if (c.wc) return c.wc;
      var keys = {};
      ['h', 'items', 'more'].forEach(function (g) {
        Object.keys(D[g] || {}).forEach(function (k) {
          keys[k] = 1;
        });
      });
      var all = Object.keys(keys),
        segs = new Set(all.map(elOf).filter(Boolean)),
        n = 0;
      all.filter(shownKey).forEach(function (k) {
        n += wordsOf(k, segs);
      });
      return (c.wc = n || 1);
    };
    // The reader's number per 1000 words of a kind (Words tab), or null (the file's own)
    wm.per1000 = function (kind) {
      var v = store.get('wordsPer1000:' + kind);
      return v == null || v === '' || isNaN(+v) ? null : Math.max(0, +v);
    };
    // Every candidate of a kind, ranked: the reader's order, else the marked ones first, then by "r" and document order
    var pool = function (kind) {
      var c = cache();
      if (c.pool[kind]) return c.pool[kind];
      var out = [],
        rm = new Set(wm.ed.removed || []),
        ord = (wm.ed.order || {})[kind];
      [
        ['items', 1],
        ['more', 0],
      ].forEach(function (g) {
        Object.keys((D && D[g[0]]) || {})
          .filter(shownKey)
          .forEach(function (k) {
            var p = elOf(k),
              t = textOf(k),
              o = order(k);
            D[g[0]][k].forEach(function (e) {
              if (!e || !e.w || kindOf(e) !== kind) return;
              out.push({ id: k + '|' + e.w, k: k, e: e, on: g[1], p: p || null, o: o, at: t.indexOf(e.w) });
            });
          });
      });
      var L = out.filter(function (x) {
        return !rm.has(x.id);
      });
      if (ord) {
        var ix = new Map(
            ord.map(function (id, i) {
              return [id, i];
            })
          ),
          at = function (x) {
            return ix.has(x.id) ? ix.get(x.id) : x.on ? -1 : 1e9;
          };
        L.sort(function (a, b) {
          return at(a) - at(b);
        });
      } else
        L.sort(function (a, b) {
          return b.on - a.on || (b.e.r || 5) - (a.e.r || 5) || a.o - b.o || a.at - b.at;
        });
      return (c.pool[kind] = L);
    };
    // Off-list words / Off-list terms: the ranked candidates that are not shown (the shown ones are in Words / Terms)
    wm.all = function (kind) {
      var c = cache();
      c.all = c.all || {};
      if (c.all[kind]) return c.all[kind];
      var on = new Set(
        shown(kind).map(function (x) {
          return x.id;
        })
      );
      return (c.all[kind] = pool(kind)
        .filter(function (x) {
          return !on.has(x.id);
        })
        .map(function (x) {
          return Object.assign({}, x, { on: 0 });
        }));
    };
    // ---- selectable lists (ui-template.md 10.5 "Seçilebilir liste"): another module adds an action on the selected entries of the
    // marked lists (wm.addListAction; the word cards module: Add 12 to Word Cards). Then each row of those lists has a checkbox, the
    // list starts with "Select All" (mixed while some are chosen; ⌘A / Ctrl+A in the list) and the action's button with the count
    var LACT = [],
      SEL = {};
    // a: {id, kinds (default ["word", "term"]), label: English text with {n} (or a function n -> text), empty: the text with none chosen, title,
    // item(row) -> what run gets (default wm.rowItem), run(items, kind)}
    wm.addListAction = function (a) {
      if (
        !a ||
        !a.id ||
        LACT.some(function (x) {
          return x.id === a.id;
        })
      )
        return wm;
      LACT.push(a);
      if (listsEl) wm.buildLists();
      return wm;
    };
    // An action on one row of a marked list, a small button at its right (the word cards module's +): a: {id, kinds (default word, term), text (the sign on
    // the button), label (its name), title, run(item, row), item(row) (default wm.rowItem)}
    var RACT = [];
    wm.addRowAction = function (a) {
      if (
        !a ||
        !a.id ||
        RACT.some(function (x) {
          return x.id === a.id;
        })
      )
        return wm;
      RACT.push(a);
      if (listsEl) wm.buildLists();
      return wm;
    };
    var actsFor = function (kind) {
      return LACT.filter(function (a) {
        return (a.kinds || ['word', 'term']).indexOf(kind) >= 0;
      });
    };
    var selOf = function (kind) {
      return (SEL[kind] = SEL[kind] || new Set());
    };
    wm.selected = function (kind) {
      var S = selOf(kind);
      return wm.marked(kind).filter(function (x) {
        return S.has(x.id);
      });
    };
    // a row as an item for another module: the word, its language, dictionary form, meaning, kind, example and the sentence of the
    // text it stands in
    wm.rowItem = function (x) {
      var e = x.e,
        w = e.w,
        lang = (segLang(x.k) || D.src || '').slice(0, 2),
        t = e.s && !hasWord(textOf(x.k), w) ? e.s : textOf(x.k),
        p = elOf(x.k),
        S = p && !(e.s && t === e.s) ? sentence(p, w) || [] : [];
      var it = {
        w: w,
        lang: lang,
        s: clean(S[0]) || sentIn(t, w, lang) || clean(t).replace(/\s+/g, ' ').slice(0, 300),
      };
      if (S[1]) {
        it.t = clean(S[1]);
        if (S[2]) it.tl = String(S[2]).slice(0, 2);
      } // the sentence's translation: the host's (cfg.sentence) or the data's ("sents")
      if (e.l) it.l = e.l;
      if (e.k === 'term') it.k = 'term';
      if (e.x) it.x = clean(e.x);
      var m = wm.meaningText(e, lang);
      if (m) it.m = m;
      return it;
    };
    function syncSel(kind, root) {
      // root: a panel not yet in the page (being built)
      var ps = [].slice.call(document.querySelectorAll('.wpan[data-list="' + kind + '"]'));
      if (root && ps.indexOf(root) < 0) ps.push(root);
      ps.forEach(function (p) {
        if (!mine.has(p)) return;
        var rows = p.querySelectorAll('.wselrow'),
          S = selOf(kind),
          n = 0;
        rows.forEach(function (c) {
          c.checked = S.has(c.closest('li').dataset.id);
          if (c.checked) n++;
        });
        var all = p.querySelector('.wselall');
        if (all) {
          all.checked = rows.length > 0 && n === rows.length;
          all.indeterminate = n > 0 && n < rows.length;
        }
        p.querySelectorAll('.wselact').forEach(function (b) {
          var a = LACT.filter(function (x) {
            return x.id === b.dataset.act;
          })[0];
          if (!a) return;
          b.textContent = n
            ? typeof a.label === 'function'
              ? a.label(n)
              : T(a.label, { n: n })
            : T(a.empty || a.label, { n: n });
          b.disabled = !n;
        });
      });
    }
    function selBar(kind) {
      var A = actsFor(kind);
      if (!A.length) return null;
      var bar = document.createElement('div');
      bar.className = 'wsel';
      var lab = document.createElement('label');
      lab.className = 'wsela';
      var all = document.createElement('input');
      all.type = 'checkbox';
      all.className = 'wselall';
      var sp = document.createElement('span');
      sp.textContent = T('Select All');
      lab.append(all, sp);
      lab.title = T('Chooses every entry of this list ({k}); pressed again, none', { k: MAC ? '⌘A' : 'Ctrl+A' });
      bar.append(lab);
      A.forEach(function (a) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'wselact';
        b.dataset.act = a.id;
        if (a.title) b.title = T(a.title);
        bar.append(b);
      });
      return bar;
    }
    function runAct(id, kind) {
      var a = LACT.filter(function (x) {
        return x.id === id;
      })[0];
      if (!a) return;
      var rows = wm.selected(kind);
      if (!rows.length) return;
      var items = rows.map(function (x) {
        return a.item ? a.item(x) : wm.rowItem(x);
      });
      try {
        a.run(items, kind);
      } catch (e) {
        console.error(e);
      }
      selOf(kind).clear();
      syncSel(kind);
    }
    // A marked list into ul: one li per entry (data-k: its segment, data-w: the word), the host's controls on the right
    // (cfg.rowControls(kind, {k, e}) -> HTML), then the module's own: ↩ Go to the Sentence, the row actions, ↓, 🗑
    // A panel shown (a chip, a host's tab, printing): its marked list drawn if it was left for later
    wm.open_ = function (p) {
      var u = p && p.querySelector('ul.wrows[data-lazy]');
      if (u) {
        delete u.dataset.lazy;
        wm.renderList(u, u.dataset.list);
      }
    };
    wm.renderList = function (ul, kind) {
      ul.textContent = '';
      var sel = actsFor(kind).length > 0;
      var f = document.createDocumentFragment();
      wm.marked(kind).forEach(function (x) {
        var li = document.createElement('li');
        li.dataset.k = x.k;
        li.dataset.w = x.e.w;
        li.dataset.id = x.id;
        if (sel) {
          var c = document.createElement('input');
          c.type = 'checkbox';
          c.className = 'wselrow';
          c.setAttribute('aria-label', T('Select “{w}”', { w: x.e.l || x.e.w }));
          var ch = document.createElement('label');
          ch.className = 'wselh';
          ch.append(c);
          li.append(ch);
        }
        li.append(wm.row(x.e, false, segLang(x.k)));
        var s = document.createElement('span');
        s.className = 'wlb';
        if (cfg.rowControls) s.innerHTML = cfg.rowControls(kind, x);
        var go = document.createElement('button');
        go.type = 'button';
        go.className = 'wgo';
        go.textContent = '↩';
        go.title = T('Goes to the sentence of the text this word comes from');
        go.setAttribute('aria-label', T('Go to the Sentence') + ': ' + (x.e.l || x.e.w));
        if (placeOf(x.k, x.e.w)) s.append(go); // no place on the page (an AI's answer): no button
        RACT.forEach(function (a) {
          if ((a.kinds || ['word', 'term']).indexOf(kind) < 0) return;
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'wract';
          b.dataset.act = a.id;
          b.textContent = a.text;
          if (a.title) b.title = T(a.title);
          b.setAttribute('aria-label', T(a.label) + ': ' + (x.e.l || x.e.w));
          s.append(b);
        });
        if (kind !== 'abbr') s.append(moveBtn(x, true));
        s.append(delBtn(x));
        li.append(s);
        f.append(li);
      });
      ul.append(f);
      if (sel) {
        var S = selOf(kind),
          ids = new Set(
            wm.marked(kind).map(function (x) {
              return x.id;
            })
          );
        S.forEach(function (id) {
          if (!ids.has(id)) S.delete(id);
        });
        syncSel(kind, ul.closest('.wpan'));
      }
      return ul.children.length;
    };

    // ↩ Go to the Sentence of a list row: the place in the text comes into view and is marked for a moment. The host shows a text that is hidden first
    // (cfg.reveal(segment element, word)), may name the sentence's own element (cfg.place(segment element, word)) and its own class for the
    // mark (cfg.foundClass; the class is taken away again when its animation ends, else after 2 s)
    // the element an entry stands in: its segment; an entry with a sentence of its own, the caption or segment with that sentence, near its id
    var placeOf = function (k, w) {
      var p = elOf(k),
        e = ((D.items || {})[k] || []).filter(function (x) {
          return x && x.w === w && x.s;
        })[0];
      if (!e || (p && hasWord(textOf(k), w))) return p;
      var near = k[0] === '~' && k.length > 1 ? byId(k.slice(1)) : p,
        s = letters(e.s);
      if (!near) return null;
      return (
        (near.matches(CAPTION) ? [near] : [].slice.call(near.querySelectorAll(CAPTION)))
          .concat(p || [])
          .filter(function (x) {
            return letters(window.PageCore.readText(x)).indexOf(s) >= 0;
          })[0] || p
      );
    };
    wm.goTo = function (k, w, kb) {
      var p = placeOf(k, w);
      if (!p) return false;
      if (cfg.reveal) cfg.reveal(p, w);
      var el =
          (cfg.place && cfg.place(p, w)) ||
          [].filter.call(p.querySelectorAll('.wm'), function (m) {
            return m.dataset.id === k + '|' + w;
          })[0] ||
          p,
        cl = cfg.foundClass || 'wm-found';
      window.PageCore.places.ownScroll(900);
      el.scrollIntoView({ block: 'center' });
      el.classList.remove(cl);
      void el.offsetWidth;
      el.classList.add(cl);
      var off = function () {
          el.classList.remove(cl);
          clearTimeout(t);
        },
        t = setTimeout(off, 2000);
      el.addEventListener('animationend', off, { once: true });
      if (kb) {
        if (!p.hasAttribute('tabindex')) p.tabIndex = -1;
        p.focus({ preventScroll: true });
      } // from the keyboard the reading goes on there
      return true;
    };

    // The list edits ({order: {kind: [id]}, removed: [id], count: {kind: n}}, an id "<segment key>|<word>") stay in the store under the key
    // cfg.edits (a text; default: "wordEdits@<this page's path>": they belong to this page; an earlier page-less "wordEdits"
    // that names this page's segments is taken over once)
    // cfg.page: what tells this page from others where the address does not (as in the other modules; default: the page core's path)
    var PAGE = cfg.page || PageCore.pagePath(),
      EDK = cfg.edits || 'wordEdits@' + PAGE,
      REQK = 'wordReqSaved@' + PAGE,
      FILEK = 'wordReqFile@' + PAGE;
    // what an earlier version kept under another key: this page's path in its older form; the path alone, where the host gives a page name now; no page at
    // all. Copied once to the key of today (the old one may be another page's too), the last two only when it names a word of this page; "taken:<key>" keeps
    // it from coming back after the edits were undone or this page's data cleared
    var OLDP = !cfg.page && PageCore.oldPath() ? '@' + PageCore.oldPath() : '',
      BYPATH = cfg.page && cfg.page !== PageCore.pagePath() ? '@' + PageCore.pagePath() : '';
    var olds = function (n) {
      return [OLDP && n + OLDP, BYPATH && n + BYPATH, n].filter(Boolean);
    };
    var ours = function (ids) {
      return ids.some(function (id) {
        var i = String(id).indexOf('|'),
          el = i > 0 && elOf(id.slice(0, i));
        return (
          !!el &&
          partsOf(el).some(function (e) {
            return e.textContent.indexOf(id.slice(i + 1)) >= 0;
          })
        );
      });
    };
    function takeOver(name, key, ids) {
      // -> the record taken over, or null
      if (store.get(key) || store.get('taken:' + key)) return null;
      var got = null;
      olds(name).some(function (o) {
        var t = store.get(o),
          v = null;
        try {
          v = JSON.parse(t || 'null');
        } catch (e) {}
        if (!v || typeof v !== 'object' || !((OLDP && o === name + OLDP) || ours(ids(v)))) return false;
        store.set(key, t);
        if (store.get(key) === t) store.set('taken:' + key, '1'); // no room: read there again at the next opening
        got = v;
        return true;
      });
      return got;
    }
    function noTakeOver(name, key) {
      if (
        olds(name).some(function (o) {
          return store.get(o);
        })
      )
        store.set('taken:' + key, '1');
    }
    // the edits without their broken members, wherever they were read (this browser, an older key, the requests file): lists of ids, orders of ids, numbers,
    // requests with a segment and a word
    function mendEd(o, lost) {
      var miss = lost || function () {},
        obj = function (x) {
          return !!x && typeof x === 'object' && !Array.isArray(x);
        },
        text = function (x) {
          return typeof x === 'string';
        };
      var part = function (at, n, ok) {
        if (at[n] == null) {
          delete at[n];
          return;
        }
        if (!Array.isArray(at[n])) {
          miss();
          delete at[n];
          return;
        }
        at[n] = at[n].filter(function (x) {
          if (ok(x)) return true;
          miss();
          return false;
        });
      };
      part(o, 'removed', text);
      part(o, 'dropped', text);
      part(o, 'requested', function (r) {
        return obj(r) && text(r.k) && text(r.w) && !!r.k && !!r.w;
      });
      (o.requested || []).forEach(function (r) {
        ['lang', 's'].forEach(function (f) {
          if (r[f] != null && !text(r[f])) {
            miss();
            delete r[f];
          }
        });
      });
      ['order', 'count'].forEach(function (n) {
        if (o[n] != null && !obj(o[n])) miss();
        if (!obj(o[n])) o[n] = {};
      });
      Object.keys(o.order).forEach(function (k) {
        part(o.order, k, text);
      });
      Object.keys(o.count).forEach(function (k) {
        if (typeof o.count[k] !== 'number' || !isFinite(o.count[k])) {
          if (o.count[k] != null) miss();
          delete o.count[k];
        }
      });
      return o;
    }
    var edIds = function (o) {
      return [].concat
        .apply(
          o.removed || [],
          Object.keys(o.order || {}).map(function (k) {
            return o.order[k];
          })
        )
        .concat(
          (o.requested || []).map(function (r) {
            return r.k + '|' + r.w;
          })
        );
    };
    // the keys are this page's (the page core's register): Clear This File's Browser Data… removes them with the page's own keys and names them in the 'clear'
    // event (a host with cfg.edits gives a key of its own and clears it itself)
    var pkey = function (k) {
      return cfg.store ? k : 'wm.' + k;
    };
    // The data's own "edits": the reader's edits a rebuild took from the requests file (word_meanings requests). The entries stay in the data, the lists are shown
    // with these edits; this browser's own state, once there is one, is the whole state and replaces them (an edit it has not was undone)
    var fileEd = function () {
      var f = (D && D.edits) || {};
      return JSON.parse(JSON.stringify({ order: f.order || {}, removed: f.removed || [], count: f.count || {} }));
    };
    var listsOf = function (e) {
      return JSON.stringify([
        ['abbr', 'word', 'term'].map(function (k) {
          return [(e.order || {})[k] || 0, (e.count || {})[k] == null ? -1 : e.count[k]];
        }),
        e.removed || [],
      ]);
    };
    // Another open copy of this page, and the requests file, may hold changes this copy does not know: three states are laid together (mine: here, was: as
    // this copy last read or wrote it, theirs: as it is there now). An id only here is new and stays, one only there is taken over, one taken off on
    // either side goes; an order and its number are theirs unless they were changed here
    function mergeEd(mine, was, theirs) {
      var rid = function (r) {
          return r.k + '|' + r.w;
        },
        self = function (x) {
          return x;
        };
      var ids = function (n, id) {
        var A = theirs[n] || [],
          W = new Set((was[n] || []).map(id)),
          M = new Set((mine[n] || []).map(id)),
          T = new Set(A.map(id));
        return A.filter(function (x) {
          return M.has(id(x)) || !W.has(id(x));
        }).concat(
          (mine[n] || []).filter(function (x) {
            return !W.has(id(x)) && !T.has(id(x));
          })
        );
      };
      var o = Object.assign({}, mine, {
        order: {},
        count: {},
        removed: ids('removed', self),
        requested: ids('requested', rid),
        dropped: ids('dropped', self),
      });
      ['abbr', 'word', 'term'].forEach(function (k) {
        var at = function (e) {
            return [(e.order || {})[k], (e.count || {})[k]];
          },
          v = JSON.stringify(at(mine)) === JSON.stringify(at(was)) ? at(theirs) : at(mine);
        if (v[0]) o.order[k] = v[0];
        if (v[1] != null) o.count[k] = v[1];
      });
      return o;
    }
    var moved = false; // the merge changed the lists, not only the requests: the marks are made again
    function take(ed) {
      if (listsOf(ed) !== listsOf(wm.ed)) moved = true;
      wm.ed = ed;
      ver++;
      fresh = false;
    }
    var EMPTY = function () {
      return Object.assign(fileEd(), { requested: [], dropped: [] });
    };
    // the reader's edits in this browser (cfg.edits: the host's own key), as a record of the page core: read again before every write
    var edRec = PageCore.record(EDK, {
      store: store,
      valid: function (v) {
        return !!v && typeof v === 'object' && !Array.isArray(v);
      },
      mend: mendEd,
      unreadable: function () {
        setTimeout(function () {
          PageCore.notify(
            T('Some requested words or list changes stored in this browser could not be read; they were kept aside.'),
            { stay: true, lang: uiLang() }
          );
        }, 0);
      },
      value: function () {
        return wm.editCount() || written() || reqSaved() ? wm.ed : null;
      }, // written: the file may be in the page already, so an undone edit is kept as undone
      merge: function (theirs, was) {
        take(mergeEd(wm.ed, was || EMPTY(), theirs));
      },
      clear: function (was) {
        take(mergeEd(wm.ed, was || EMPTY(), EMPTY()));
      },
      changed: function () {
        redrawEd();
        if (cfg.onEdit) cfg.onEdit();
      },
      failed: notKept,
    });
    if (!cfg.edits)
      PageCore.pageKeys.add(function () {
        return edRec
          .keys()
          .concat(OLDP ? 'wordEdits' + OLDP : [])
          .map(pkey);
      });
    var tookEd = cfg.edits
      ? null
      : takeOver('wordEdits', EDK, function (o) {
          return edIds(mendEd(o));
        });
    wm.ed = edRec.load() || tookEd || fileEd();
    var keepEd = function () {
      var ok = edRec.save();
      if (moved) redrawEd();
      return ok;
    };
    // what another copy or the file brought: the marks and lists again only when they changed
    function redrawEd() {
      if (!moved) {
        reqDrawn();
        syncActs();
        return;
      }
      moved = false;
      Object.keys(UNDO).forEach(function (k) {
        UNDO[k] = [];
        undoUi(k);
      });
      wm.remark();
      reqDrawn();
      wm.printOptions();
      if (setEl) wm.settings();
    }
    var keptNote = null;
    function notKept() {
      if (keptNote && keptNote.el.isConnected) return;
      keptNote = PageCore.notify(
        T(
          'The requested words and list changes could not be kept in this browser (its storage is full or blocked). They stay until this page is closed.'
        ),
        {
          stay: true,
          lang: uiLang(),
          action: wm.requests().length ? { label: T('Copy for an AI'), run: copyReq } : null,
        }
      );
    }
    // requested / dropped: the words the reader asked a meaning for and the file's open requests taken off the list (Add Meaning, below)
    wm.editCount = function () {
      return (
        (listsOf(wm.ed) === listsOf(fileEd())
          ? 0
          : Math.max(
              1,
              (wm.ed.removed || []).length +
                Object.keys(wm.ed.order || {}).length +
                Object.keys(wm.ed.count || {}).length
            )) +
        (wm.ed.requested || []).length +
        (wm.ed.dropped || []).length
      );
    };
    // how many words the reader changed in the lists, as the reader counts: removed ones, ones moved over the border of a list, a list only put in another order as one
    function listChanges() {
      var ed = wm.ed,
        was = {},
        now = {},
        K = ['abbr', 'word', 'term'],
        look = function (o) {
          wm.invalidate();
          K.forEach(function (k) {
            o[k] = [ranked(k), shown(k).length];
          });
        };
      look(now);
      wm.ed = Object.assign(fileEd(), { requested: [], dropped: [] });
      look(was);
      wm.ed = ed;
      wm.invalidate();
      var old = new Set(fileEd().removed),
        cur = ed.removed || [],
        n =
          (ed.dropped || []).length +
          cur.filter(function (id) {
            return !old.has(id);
          }).length +
          fileEd().removed.filter(function (id) {
            return cur.indexOf(id) < 0;
          }).length;
      K.forEach(function (k) {
        var gone = new Set(cur.concat(fileEd().removed)),
          A = was[k][0].filter(function (id) {
            return !gone.has(id);
          }),
          B = now[k][0].filter(function (id) {
            return !gone.has(id);
          });
        var a = new Set(was[k][0].slice(0, was[k][1])),
          b = new Set(now[k][0].slice(0, now[k][1])),
          m = B.filter(function (id) {
            return a.has(id) !== b.has(id);
          }).length;
        n += m || (A.join() !== B.join() ? 1 : 0);
      });
      return n;
    }
    wm.editPayload = function () {
      if (!wm.editCount()) return null;
      var o = { order: wm.ed.order || {}, removed: wm.ed.removed || [], count: wm.ed.count || {} };
      if ((wm.ed.requested || []).length)
        o.requested = wm.ed.requested.map(function (r) {
          return { k: r.k, w: r.w, lang: r.lang || '', s: r.s || '' };
        });
      if ((wm.ed.dropped || []).length) o.dropped = wm.ed.dropped.slice();
      return o;
    };
    var listSig = function () {
      return wm
        .lists()
        .map(function (x) {
          return x.id;
        })
        .join();
    };
    var saveEd = function () {
      var was = listSig();
      keepEd();
      ver++;
      fresh = false;
      wm.remark();
      if (listSig() !== was) {
        if (listsEl) wm.buildLists();
        if (cfg.onChange) cfg.onChange('lists');
      } // a list came or went
      wm.printOptions();
      if (setEl) wm.settings();
      if (written() || wm.editCount()) saveSoon();
      if (cfg.onEdit) cfg.onEdit();
    };
    // The marks and the marked lists again (after an edit of the ranked list or a new number), the open candidate lists stay
    wm.remark = function () {
      fresh = false;
      if (wm.isOpen()) wm.close();
      wm.unmark();
      wm.mark();
      document.querySelectorAll('.wrows[data-list]:not([data-lazy])').forEach(function (u) {
        wm.renderList(u, u.dataset.list);
      });
      wm.counts();
    };
    // ---- Add Meaning and the Requested list (cfg.requests) ---------------------------------------------------------------------
    // Any word opens the word box (wm.openWord); one without a meaning gets Add Meaning: the word
    // with its segment, language and sentence ({k, w, lang, s}) joins the Requested list, kept with the list edits (wm.ed.requested)
    // and sent with them (editPayload; Bilingual Reader: Apply in Bilingual Reader); the producer writes its meaning when the page is
    // made again and files it by its kind (engine.requested_meanings). A request it could not fill comes back in the data's
    // "requested" with the reason (why) and stays listed; taking one off is an edit too (wm.ed.dropped). Adding and removing: Undo in
    // a notice (the page core's)
    var reqOn = !!cfg.requests,
      reqId = function (r) {
        return r.k + '|' + r.w;
      };
    var tell = function (text, undo) {
      if (undo && window.PageCore && PageCore.notify) PageCore.notify(text, { undo: undo, lang: uiLang() });
      else note(text);
    };
    wm.requests = function () {
      var own = wm.ed.requested || [],
        ids = new Set(own.map(reqId)),
        dr = new Set(wm.ed.dropped || []);
      var file = (Array.isArray(D.requested) ? D.requested : [])
        .filter(function (r) {
          return r && r.k && r.w && !dr.has(reqId(r)) && !ids.has(reqId(r));
        })
        .map(function (r) {
          return Object.assign({}, r, { id: reqId(r), file: true });
        });
      return file.concat(
        own.map(function (r) {
          return Object.assign({}, r, { id: reqId(r) });
        })
      );
    };
    // A new page made with the requests: the reader's own request is closed when the page has the word's meaning now (in the same segment; when the
    // segments' keys moved, in the segment with the request's sentence) or when the page's data lists it with the reason it could not be
    // filled; an id taken off the data's list goes once the data no longer has it. Looked at once, when the page's marks are made
    var letters = function (s) {
      return clean(s)
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '');
    };
    var settled = null;
    function settleRequests() {
      var own = wm.ed.requested || [],
        file = Array.isArray(D.requested) ? D.requested : [],
        dr = wm.ed.dropped || [];
      if (!own.length && !dr.length) return false;
      var has = function (k, w) {
        return ((D.items || {})[k] || []).some(function (e) {
          return e && e.w && (e.w === w || e.w.toLowerCase() === w.toLowerCase());
        });
      };
      var filled = function (r) {
        if (has(r.k, r.w)) return true;
        var s = letters(r.s || '');
        if (!s) return false;
        return Object.keys(D.items || {}).some(function (k) {
          return has(k, r.w) && letters(textOf(k)).indexOf(s) >= 0;
        });
      };
      var left = own.filter(function (r) {
        return (
          !filled(r) &&
          !file.some(function (f) {
            return f && f.w === r.w && (f.k === r.k || letters(f.s || '') === letters(r.s || '-'));
          })
        );
      });
      var ids = file.map(reqId),
        dl = dr.filter(function (id) {
          return ids.indexOf(id) >= 0;
        });
      if (left.length === own.length && dl.length === dr.length) return false;
      // a filled request's word is no longer removed, nor at its former place in the off-list
      own.forEach(function (r) {
        if (left.indexOf(r) >= 0 || !has(r.k, r.w)) return;
        var id = reqId(r),
          o = wm.ed.order || {};
        wm.ed.removed = (wm.ed.removed || []).filter(function (v) {
          return v !== id;
        });
        Object.keys(o).forEach(function (k) {
          if (wm.ed.count && wm.ed.count[k] != null && o[k].indexOf(id) >= wm.ed.count[k])
            o[k] = o[k].filter(function (v) {
              return v !== id;
            });
        });
      });
      wm.ed.requested = left;
      wm.ed.dropped = dl;
      keepEd();
      return true;
    }
    // WM.saveWith(AI): the requests also as a file for the agent or the script that makes the page again: <folder>/ai/<page title>_word requests.json in the
    // folder of the AI bridge (yapay-zeka-koprusu-modulu), written at every change ({v, page, page_file, tool, written} with editPayload()'s fields). It is
    // read by `python3 -m word_meanings requests`. Without a folder the list Requested offers Choose Folder… and Copy for an AI
    var AIB = null,
      saveT = 0,
      savedTo = '',
      wrote = false;
    var REQ_SUFFIX = '_word requests.json';
    function requestsText() {
      var p = AIB && AIB.page ? AIB.page() : { title: document.title, file: window.PageCore.pagePath() },
        e = wm.editPayload() || {};
      return (
        JSON.stringify(
          {
            v: 1,
            page: p.title,
            page_file: p.file,
            tool: cfg.tool || (AIB && AIB.cfg && AIB.cfg.tool) || '',
            written: new Date().toISOString(),
            requested: e.requested || [],
            dropped: e.dropped || [],
            order: wm.ed.order || {},
            removed: wm.ed.removed || [],
            count: wm.ed.count || {},
          },
          null,
          1
        ) + '\n'
      );
    }
    // What this browser last wrote into the file ({requested: [{k, w}], dropped, removed, order, count}; w: 1, a file was written): a request in the file that is not here
    // and is not in it was made in another browser, or before this browser's data was cleared: it is taken over, never written away
    var baseMem = null;
    function edState() {
      var e = wm.ed;
      return {
        requested: (e.requested || []).map(function (r) {
          return { k: r.k, w: r.w };
        }),
        dropped: e.dropped || [],
        removed: e.removed || [],
        order: e.order || {},
        count: e.count || {},
      };
    }
    function fileBase() {
      try {
        var b = JSON.parse(store.get(FILEK) || 'null');
        return b && typeof b === 'object' ? mendEd(b) : baseMem;
      } catch (e) {
        return baseMem;
      }
    }
    function setBase(b) {
      baseMem = b;
      store.set(FILEK, JSON.stringify(b));
    }
    function written() {
      return wrote || !!(fileBase() || {}).w;
    }
    function fromFile(t) {
      var f = null;
      try {
        f = JSON.parse(t);
      } catch (e) {}
      if (!f || typeof f !== 'object' || Array.isArray(f)) return;
      mendEd(f);
      var was = JSON.stringify(wm.ed);
      take(
        mergeEd(wm.ed, fileBase() || EMPTY(), {
          requested: f.requested || [],
          dropped: f.dropped || [],
          removed: f.removed || [],
          order: f.order,
          count: f.count,
        })
      );
      if (JSON.stringify(wm.ed) === was) return;
      settleRequests();
      keepEd();
      redrawEd();
      if (cfg.onEdit) cfg.onEdit();
    }
    function writeRequests() {
      saveT = 0;
      if (!AIB || !AIB.saveFile) return Promise.resolve(false);
      var now = '',
        b = null; // the page's own file as it is there now (the bridge reads it to tell whose it is, just before it asks for the text)
      return AIB.saveFile({
        sub: 'ai',
        suffix: REQ_SUFFIX,
        text: function () {
          if (now) fromFile(now);
          b = Object.assign(edState(), { w: 1 });
          return requestsText();
        },
        whose: function (t) {
          now = '';
          try {
            var f = JSON.parse(t).page_file || null;
            if (
              f &&
              String(f).normalize('NFC') === String(AIB.page ? AIB.page().file : PageCore.pagePath()).normalize('NFC')
            )
              now = t;
            return f;
          } catch (e) {
            return '';
          }
        },
      }) // not a requests file: never written over
        .then(function (path) {
          savedTo = path || '';
          if (path) {
            wrote = true;
            setBase(b);
          }
          reqFoot();
          return path;
        });
    }
    function saveSoon() {
      if (AIB) {
        clearTimeout(saveT);
        saveT = setTimeout(writeRequests, 400);
      }
    }
    window.addEventListener('pagehide', function () {
      if (saveT) {
        clearTimeout(saveT);
        writeRequests();
      }
    });
    wm.saveWith = function (AI) {
      if (!AI || !AI.saveFile || AIB) return wm;
      if (AI.onWord)
        AI.onWord(function (q) {
          return wm.openAt(q);
        }); // a double-click on a word of an AI's answer
      AIB = AI;
      if (!fileBase() && edRec.load()) setBase(edState()); // edits of an earlier version, which kept no such record: the file is theirs
      var closed = settled === null ? (settled = settleRequests()) : settled;
      if (closed) reqDrawn();
      var look = function () {
        if (AI.folder().state === 'live' && (closed || (!wrote && wm.editCount()))) {
          closed = false;
          writeRequests();
        } else reqFoot();
      };
      AI.onFolder(look);
      Promise.resolve(AI.ready).then(look);
      return wm;
    };
    // Downloads chosen, or a browser without the folder window: the page cannot write there by itself, the reader saves the file with a button. What was in
    // the last one ({f: its name, ids, sig}) is kept, so that the line under the list says what is not in it yet
    if (reqOn) PageCore.pageKeys.add(pkey(REQK)).add(pkey(FILEK));
    // Clear This File's Browser Data… names what the reader made, with its number (the settings module's pageData; cfg.settings): the requested words and the changes of the lists, both in one record
    if (cfg.settings && cfg.settings.pageData) {
      var ek = cfg.edits || pkey(EDK),
        asked = function () {
          return (wm.ed.requested || []).length;
        };
      cfg.settings.pageData({
        keys: function () {
          return asked() ? [ek, ek + '.unreadable', pkey(REQK), pkey(FILEK)] : [];
        },
        label: function () {
          return T(asked() === 1 ? '1 requested word' : '{n} requested words', { n: asked() });
        },
      });
      cfg.settings.pageData({
        keys: function () {
          return listChanges() ? [ek, ek + '.unreadable'].concat(asked() ? [] : [pkey(REQK), pkey(FILEK)]) : [];
        },
        label: function () {
          var n = listChanges();
          return T(n === 1 ? '1 change to the word lists' : '{n} changes to the word lists', { n: n });
        },
      });
    }
    if (reqOn && cfg.page)
      takeOver('wordReqSaved', REQK, function (o) {
        return Array.isArray(o.ids) ? o.ids : [];
      });
    function reqSaved() {
      try {
        return reqOn && JSON.parse(store.get(REQK) || 'null');
      } catch (e) {
        return null;
      }
    }
    function reqSig() {
      var o = JSON.parse(requestsText());
      delete o.written;
      return JSON.stringify(o);
    }
    function saveDown() {
      var f = AIB.downloadFile({ suffix: REQ_SUFFIX, text: requestsText });
      store.set(
        REQK,
        JSON.stringify({
          f: f,
          ids: wm.requests().map(function (r) {
            return r.id;
          }),
          sig: reqSig(),
        })
      );
      reqFoot();
      window.PageCore.notify(T('Saved in Downloads as {f}. Tell the AI: “add the requested words”.', { f: f }), {
        lang: uiLang(),
      });
    }
    function downText() {
      var s = reqSaved(),
        n = s
          ? wm.requests().filter(function (r) {
              return s.ids.indexOf(r.id) < 0;
            }).length
          : 0;
      return !s
        ? T(
            'These words are not saved by themselves. Save them to Downloads, then tell the AI: “add the requested words”.'
          )
        : n
          ? T('Saved in Downloads as {f}. New requests since then, not saved yet: {n}.', { f: s.f, n: n })
          : s.sig !== reqSig()
            ? T('Saved in Downloads as {f}. The list has changed since then: save it again.', { f: s.f })
            : T('Saved in Downloads as {f}. Tell the AI: “add the requested words”.', { f: s.f });
    }
    // under the list Requested: where the requests are saved, or the ways to bring them to the AI
    function reqFoot() {
      if (!AIB) return;
      var st = AIB.folder().state,
        FC = window.FolderChoice,
        can = !!(FC && FC.supported && FC.supported());
      [].forEach.call(document.querySelectorAll('.wpan[data-req]'), function (p) {
        if (!mine.has(p)) return;
        var f = p.querySelector('.wreq-foot');
        if (!f) {
          f = document.createElement('div');
          f.className = 'wreq-foot';
          p.append(f);
        }
        f.textContent = '';
        if (!wm.requests().length) return;
        var t = document.createElement('p'),
          down = !!AIB.downloadFile && (st === 'downloads' || (!can && st !== 'live'));
        f.append(t);
        t.textContent =
          st === 'live' && savedTo
            ? T('Saved for the AI in {f}. Tell the AI: “add the requested words”.', { f: savedTo })
            : down
              ? downText()
              : can
                ? T(
                    'The AI adds these meanings when it makes the page again. Choose the folder the AI works in, or copy the list and paste it into its chat.'
                  )
                : T(
                    'The AI adds these meanings when it makes the page again. Copy the list and paste it into its chat.'
                  );
        if (st === 'live' && savedTo) return;
        var b = function (label, title, run) {
          var x = document.createElement('button');
          x.type = 'button';
          x.className = 'wselact';
          x.textContent = T(label);
          x.title = T(title);
          x.addEventListener('click', run);
          f.append(x);
        };
        if (down)
          b(
            'Save to Downloads',
            'Saves the requested words as a file in Downloads, for the AI that makes the page again',
            saveDown
          );
        if (can && st === 'paused')
          b('Resume Saving…', 'Asks the browser again to let this page write to the folder', function () {
            AIB.resume();
          });
        else if (can && st !== 'live')
          b('Choose Folder…', 'Chooses the folder where the requested words are saved for the AI', function () {
            AIB.chooseFolder();
          });
        b(
          'Copy for an AI',
          'Copies the requested words with their sentences, to paste into the chat with the AI',
          copyReq
        );
      });
    }
    function copyReq() {
      window.PageCore.copy(
        T(
          "A reader asked for the meaning of these words on the page “{t}”. Add them to the page's word data and make the page again: python3 -m word_meanings requests (skill kelime-anlamlari-modulu).",
          { t: AIB && AIB.page ? AIB.page().title : document.title }
        ) +
          '\n\n```json\n' +
          requestsText() +
          '```\n'
      ).then(function (ok) {
        window.PageCore.notify(
          ok
            ? T('Copied. Paste it into the chat with the AI.')
            : T('Not copied: the browser did not allow the clipboard.'),
          { stay: !ok, lang: uiLang() }
        );
      });
    }
    function reqDrawn() {
      if (listSig() !== builtSig) {
        if (listsEl) wm.buildLists();
        if (cfg.onChange) cfg.onChange('lists');
      } else drawReq();
      wm.counts();
    }
    wm.isRequested = function (k, w) {
      var id = k + '|' + w;
      return wm.requests().some(function (r) {
        return r.id === id;
      });
    };
    // the word box offers Add Meaning for a word without a meaning, in a segment of a text language the data marks
    var reqLang = function (c) {
      return (c.key && segLang(c.key)) || (c.info && c.info.wordLang) || D.src || '';
    };
    var requestable = function (c) {
      if (!reqOn || !c || wm.hasMeaning(c) || !c.key || !c.word || !langsOf(D).length) return false;
      var l = reqLang(c).slice(0, 2),
        tl = wm.textLangs();
      return (
        !tl.length ||
        tl.some(function (x) {
          return x.slice(0, 2) === l;
        })
      );
    };
    var saveReq = function () {
      keepEd();
      if (listSig() !== builtSig) {
        if (listsEl) wm.buildLists();
        if (cfg.onChange) cfg.onChange('lists');
      } else drawReq();
      wm.counts();
      syncActs();
      saveSoon();
      if (cfg.onEdit) cfg.onEdit();
    };
    wm.request = function (r) {
      if (!r || !r.k || !r.w) return false;
      r = {
        k: String(r.k),
        w: String(r.w).trim(),
        lang: String(r.lang || '').slice(0, 8),
        s: String(r.s || '')
          .trim()
          .slice(0, 500),
      };
      if (wm.isRequested(r.k, r.w)) {
        note(T('Already requested: {w}', { w: r.w }));
        return false;
      }
      if (wm.restore(r.k + '|' + r.w)) return true; // its meaning is in the page: the reader had removed it
      wm.ed.requested = (wm.ed.requested || []).concat([r]);
      saveReq();
      tell(T('Meaning requested: {w}. It is added when the page is made again.', { w: r.w }), function () {
        wm.ed.requested = (wm.ed.requested || []).filter(function (x) {
          return reqId(x) !== reqId(r);
        });
        saveReq();
      });
      return true;
    };
    wm.unrequest = function (id) {
      var x = wm.requests().filter(function (r) {
        return r.id === id;
      })[0];
      if (!x) return false;
      var back;
      if (x.file) {
        wm.ed.dropped = (wm.ed.dropped || []).concat([id]);
        back = function () {
          wm.ed.dropped = (wm.ed.dropped || []).filter(function (v) {
            return v !== id;
          });
          saveReq();
        };
      } else {
        var own = wm.ed.requested || [],
          at = own.findIndex(function (r) {
            return reqId(r) === id;
          }),
          r0 = own[at];
        wm.ed.requested = own.filter(function (r) {
          return reqId(r) !== id;
        });
        back = function () {
          var L = (wm.ed.requested || []).slice();
          L.splice(Math.min(at, L.length), 0, r0);
          wm.ed.requested = L;
          saveReq();
        };
      }
      saveReq();
      tell(T('Removed from Requested: {w}', { w: x.w }), back);
      return true;
    };
    if (reqOn)
      (cfg.actions = cfg.actions || []).push({
        id: 'wreqadd',
        label: 'Add Meaning',
        note: 'Goes to the list Requested; the meaning comes when the page is made again.',
        when: requestable,
        state: function (c) {
          return wm.isRequested(c.key, c.word) ? { disabled: true, label: 'Meaning Requested' } : null;
        },
        onClick: function (c) {
          if (!requestable(c) || wm.isRequested(c.key, c.word)) return;
          wm.request({ k: c.key, w: c.word, lang: reqLang(c), s: c.info && c.info.sentence });
          wm.close();
        },
      });
    // the Requested list: one card a word (the word in its language's colour, its sentence, the reason a rebuild gave), 🗑 Remove
    function drawReq(ul) {
      var L = ul
        ? [ul]
        : [].filter.call(document.querySelectorAll('.wpan[data-req] ul.wreqs'), function (u) {
            return own(u);
          });
      L.forEach(function (u) {
        u.textContent = '';
        wm.requests().forEach(function (r) {
          var li = document.createElement('li');
          li.dataset.id = r.id;
          li.dataset.k = r.k;
          li.dataset.w = r.w;
          var t = document.createElement('div');
          t.className = 'wlt';
          var h = headEl(document.createElement('b'), { head: [r.w, r.lang || D.src || ''] }),
            bd = document.createElement('div');
          bd.className = 'wbd';
          if (r.s) {
            var sx = document.createElement('div');
            sx.className = 'wreq-s';
            sx.append(span(r.s, r.lang || D.src || ''));
            bd.append(sx);
          }
          if (r.why) {
            var y = document.createElement('div');
            y.className = 'wreq-why';
            y.textContent = T('Not added: {why}', { why: T(REQ_WHY[r.why] || 'The meaning did not pass the check.') });
            if (r.detail) y.title = r.detail;
            bd.append(y);
          }
          t.append(h, bd);
          var s = document.createElement('span');
          s.className = 'wlb';
          s.append(delBtn({ e: { w: r.w } }));
          li.append(t, s);
          u.append(li);
        });
      });
      reqFoot();
    }
    var UNDO = { word: [], term: [], abbr: [] },
      MACZ = MAC ? '⌘Z' : 'Ctrl+Z';
    wm.reloadEdits = function () {
      var was = JSON.stringify(wm.ed);
      wm.ed = edRec.load() || fileEd();
      ver++;
      fresh = false;
      if (JSON.stringify(wm.ed) !== was)
        Object.keys(UNDO).forEach(function (k) {
          UNDO[k] = [];
          undoUi(k);
        });
      wm.counts();
    };
    // Clear This File's Browser Data… (the page core's 'clear' event): the list edits of this page go from memory too (the marks and
    // the lists as the page made them; the Undo stacks empty), so no later edit writes them back
    PageCore.onClear(function (info) {
      var gone = function (k) {
        return !info.keys || info.keys.indexOf(pkey(k)) >= 0 || info.keys.indexOf(k) >= 0;
      };
      if (gone(FILEK) || (!cfg.edits && gone(EDK))) {
        clearTimeout(saveT);
        saveT = 0;
        wrote = false;
        savedTo = '';
        baseMem = null;
      } // no write of what was just cleared; the file itself stays, its requests are taken over at the next write
      if (cfg.edits) return;
      noTakeOver('wordEdits', EDK);
      noTakeOver('wordReqSaved', REQK);
      if (!gone(EDK) && !gone(FILEK) && !gone(REQK)) return;
      wm.reloadEdits();
      wm.remark();
      if (listsEl) wm.buildLists();
    });
    // Undo per kind (a list and its off-list together): a stack of the changes (a removal, a move between the lists, a new place),
    // undone one by one with the Undo button, which names the change it undoes, or ⌘Z / Ctrl+Z while the focus is in the list
    // a change's snapshot holds only its own kind's order and count: undoing it never touches another list (Codex 8)
    var snap = function (kind) {
      var o = wm.ed.order || {},
        c = wm.ed.count || {};
      return { order: kind in o ? o[kind].slice() : null, count: kind in c ? c[kind] : null };
    };
    var nameOf = function (id) {
      return id.split('|').slice(1).join('|');
    };
    var UNDO_T = { rm: 'Undo Removal of “{w}”', mv: 'Undo Move of “{w}”' };
    function undoUi(kind) {
      ['wl-', 'wall-'].forEach(function (pre) {
        var b = byId(pre + kind + '-u');
        if (!b) return;
        var s = UNDO[kind] || [],
          u = s[s.length - 1];
        b.hidden = !u;
        if (!u) return;
        b.textContent = T(UNDO_T[u.t] || UNDO_T.mv, { w: u.w });
        b.title = T(
          'Undoes the last change to this list; press again to undo the change before it ({k} in the list).',
          { k: MACZ }
        );
      });
    }
    var push = function (kind, t, id) {
      var s = (UNDO[kind] = UNDO[kind] || []);
      s.push({ t: t, id: id, w: nameOf(id), ed: snap(kind) });
      if (s.length > 100) s.shift();
    };
    // a word the reader removed, back into its list with its meaning (Add Meaning on it)
    wm.restore = function (id) {
      var i = (wm.ed.removed || []).indexOf(id),
        k = id.split('|')[0],
        e =
          i < 0
            ? null
            : ((D.items || {})[k] || []).concat((D.more || {})[k] || []).filter(function (x) {
                return x && k + '|' + x.w === id;
              })[0];
      if (!e) return false;
      var kind = kindOf(e),
        n = shown(kind).length;
      push(kind, 'un', id);
      wm.ed.removed = wm.ed.removed.filter(function (v) {
        return v !== id;
      });
      ver++;
      if (kind === 'abbr') {
        saveEd();
        undoUi(kind);
      } else {
        var L = ranked(kind).filter(function (v) {
          return v !== id;
        });
        L.splice(n, 0, id);
        commit(kind, L, n + 1);
      }
      note(T('Moved to the list: {w}', { w: nameOf(id) }));
      return true;
    };
    wm.undo = function (kind) {
      var s = UNDO[kind] || [],
        u = s.pop();
      if (!u) return;
      wm.ed.order = wm.ed.order || {};
      wm.ed.count = wm.ed.count || {};
      if (u.ed.order) wm.ed.order[kind] = u.ed.order;
      else delete wm.ed.order[kind];
      if (u.ed.count != null) wm.ed.count[kind] = u.ed.count;
      else delete wm.ed.count[kind];
      if (u.t === 'un') wm.ed.removed = (wm.ed.removed || []).concat(u.id);
      if (u.t === 'rm')
        wm.ed.removed = (wm.ed.removed || []).filter(function (v) {
          return v !== u.id;
        });
      saveEd();
      wm.draw(kind);
      undoUi(kind);
      var off = wm.all(kind).some(function (x) {
          return x.id === u.id;
        }),
        l = off ? byId('wall-' + kind + '-l') : document.querySelector('.wrows[data-list="' + kind + '"]');
      var li = l && l.querySelector('[data-id="' + CSS.escape(u.id) + '"]');
      if (li) (off ? li : li.querySelector('button') || li).focus();
    };
    // the ranked ids of a kind (removed ones left out) and how many of them are shown
    var ranked = function (kind) {
      return pool(kind).map(function (x) {
        return x.id;
      });
    };
    var commit = function (kind, ids, n) {
      wm.ed.order = wm.ed.order || {};
      wm.ed.count = wm.ed.count || {};
      if (kind !== 'abbr') {
        wm.ed.order[kind] = ids;
        wm.ed.count[kind] = Math.max(0, n);
      }
      saveEd();
      wm.draw(kind);
      undoUi(kind);
    };
    // ↓ in Words / Terms: the entry leaves the list (and its mark the text) and heads the off-list; ↑ in the off-list: it joins the
    // list (its mark appears); the number per 1000 words follows. × removes an entry from either list (Undo puts it back)
    wm.move = function (kind, id, down) {
      var L = ranked(kind),
        n = shown(kind).length,
        i = L.indexOf(id);
      if (i < 0 || (down ? i >= n : i < n)) return;
      push(kind, 'mv', id);
      L.splice(i, 1);
      L.splice(down ? n - 1 : n, 0, id);
      commit(kind, L, n + (down ? -1 : 1));
      note(T(down ? 'Moved to the off-list: {w}' : 'Moved to the list: {w}', { w: nameOf(id) }));
    };
    wm.remove = function (kind, id) {
      var L = ranked(kind),
        n = shown(kind).length,
        i = L.indexOf(id),
        off = i >= n;
      push(kind, 'rm', id);
      wm.ed.removed = (wm.ed.removed || []).concat(id);
      if (kind === 'abbr' || i < 0) {
        saveEd();
        undoUi(kind);
      } else
        commit(
          kind,
          L.filter(function (v) {
            return v !== id;
          }),
          off ? n : n - 1
        );
      note(T('Removed from the list: {w}', { w: nameOf(id) }));
    };
    var moveBtn = function (x, down) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'wmv';
      b.dataset.dir = down ? 'down' : 'up';
      b.textContent = down ? '↓' : '↑';
      b.setAttribute(
        'aria-label',
        T(down ? 'Move “{w}” to the off-list' : 'Move “{w}” to the list', { w: x.e.l || x.e.w })
      );
      b.title = T(
        down
          ? 'Takes this entry out of the list and its mark out of the text at once; Undo puts it back.'
          : 'Puts this entry into the list and marks it in the text at once; Undo takes it back.'
      );
      return b;
    };
    var delBtn = function (x) {
      // a boxed 🗑, never an unboxed ×; its name in the tooltip and the aria-label (ui-template §10.2: a button that deletes data)
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'wdel';
      b.innerHTML = TRASH;
      b.title = T('Remove') + ' (' + (MAC ? '⌫' : 'Del') + ')';
      b.setAttribute('aria-label', T('Remove “{w}” from the list', { w: x.e.l || x.e.w }));
      return b;
    };
    // the order without dragging (a touch screen has no ⌥↑ ⌥↓ and HTML drag and drop does not work there; WCAG 2.5.7, Gemini 19):
    // ▲ ▼ on a touch screen
    var ordBtn = function (x, d) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'word-ord';
      b.dataset.d = d;
      b.textContent = d < 0 ? '▲' : '▼';
      b.setAttribute('aria-label', T(d < 0 ? 'Move Up' : 'Move Down') + ': ' + (x.e.l || x.e.w));
      b.title = T('Changes the order of the off-list: the entries higher up come into the list first (⌥↑ ⌥↓)');
      return b;
    };
    var reorder = function (li, d) {
      var kind = li.parentElement.dataset.kind,
        ids = idsOf(kind),
        i = ids.indexOf(li.dataset.id),
        j = i + d;
      if (j < 0 || j >= ids.length) return false;
      push(kind, 'mv', li.dataset.id);
      ids.splice(j, 0, ids.splice(i, 1)[0]);
      setOrder(kind, ids);
      note(T('Moved “{w}” to place {n}', { w: nameOf(li.dataset.id), n: j + 1 }));
      return byId('wall-' + kind + '-l').children[j];
    };
    wm.draw = function (kind) {
      var ol = byId('wall-' + kind + '-l');
      if (!ol) return;
      var L = wm.all(kind);
      ol.textContent = '';
      var n = byId('wall-' + kind + '-n');
      if (n) n.textContent = '(' + L.length + ')';
      L.forEach(function (x) {
        var li = document.createElement('li');
        li.dataset.id = x.id;
        li.tabIndex = 0;
        li.draggable = true;
        var g = document.createElement('span');
        g.className = 'wgrip';
        g.setAttribute('aria-hidden', 'true');
        g.textContent = '≡';
        var s = document.createElement('span');
        s.className = 'wlb';
        s.append(ordBtn(x, -1), ordBtn(x, 1), moveBtn(x, false), delBtn(x));
        li.append(g, wm.row(x.e, false, x.p ? langAt(x.p) : ''), s);
        ol.appendChild(li);
      });
    };
    // a new place inside the off-list (≡ dragged, ⌥↑ ⌥↓): the shown ones keep theirs
    var setOrder = function (kind, offIds) {
      var L = ranked(kind),
        n = shown(kind).length;
      commit(kind, L.slice(0, n).concat(offIds), n);
    };
    var idsOf = function (kind) {
      return [].map.call(byId('wall-' + kind + '-l').children, function (l) {
        return l.dataset.id;
      });
    };
    // the panels and chips this instance made: its handlers act on them only (a page may hold more than one instance)
    var mine = new WeakSet(),
      own = function (el) {
        var p = el && el.closest('.wpan');
        return !!p && mine.has(p);
      };
    function listenLists() {
      document.addEventListener('click', function (e) {
        var c = e.target.closest('.wallbtn');
        if (c && !(listsEl && listsEl.contains(c))) c = null;
        if (c) {
          var on = c.getAttribute('aria-expanded') !== 'true',
            d = byId(c.getAttribute('aria-controls'));
          c.setAttribute('aria-expanded', on);
          d.hidden = !on;
          if (on && c.dataset.kind) wm.draw(c.dataset.kind);
          if (on) wm.open_(d);
          return;
        }
        var rq = e.target.closest('.wpan[data-req] .wdel');
        if (rq && own(rq)) {
          var rli = rq.closest('li'),
            rul = rli.parentElement,
            rat = [].indexOf.call(rul.children, rli);
          wm.unrequest(rli.dataset.id);
          var rul2 = document.querySelector('.wpan[data-req] ul.wreqs'),
            rnx = rul2 && rul2.children[Math.min(rat, rul2.children.length - 1)];
          var rf = rnx ? rnx.querySelector('.wdel') : byId('wl-req');
          if (rf) {
            if (!rnx) rf.tabIndex = -1;
            rf.focus();
          }
          return;
        }
        var x = e.target.closest('.wpan .wdel, .wpan .wmv');
        if (x && own(x)) {
          var li = x.closest('li'),
            list = li.parentElement,
            kind = list.dataset.kind || list.dataset.list,
            at = [].indexOf.call(list.children, li);
          var cls = x.className;
          if (x.classList.contains('wmv')) wm.move(kind, li.dataset.id, x.dataset.dir === 'down');
          else wm.remove(kind, li.dataset.id);
          var nx = list.children[Math.min(at, list.children.length - 1)]; // the row now at that place (the same button), else Undo
          var f = nx
            ? nx.querySelector('.' + cls.split(' ')[0]) || nx
            : byId((list.dataset.kind ? 'wall-' : 'wl-') + kind + '-u');
          if (f) f.focus();
          return;
        }
        var gb = e.target.closest('.wpan .wgo, .wpan .wract');
        if (gb && own(gb)) {
          var gl = gb.closest('li');
          if (gb.classList.contains('wgo')) {
            wm.goTo(gl.dataset.k, gl.dataset.w, e.detail === 0);
            return;
          }
          var ra = RACT.filter(function (a) {
              return a.id === gb.dataset.act;
            })[0],
            rx =
              ra &&
              wm.marked(gl.parentElement.dataset.list).filter(function (q) {
                return q.id === gl.dataset.id;
              })[0];
          if (rx)
            try {
              ra.run(ra.item ? ra.item(rx) : wm.rowItem(rx), rx);
            } catch (er) {
              console.error(er);
            }
          return;
        }
        var o2 = e.target.closest('.wpan .word-ord');
        if (o2 && own(o2)) {
          var row = reorder(o2.closest('li'), +o2.dataset.d);
          if (row) {
            var f2 = row.querySelector('.word-ord[data-d="' + o2.dataset.d + '"]');
            (f2 || row).focus();
          }
          return;
        }
        var u = e.target.closest('.wpan .wundo');
        if (u && own(u)) {
          wm.undo(u.id.replace(/^wa?l+-/, '').replace(/-u$/, ''));
          return;
        }
        var ab = e.target.closest('.wpan .wselact');
        if (ab && own(ab)) runAct(ab.dataset.act, ab.closest('.wpan').dataset.list);
      });
      document.addEventListener('change', function (e) {
        var c = e.target,
          p = c.closest && c.closest('.wpan[data-list]');
        if (!p || !own(c)) return;
        var kind = p.dataset.list,
          S = selOf(kind);
        if (c.classList.contains('wselall')) {
          var on = c.checked;
          S.clear();
          if (on)
            wm.marked(kind).forEach(function (x) {
              S.add(x.id);
            });
          syncSel(kind);
        } else if (c.classList.contains('wselrow')) {
          var id = c.closest('li').dataset.id;
          if (c.checked) S.add(id);
          else S.delete(id);
          syncSel(kind);
        }
      });
      document.addEventListener(
        'keydown',
        function (e) {
          // ⌘A / Ctrl+A in a selectable list: every entry (again: none)
          var p = e.target.closest && e.target.closest('.wpan[data-list]');
          if (
            !p ||
            !mine.has(p) ||
            !p.querySelector('.wselall') ||
            (e.key || '').toLowerCase() !== 'a' ||
            !(e.metaKey || e.ctrlKey) ||
            e.shiftKey ||
            e.altKey
          )
            return;
          if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'checkbox') return;
          e.preventDefault();
          var a = p.querySelector('.wselall');
          a.checked = !(a.checked && !a.indeterminate);
          a.dispatchEvent(new Event('change', { bubbles: true }));
        },
        true
      );
      document.addEventListener(
        'keydown',
        function (e) {
          var p = e.target.closest && e.target.closest('.wpan[data-kind], .wpan[data-list]');
          if (
            !p ||
            !mine.has(p) ||
            (e.key || '').toLowerCase() !== 'z' ||
            !(e.metaKey || e.ctrlKey) ||
            e.shiftKey ||
            e.altKey
          )
            return;
          e.preventDefault();
          e.stopPropagation();
          wm.undo(p.dataset.kind || p.dataset.list);
        },
        true
      );
      document.addEventListener(
        'keydown',
        function (e) {
          var li = e.target.closest && e.target.closest('.wpan ol.wcand li');
          if (!li || !own(li)) return;
          var kind = li.parentElement.dataset.kind;
          if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
            e.preventDefault();
            e.stopPropagation();
            var row = reorder(li, e.key === 'ArrowUp' ? -1 : 1);
            if (row) row.focus();
          } else if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            e.stopPropagation();
            li.querySelector('.wdel').click();
          }
        },
        true
      );
      var drag = null,
        dIds = null,
        dOrd = null;
      document.addEventListener('dragstart', function (e) {
        var li = e.target.closest && e.target.closest('.wpan ol.wcand li');
        if (!li || !own(li)) return;
        drag = li;
        dIds = idsOf(li.parentElement.dataset.kind).join('\n');
        dOrd = snap(li.parentElement.dataset.kind);
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', li.dataset.id);
        li.classList.add('wdrag');
      });
      document.addEventListener('dragover', function (e) {
        var li = e.target.closest && e.target.closest('.wpan ol.wcand li');
        if (!drag || !li || li.parentElement !== drag.parentElement) return;
        e.preventDefault();
        var r = li.getBoundingClientRect(),
          after = e.clientY - r.top > r.height / 2;
        if (li !== drag) li.parentElement.insertBefore(drag, after ? li.nextSibling : li);
      });
      document.addEventListener('dragend', function () {
        if (!drag) return;
        var kind = drag.parentElement.dataset.kind;
        drag.classList.remove('wdrag');
        var id = drag.dataset.id;
        drag = null;
        var ids = idsOf(kind);
        if (ids.join('\n') !== dIds) {
          var s_ = (UNDO[kind] = UNDO[kind] || []);
          s_.push({ t: 'mv', id: id, w: nameOf(id), ed: dOrd });
        }
        setOrder(kind, ids);
        var f = byId('wall-' + kind + '-l').querySelector('[data-id="' + CSS.escape(id) + '"]');
        if (f) f.focus();
      });
      // a Contents link to a list opens its chip's panel
      document.addEventListener(
        'click',
        function (e) {
          var a = e.target.closest('a[href^="#wall-"],a[href^="#wl-"]');
          if (!a) return;
          var b = document.querySelector('.wallbtn[aria-controls="' + a.getAttribute('href').slice(1) + '-p"]');
          if (b && b.getAttribute('aria-expanded') !== 'true') b.click();
        },
        true
      );
    }
    // The counts in the chips; the open candidate lists drawn again
    wm.counts = function () {
      document.querySelectorAll('.wallbtn').forEach(function (b) {
        var k = b.dataset.kind,
          l = b.dataset.list,
          n = byId(b.getAttribute('aria-controls').replace(/-p$/, '-n'));
        if (n)
          n.textContent =
            '(' + (b.dataset.req ? wm.requests().length : k ? wm.all(k).length : wm.marked(l).length) + ')';
        if (k && b.getAttribute('aria-expanded') === 'true') wm.draw(k);
      });
    };
    // Which lists the page shows: [{id, kind, name, n, all}] — the marked lists of the shown kinds that have entries (Abbreviations,
    // Terms, Words), then Off-list words and Off-list terms (the candidates not shown)
    wm.lists = function () {
      var out = [],
        on = wm.kinds();
      var want = cfg.lists || ['abbr', 'term', 'word', 'all-word', 'all-term', 'req'],
        nm = cfg.names || {};
      want.forEach(function (id) {
        if (id === 'req') {
          var nr = reqOn ? wm.requests().length : 0;
          if (nr) out.push({ id: 'wl-req', kind: 'req', name: nm.req || REQ_NAME, n: nr, req: true });
          return;
        }
        var all = id.indexOf('all-') === 0,
          k = all ? id.slice(4) : id;
        if (KINDS.indexOf(k) < 0 || (all && k === 'abbr')) return;
        var n = all ? (on.indexOf(k) >= 0 ? wm.all(k).length : 0) : wm.marked(k).length;
        if (n)
          out.push({
            id: (all ? 'wall-' : 'wl-') + k,
            kind: k,
            name: nm[id] || (all ? ALL_NAMES : LIST_NAMES)[k],
            n: n,
            all: all || undefined,
          });
      });
      return out;
    };
    // A list's panel content (for a host that places the lists itself, e.g. as tabs): the marked rows or the candidate list
    wm.panel = function (p, x) {
      p.classList.add('wpan');
      mine.add(p); // the list styles and handlers belong to the panel: no wrapper needed
      var h = document.createElement('h3');
      h.id = x.id;
      h.textContent = T(x.name);
      h.dataset.ui = x.name;
      p.append(h);
      if (x.req) {
        p.dataset.req = '1';
        var rh = document.createElement('p');
        rh.className = 'whelp';
        rh.textContent = T(
          'Words you asked a meaning for. They get it when the page is made again; a word that could not get one stays here with the reason. Remove takes a word off the list; Undo in the notice brings it back.'
        );
        var rl = document.createElement('ul');
        rl.className = 'wrows wreqs';
        rl.setAttribute('translate', 'no');
        p.append(rh, rl);
        drawReq(rl);
      } else if (x.all) {
        p.dataset.kind = x.kind;
        var help = document.createElement('p');
        help.className = 'whelp';
        help.textContent = cfg.candidateHelp
          ? cfg.candidateHelp(x.kind)
          : T(
              'Prepared but not marked in the text, the most useful first. ↑ puts one into the list above and marks it at once; Remove removes it; dragging ≡ or ⌥↑ ⌥↓ changes the order; Undo takes back each change in turn.'
            );
        var u = document.createElement('button');
        u.type = 'button';
        u.className = 'wundo';
        u.id = 'wall-' + x.kind + '-u';
        u.hidden = true;
        u.textContent = T('Undo');
        p.append(help, u);
        var ol = document.createElement('ol');
        ol.className = 'wcand';
        ol.id = 'wall-' + x.kind + '-l';
        ol.dataset.kind = x.kind;
        ol.setAttribute('translate', 'no');
        p.append(ol);
        undoUi(x.kind);
      } else {
        p.dataset.list = x.kind;
        var hp = document.createElement('p');
        hp.className = 'whelp';
        hp.textContent = T(
          x.kind === 'abbr'
            ? 'Remove removes an abbreviation from the list and its mark from the text at once; Undo puts it back.'
            : '↓ takes an entry out of the list and its mark out of the text at once (it goes to the off-list); Remove removes it; Undo takes back each change in turn.'
        );
        var uu = document.createElement('button');
        uu.type = 'button';
        uu.className = 'wundo';
        uu.id = 'wl-' + x.kind + '-u';
        uu.hidden = true;
        uu.textContent = T('Undo');
        p.append(hp, uu);
        var sb = selBar(x.kind);
        if (sb) p.append(sb);
        var ul = document.createElement('ul');
        ul.className = 'wrows';
        ul.dataset.list = x.kind;
        ul.setAttribute('translate', 'no');
        p.append(ul);
        if (p.hidden) ul.dataset.lazy = '1';
        else wm.renderList(ul, x.kind); // a closed list is drawn when it opens
        undoUi(x.kind);
      }
      return p;
    };
    // The lists at the end of a document: a row of chips, each opening and closing its list (el gets class "wall"). Hook 2: the
    // host's cfg.contents(lists) adds a Contents heading per list ([{id, name (English, for T), n}])
    var listsEl = null,
      builtSig = ''; // builtSig: the lists drawn last (a request that makes or empties Requested draws them again)
    wm.buildLists = function (el) {
      listsEl = el || listsEl;
      if (!listsEl) return [];
      var open = {};
      listsEl.querySelectorAll('.wallbtn[aria-expanded="true"]').forEach(function (b) {
        open[b.getAttribute('aria-controls')] = 1;
      });
      listsEl.classList.add('wall');
      listsEl.textContent = '';
      var L = wm.lists(),
        chips = document.createElement('div');
      chips.className = 'wallb';
      listsEl.append(chips);
      builtSig = L.map(function (x) {
        return x.id;
      }).join();
      // one host action for every list edit together (Bilingual Reader: Apply in Bilingual Reader): cfg.listActions() -> HTML
      if (cfg.listActions && L.length) {
        var acts = document.createElement('div');
        acts.className = 'wacts';
        acts.innerHTML = cfg.listActions();
        listsEl.append(acts);
      }
      L.forEach(function (x) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'wallbtn';
        b.title = T('Shows or hides this list.');
        if (x.all) b.dataset.kind = x.kind;
        else if (x.req) b.dataset.req = '1';
        else b.dataset.list = x.kind;
        var on = !!open[x.id + '-p'];
        b.setAttribute('aria-expanded', String(on));
        b.setAttribute('aria-controls', x.id + '-p');
        var s = document.createElement('span');
        s.textContent = T(x.name);
        s.dataset.ui = x.name;
        var n = document.createElement('span');
        n.className = 'wln';
        n.id = x.id + '-n';
        n.textContent = '(' + x.n + ')';
        b.append(s, ' ', n);
        chips.append(b);
        var p = document.createElement('div');
        p.className = 'wpan';
        p.id = x.id + '-p';
        p.hidden = !on;
        listsEl.append(wm.panel(p, x));
        if (on && x.all) wm.draw(x.kind);
      });
      listsEl.hidden = !L.length;
      if (cfg.contents) cfg.contents(L);
      return L;
    };
    // Print and PDF (hook 5: the host calls these around printing): the marked lists chosen in the print options open, the
    // others hide; an open off-list prints as it is
    var printed = null;
    wm.beforePrint = function () {
      if (PRW) return; // the print module's parts do it (printWith)
      var kinds = wm.printKinds();
      printed = [];
      document.querySelectorAll('.wpan').forEach(function (p) {
        var on = p.dataset.list ? kinds.indexOf(p.dataset.list) >= 0 : !p.hidden;
        printed.push([p, p.hidden]);
        p.hidden = !on;
        if (on) wm.open_(p);
      });
    };
    wm.afterPrint = function () {
      (printed || []).forEach(function (x) {
        x[0].hidden = x[1];
      });
      printed = null;
    };
    // Print… of the print module (yazdirma-modulu): every list is an ordinary part of its one "Include in print" list (the dialog's
    // draft: kept only with Print…): Abbreviations, Terms and Words on offer whenever the page has them; an off-list and Requested only
    // while open (as before: an open list prints as it is). A closed list chosen for print opens for print and closes again after;
    // a list left out goes with its heading. The choice is the print module's (Reset All Settings… resets it); the earlier choice of
    // this module (wordPrintOff) is carried over once
    var PRW = null;
    // the rows of a list for a print of some sections only (the print module's part.rows): [row, place, further places …], the entry's own place first, then every
    // text of the page its word stands in, by the matcher of the marks (a list that is not marked too). A list not drawn yet is drawn
    function rowsOf(P, x) {
      if (!x) return [];
      var out = [],
        L = x.req
          ? wm.requests().map(function (q) {
              return { id: q.id, k: q.k, e: { w: q.w } };
            })
          : pool(x.kind),
        M = byLang(L),
        at = {};
      segments().forEach(function (g) {
        var m = M[short(g.lang)];
        if (m)
          m.find(textOf(g.k)).forEach(function (h) {
            var a = (at[h[2].id] = at[h[2].id] || []);
            if (a.indexOf(g.el) < 0) a.push(g.el);
          });
      });
      P.forEach(function (p) {
        wm.open_(p);
        if (x.all && !p.querySelector('li')) wm.draw(x.kind);
        p.querySelectorAll('li[data-id]').forEach(function (li) {
          var id = li.dataset.id,
            k = id.split('|')[0],
            own = placeOf(k, id.slice(k.length + 1));
          out.push(
            [li, own || null].concat(
              (at[id] || []).filter(function (el) {
                return el !== own;
              })
            )
          );
        });
      });
      return out;
    }
    wm.printWith = function (PR) {
      if (!PR || !PR.part) return wm;
      PRW = PR;
      var want = cfg.lists || ['abbr', 'term', 'word', 'all-word', 'all-term', 'req'];
      want.forEach(function (w, i) {
        var lid = w === 'req' ? 'wl-req' : (w.indexOf('all-') === 0 ? 'wall-' : 'wl-') + w.replace(/^all-/, ''),
          keep = [];
        var cur = function () {
          return (
            wm.lists().filter(function (x) {
              return x.id === lid;
            })[0] || null
          );
        };
        var panels = function () {
          var x = cur();
          if (!x) return [];
          return [].slice
            .call(
              document.querySelectorAll(
                x.req
                  ? '.wpan[data-req]'
                  : x.all
                    ? '.wpan[data-kind="' + x.kind + '"]'
                    : '.wpan[data-list="' + x.kind + '"]'
              )
            )
            .filter(function (p) {
              return mine.has(p);
            });
        };
        PR.part({
          id: 'words-' + lid,
          order: 100 + i,
          default: true,
          label: function () {
            var x = cur();
            return x ? T(x.name) : lid;
          },
          elements: panels,
          when: function () {
            var x = cur();
            if (!x) return false;
            return x.all || x.req
              ? panels().some(function (p) {
                  return !p.hidden;
                })
              : true;
          },
          before: function () {
            keep = panels().map(function (p) {
              var h = p.hidden;
              p.hidden = false;
              wm.open_(p);
              var x = cur();
              if (x && x.all && h) wm.draw(x.kind);
              return [p, h];
            });
          },
          after: function () {
            keep.forEach(function (x) {
              x[0].hidden = x[1];
            });
            keep = [];
          },
          rows: function () {
            return rowsOf(panels(), cur());
          },
        });
      });
      // a heading of a list that says its number of entries ("Terms (42)": a host's own heading with the list's id) says the number of rows printed
      var said = [];
      if (PR.on) {
        PR.on('before', function () {
          wm.lists().forEach(function (x) {
            var h = byId(x.id),
              t = h && h.lastChild,
              P = [].filter.call(
                document.querySelectorAll(
                  x.req
                    ? '.wpan[data-req]'
                    : x.all
                      ? '.wpan[data-kind="' + x.kind + '"]'
                      : '.wpan[data-list="' + x.kind + '"]'
                ),
                function (p) {
                  return mine.has(p) && !p.closest('.prn-off');
                }
              )[0];
            if (!P || !t || t.nodeType !== 3 || !/\(\d+\)\s*$/.test(t.nodeValue)) return;
            said.push([t, t.nodeValue]);
            t.nodeValue = t.nodeValue.replace(
              /\(\d+\)\s*$/,
              '(' + P.querySelectorAll('li[data-id]:not(.prn-off)').length + ')'
            );
          });
        });
        PR.on('after', function () {
          said.forEach(function (x) {
            x[0].nodeValue = x[1];
          });
          said = [];
        });
      }
      var off = list('wordPrintOff') || [];
      if (off.length) {
        off.forEach(function (k) {
          if (
            PR.parts().some(function (p) {
              return p.id === 'words-wl-' + k;
            })
          )
            PR.set('words-wl-' + k, false);
        });
        store.set('wordPrintOff', '');
      }
      return wm;
    };

    // ---- the Words settings tab (hook 1: the host gives the mount point) --------------------------------------------------------
    // Rows in the template's form (ui-template.md 10.4: label | control; switches for on/off), only the choices this page has:
    // Show meaning, Word box position, the kinds marked, the text languages marked. Kept in this browser (cfg.store); the page's
    // data brings the defaults. onChange: the marks and the lists follow at once
    var langName = function (l) {
      if (cfg.langNames && cfg.langNames[l]) return cfg.langNames[l];
      try {
        return new Intl.DisplayNames([uiLang()], { type: 'language' }).of(l) || l;
      } catch (e) {
        return l.toUpperCase();
      }
    };
    var selRow = function (id, label, title, opts, val) {
      return (
        '<label class="sel" id="' +
        id +
        'row" title="' +
        esc(T(title)) +
        '"><span>' +
        esc(T(label)) +
        '</span> <select id="' +
        id +
        '">' +
        opts
          .map(function (o) {
            return (
              '<option value="' +
              o[0] +
              '"' +
              (o[0] === val ? ' selected' : '') +
              (o[2] ? ' title="' + esc(T(o[2])) + '"' : '') +
              '>' +
              esc(T(o[1])) +
              '</option>'
            );
          })
          .join('') +
        '</select></label>'
      );
    };
    var swRow = function (id, label, on, title) {
      return (
        '<label class="sel swrow"' +
        (title ? ' title="' + esc(T(title)) + '"' : '') +
        '><span>' +
        esc(label) +
        '</span> <input id="' +
        id +
        '" type="checkbox" role="switch"' +
        (on ? ' checked' : '') +
        '></label>'
      );
    };
    var setEl = null;
    wm.settings = function (el) {
      setEl = el || setEl;
      if (!setEl) return;
      var shows = [
        ['hover', 'Hover'],
        ['alt', 'Hover with ⌥'],
        ['dblclick', 'Double-Click'],
      ].filter(function (o) {
        return allowed().indexOf(o[0]) >= 0;
      });
      // groups as in macOS System Settings: a bold header above a rounded box, the rows inside with thin dividers (ui-template.md §3)
      var grp = function (head, rows) {
        return rows
          ? (head ? '<p class="wm-gh">' + esc(T(head)) + '</p>' : '') + '<div class="wm-group">' + rows + '</div>'
          : '';
      };
      var h =
        '<div class="wm-settings">' +
        grp(
          'Word box',
          selRow(
            'wshow',
            'Show meaning',
            "Decides how a word's meaning opens, so that it appears only when you want it; on a touch screen a double tap always opens it.",
            shows,
            wm.show()
          ) +
            selRow(
              'wpos',
              'Word box position',
              "Decides where the box opens when a word's meaning is shown, so that it does not cover the sentence you are reading.",
              [
                ['auto', 'Auto'],
                ['below', 'Below the Word'],
                ['above', 'Above the Word'],
                [
                  'right',
                  'Right of the Word',
                  "In the free space right of the text, at the word's line; without that space: Auto",
                ],
              ],
              wm.pos()
            )
        );
      var has = {};
      ['items', 'more'].forEach(function (g) {
        var v = D[g] || {};
        for (var key in v)
          (v[key] || []).forEach(function (e) {
            if (e) has[kindOf(e)] = 1;
          });
      });
      var ks = ['word', 'term', 'abbr'].filter(function (k) {
        return kindsOf(D).indexOf(k) >= 0 && has[k];
      });
      var g = '';
      if (ks.length) {
        ks.forEach(function (k) {
          g += swRow(
            'wkind-' + k,
            T(SWITCH_NAMES[k]),
            wm.kinds().indexOf(k) >= 0,
            'Marks these in the text and lists them at the end; switched off they leave the page but stay in the file.'
          );
        });
      }
      // how many per 1000 words: live, up to the candidates the file holds (no rebuild, no AI request)
      var nums = ['word', 'term'].filter(function (k) {
        return wm.kinds().indexOf(k) >= 0 && pool(k).length;
      });
      nums.forEach(function (k) {
        var W = wm.wordCount(),
          cnt = (wm.ed.count || {})[k],
          mx = Math.ceil((pool(k).length * 1000) / W);
        var v =
          typeof cnt === 'number' ? Math.round((cnt * 1000) / W) : wm.per1000(k) == null ? perOf(k) : wm.per1000(k); // after moves: the lists' own number
        g +=
          '<div class="sel wm-per" id="wper-' +
          k +
          'row" title="' +
          esc(
            T(
              'Marks more or fewer of the prepared words at once, without making the file again; it cannot go above what the file holds.'
            )
          ) +
          '"><label for="wper-' +
          k +
          '">' +
          esc(T(PER_NAMES[k])) +
          // − [ value ] + as every number of the settings (web-uygulama-standartlari.md §4); the settings module's classes, the fallback in word-meanings.css
          '</label><span class="wm-num spm-num"><button type="button" class="spm-sb" data-per="' +
          k +
          '" data-d="-1" aria-label="' +
          esc(T('Decrease')) +
          '">−</button><span class="spm-val"><input id="wper-' +
          k +
          '" type="number" min="0" max="' +
          mx +
          '" step="1" value="' +
          v +
          '"></span><button type="button" class="spm-sb" data-per="' +
          k +
          '" data-d="1" aria-label="' +
          esc(T('Increase')) +
          '">+</button></span></div>';
      });
      h += grp('Show meanings of selected words in the text', g);
      var tls = wm.textLangs();
      if (tls.length > 1) {
        g = '';
        tls.forEach(function (l) {
          g += swRow(
            'wlang-' + l,
            langName(l),
            wm.shownLangs().indexOf(l) >= 0,
            'Marks and lists the words of this text language; the other languages are not affected.'
          );
        });
        h += grp('Show meanings for texts in', g);
      }
      h += '</div>';
      setEl.innerHTML = h;
      setEl.querySelectorAll('[data-per]').forEach(function (b) {
        b.addEventListener('click', function () {
          var i = byId('wper-' + b.dataset.per);
          i.value = String((+i.value || 0) + +b.dataset.d);
          i.dispatchEvent(new Event('change', { bubbles: true }));
        });
      });
      byId('wshow').addEventListener('change', function () {
        store.set('wordShow', this.value);
        tipText();
        if (cfg.onChange) cfg.onChange('show');
      });
      byId('wpos').addEventListener('change', function () {
        store.set('wordPos', this.value);
        if (cfg.onChange) cfg.onChange('pos');
      });
      nums.forEach(function (k) {
        byId('wper-' + k).addEventListener('change', function () {
          var v = Math.max(0, Math.min(+this.max, Math.round(+this.value || 0)));
          this.value = v;
          store.set('wordsPer1000:' + k, String(v));
          if (wm.ed.count && k in wm.ed.count) {
            delete wm.ed.count[k];
            keepEd();
            ver++;
          } // the number rules again
          wm.remark();
          wm.printOptions();
          if (cfg.onChange) cfg.onChange('count');
        });
      });
      ks.forEach(function (k) {
        byId('wkind-' + k).addEventListener('change', function () {
          var off = (list('wordKindsOff') || []).filter(function (x) {
            return x !== k;
          });
          if (!this.checked) off.push(k);
          store.set('wordKindsOff', off.join(','));
          wm.refresh();
          if (cfg.onChange) cfg.onChange('kinds');
        });
      });
      tls.forEach(function (l) {
        var i = byId('wlang-' + l);
        if (!i) return;
        i.addEventListener('change', function () {
          var off = (list('wordLangsOff') || []).filter(function (x) {
            return x !== l;
          });
          if (!this.checked) off.push(l);
          store.set('wordLangsOff', off.join(','));
          wm.refresh();
          if (cfg.onChange) cfg.onChange('langs');
        });
      });
    };
    // The ⓘ topics of the Words tab (ui-template.md 10.8): [name, text] in the order of the rows; the host's ⓘ box shows them
    // (Bilingual Reader: the ⓘ in the Settings title bar), or wm.infoHTML() for a host that has none
    wm.info = function () {
      var t = [
        [
          'Show meaning',
          T(
            '[[Hover]]: rest the pointer on a marked word (dotted underline; bold where it stands first in a section); [[Hover with ⌥]]: only while Option is held; [[Double-Click]]: only on a double-click. On a phone: double-tap.'
          ),
        ],
        [
          'Word box position',
          T('[[Auto]]: under or above the whole sentence, so the sentence stays readable.') +
            ' ' +
            T(
              "[[Right of the Word]]: in the free space right of the text (of its column when two languages stand side by side), at the word's line; without that space as Auto."
            ),
        ],
        [
          'Show meanings of selected words in the text',
          T('Switched off, a kind is neither marked nor listed; the file keeps it.'),
        ],
        [
          'Words per 1000 words',
          T(
            'Takes more or fewer words from the ones the file prepared, at once; more than those needs the file made again.'
          ),
        ],
      ];
      if (wm.textLangs().length > 1)
        t.push(['Show meanings for texts in', T('The text languages whose words are marked and listed.')]);
      t.push([
        'Explanation language',
        T(
          "The language of the meanings, of a term's equivalent and of the example's translation; chosen when the file is made."
        ),
      ]);
      // the scope sentence only on request (infoScope): a host whose ⓘ box starts with its own scope sentence leaves it off
      return {
        title: 'Words',
        topics: t,
        note: cfg.infoScope ? T('Settings on this tab apply to every page opened in this browser.') : '',
      };
    };
    wm.infoHTML = function () {
      var i = wm.info(),
        b = function (s) {
          return esc(s).replace(/\[\[(.+?)\]\]/g, function (m, x) {
            return '<b>' + x + '</b>';
          });
        };
      return (
        (i.note ? '<p>' + esc(i.note) + '</p>' : '') +
        i.topics
          .map(function (x) {
            return '<p><b>' + esc(T(x[0])) + '</b> — ' + b(x[1]) + '</p>';
          })
          .join('')
      );
    };
    // The print options of a page without the print module (hook 5: the host gives a mount point): which marked lists go into print
    // and PDF, kept at once. A page with the print module uses printWith (its parts); a slot of that module's window stays empty then.
    // Inside the print window without printWith the choice is a draft like the window's own: kept only with Print… (the returned
    // {commit, cancel}), Cancel, Esc and an outside click leave it as it was
    var prEl = null;
    wm.printOptions = function (el) {
      if (
        PRW &&
        ((el && el.closest && el.closest('.prn-dlg')) || (!el && prEl && prEl.closest && prEl.closest('.prn-dlg')))
      ) {
        if (el) {
          el.hidden = true;
          el.textContent = '';
        }
        return { commit: function () {}, cancel: function () {} };
      } // the lists are the print module's parts
      prEl = el || prEl;
      if (!prEl) return;
      var draft = !!(prEl.closest && prEl.closest('.prn-dlg'));
      var write = function () {
        var off = [];
        wm.lists()
          .filter(function (x) {
            return !x.all && !x.req;
          })
          .forEach(function (x) {
            var c = prEl.querySelector('#wprint-' + x.kind);
            if (c && !c.checked) off.push(x.kind);
            else if (!c && wm.printKinds().indexOf(x.kind) < 0) off.push(x.kind);
          });
        store.set('wordPrintOff', off.join(','));
      };
      var L = wm.lists().filter(function (x) {
        return !x.all && !x.req;
      });
      prEl.hidden = !L.length;
      prEl.innerHTML = L.length
        ? '<fieldset class="wm-print"><legend>' +
          esc(T('Include in print')) +
          '</legend>' +
          L.map(function (x) {
            return (
              '<label><input type="checkbox" id="wprint-' +
              x.kind +
              '"' +
              (wm.printKinds().indexOf(x.kind) >= 0 ? ' checked' : '') +
              '> ' +
              esc(T(x.name)) +
              '</label>'
            );
          }).join('') +
          '</fieldset>'
        : '';
      L.forEach(function (x) {
        prEl.querySelector('#wprint-' + x.kind).addEventListener('change', function () {
          if (draft) return;
          var off = (list('wordPrintOff') || []).filter(function (k) {
            return k !== x.kind;
          });
          if (!this.checked) off.push(x.kind);
          store.set('wordPrintOff', off.join(','));
        });
      });
      return {
        commit: function () {
          if (draft && prEl && prEl.isConnected) write();
        },
        cancel: function () {},
      };
    };
    // After a change of the reader's choices: marks, lists, print options and the settings drawn again
    wm.refresh = function () {
      fresh = false;
      var o = wm.isOpen();
      if (o) wm.close();
      wm.unmark();
      wm.mark();
      wm.buildLists();
      wm.printOptions();
    };
    // A new interface language: the texts the module made, again
    wm.relabel = function () {
      wm.buildLists();
      wm.printOptions();
      wm.settings();
      Object.keys(UNDO).forEach(undoUi);
      tipText();
      var b = PP && PP.el; // the word popover: its Close and the host's buttons in the new language (Codex 39)
      if (b) {
        var x = b.querySelector('.wpop-close');
        if (x) x.setAttribute('aria-label', T('Close'));
        (cfg.actions || []).forEach(function (a) {
          var e = b.querySelector('[data-act="' + a.id + '"]');
          if (!e) return;
          e.textContent = T(a.label);
          if (a.title) e.title = T(a.title);
        });
        syncActs();
        if (wm.isOpen() && wm.current && wm.current.info) wm.fill(wm.current.info);
      }
    };

    listen();
    listenLists();
    if (cfg.firstNote) {
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wm.firstNote);
      else wm.firstNote();
    }
    if (!cfg.t && !cfg.uiLang && !cfg.lang && window.MutationObserver) {
      new MutationObserver(function () {
        wm.relabel();
      }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    }
    return wm;
  }

  // The word popover's markup: the host's buttons (actions: [{id, label}]) at its foot; u: a prefix of the one id it needs (its name)
  function boxHTML(actions, T, u) {
    T =
      T ||
      function (s) {
        return s;
      };
    u = u || 'wm' + Math.random().toString(36).slice(2, 7);
    return (
      '<div class="wpop" aria-labelledby="' +
      u +
      '-w"><button class="wx wpop-close" type="button" aria-label="' +
      esc(T('Close')) +
      '">×</button><p class="wph"><b id="' +
      u +
      '-w" class="whw wpop-w"></b></p><div class="wpin"><p class="wmn wpop-m"></p><p class="wle wpop-o" hidden></p>' +
      '<p class="wpop-s"></p><p class="wpop-t"></p><div class="wex wpop-x" hidden></div>' +
      ((actions || []).length
        ? '<div class="lv">' +
          actions
            .map(function (a) {
              return (
                '<button id="' +
                esc(a.id) +
                '" data-act="' +
                esc(a.id) +
                '" type="button">' +
                esc(T(a.label)) +
                '</button>'
              );
            })
            .join('') +
          '</div>'
        : '') +
      '</div></div>'
    );
  }

  return {
    create: create,
    boxHTML: boxHTML,
    clean: clean,
    kindOf: kindOf,
    hasWord: hasWord,
    langsOf: langsOf,
    kindsOf: kindsOf,
    KINDS: KINDS,
    LIST_NAMES: LIST_NAMES,
    ALL_NAMES: ALL_NAMES,
    SKIP: SKIP,
    TEXT: [],
  };
})();
