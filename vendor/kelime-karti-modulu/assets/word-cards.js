// word-cards.js - the page part of the word cards module (kelime-karti-modulu skill): the words and terms a reader picks on a page,
// kept per page in the browser, and the word box's Add to Word Cards (added through the word meanings module's actions hook, so it
// is there only when this file is on the page), and the Word Cards list: each picked word with its sentence, Remove (Undo), Copy for an
// AI, Clear List… and the host's own buttons. Writing the cards themselves is the module's Python part (word_cards): an AI engine or
// an agent; a host sends the picked items there (Bilingual Reader: its app) or offers them to copy for an AI.
// One global: WordCards. Needs PageCore for the list (notices, dialog, copy). No network. README.md of the skill: API and embedding.
var WordCards = (function () {
  'use strict';
  var VERSION = '1.10.0';
  var KEY = 'cards';
  var TEXT = []; // [[en, tr, de]] (word-cards-text.json, pushed by head(); Gemini 33: the buttons in the page's language)
  var PC = window.PageCore || null;
  var esc = function (x) {
    return String(x == null ? '' : x).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  };
  var clean = function (x) {
    return window.WordMeanings && WordMeanings.clean
      ? WordMeanings.clean(x || '')
      : String(x || '')
          .replace(/\s+/g, ' ')
          .trim();
  };
  var TRASH =
    '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4.5h11M6.3 4.5V2.8h3.4v1.7M4 4.5l.7 8.7h6.6l.7-8.7M6.7 6.8v4.4M9.3 6.8v4.4"/></svg>';

  // cfg: {store: {get(k), set(k, v)} (default localStorage), key (default 'cards@<this page's path>': each page its own list; a key
  // given here is used as it is, e.g. one list shared on purpose), t(s, vars), onChange(items)}
  function create(cfg) {
    cfg = cfg || {};
    var store = cfg.store || {
      get: function (k) {
        try {
          return localStorage.getItem(k);
        } catch (e) {
          return null;
        }
      },
      set: function (k, v) {
        try {
          localStorage.setItem(k, v);
          return true;
        } catch (e) {
          return false;
        }
      },
    };
    var key = cfg.key || KEY + '@' + (PC ? PC.pagePath() : location.pathname || ''),
      old = cfg.key || !PC || !PC.oldPath() ? '' : KEY + '@' + PC.oldPath(); // old: the key as an older version wrote it, read once
    // the host's translator, else the module's own table in the page's language (the page core's), else the English text
    var T =
      cfg.t ||
      function (s, o) {
        return PC
          ? PC.T(TEXT, s, o)
          : String(s).replace(/\{(\w+)\}/g, function (m, k) {
              return o && k in o ? o[k] : m;
            });
      };
    // a stored list without its broken words (null, no word): the sound ones stay, a field that is no text goes
    var mend = function (a, lost) {
      return a.filter(function (x) {
        if (!x || typeof x.w !== 'string' || !x.w.trim()) {
          lost();
          return false;
        }
        ['lang', 's', 't', 'tl', 'l', 'm', 'k', 'x'].forEach(function (f) {
          if (x[f] != null && typeof x[f] !== 'string') {
            lost();
            delete x[f];
          }
        });
        return true;
      });
    };
    var broken = false,
      good = function (a) {
        broken = false;
        return Array.isArray(a)
          ? mend(a, function () {
              broken = true;
            })
          : [];
      },
      idOf = function (a) {
        return a.w.toLowerCase() + '|' + (a.lang || '');
      };
    var items = [],
      wc = { items: items },
      bad = null;
    var setItems = function (a) {
      items.length = 0;
      a.forEach(function (x) {
        items.push(x);
      });
    };
    // the list as a record of the page core: read again before every write. Another open copy of this page may have changed it: a word only here is new and
    // stays, one only there is taken over, one taken off on either side goes
    function merge(theirs, was) {
      var W = new Set(good(was).map(idOf)),
        M = new Set(items.map(idOf)),
        A = good(theirs),
        T = new Set(A.map(idOf));
      setItems(
        A.filter(function (x) {
          return M.has(idOf(x)) || !W.has(idOf(x));
        }).concat(
          items.filter(function (x) {
            return !W.has(idOf(x)) && !T.has(idOf(x));
          })
        )
      );
    }
    var rec =
      PC && PC.record
        ? PC.record(key, {
            store: cfg.store,
            page: true,
            valid: Array.isArray,
            mend: mend,
            value: function () {
              return items;
            },
            merge: merge,
            clear: function (was) {
              merge([], was);
            },
            changed: function () {
              changed();
            },
            failed: notKept,
            unreadable: function () {
              setTimeout(function () {
                if (PC.notify)
                  PC.notify(T('Some Word Cards stored in this browser could not be read; they were kept aside.'), {
                    stay: true,
                  });
              }, 0);
            },
          })
        : {
            load: function () {
              try {
                return JSON.parse(store.get(key));
              } catch (e) {
                return null;
              }
            },
            save: function () {
              store.set(key, JSON.stringify(items));
              return true;
            },
          }; // without the page core
    (function () {
      var a = rec.load();
      if (a || !old) {
        setItems(good(a));
        return;
      }
      // taken over once into the key of today; the old one stays: a page of that version in this browser goes on with it
      var f = PC.former(old, { by: key, page: true, store: cfg.store });
      if (!f) return;
      try {
        setItems(good(JSON.parse(f.text)));
      } catch (e) {}
      if (!items.length || rec.save()) f.took(); // without room for it it is read again at the next opening
    })();
    var same = function (a, w, lang) {
      return a.w.toLowerCase() === String(w).toLowerCase() && (a.lang || '') === (lang || '');
    };
    wc.has = function (w, lang) {
      return items.some(function (a) {
        return same(a, w, lang);
      });
    };
    var lists = []; // the drawn Word Cards lists: drawn again on every change
    wc.save = function () {
      rec.save();
      changed(true);
      return wc;
    };
    // own: the reader changed the list here; else it came from another open copy, the page's document or Clear
    function changed(own) {
      if (cfg.onChange) cfg.onChange(items, { own: !!own });
      live();
      lists.forEach(function (l) {
        draw(l);
      });
    }
    // a list taken out of the page (a view of the Contents panel closed) is not drawn again, and its width is not watched any more
    function live() {
      lists = lists.filter(function (l) {
        if (l.el.isConnected) return true;
        if (l.ro) l.ro.disconnect();
        return false;
      });
    }
    function notKept() {
      if (!PC.notify || (bad && bad.el && bad.el.isConnected)) return;
      bad = PC.notify(
        T(
          'The Word Cards could not be kept in this browser (its storage is full or blocked). They stay until this page is closed: copy them first.'
        ),
        { stay: true, action: { label: T('Copy for an AI'), run: copyAll } }
      );
    }
    // Clear This File's Browser Data… (the page core's 'clear' event): the picked words of this page go from memory too
    if (PC && PC.pageKeys) {
      PC.pageKeys.add(key);
      if (old) PC.pageKeys.add(old);
    } // removed by Clear This File's Browser Data… with the page's own keys
    if (PC && PC.onClear)
      PC.onClear(function (info) {
        if (info.keys && info.keys.indexOf(key) < 0) return;
        items.length = 0;
        changed();
      });
    // Clear This File's Browser Data… names the picked words with their number (the settings module's pageData; cfg.settings)
    if (cfg.settings && cfg.settings.pageData)
      cfg.settings.pageData({
        keys: function () {
          return items.length ? [key] : [];
        },
        label: function () {
          return T(items.length === 1 ? '1 word picked for Word Cards' : '{n} words picked for Word Cards', {
            n: items.length,
          });
        },
      });
    // an item: {w: the word as it stands, lang, s: its sentence, t: the sentence's translation, tl: its language, l: dictionary
    // form, m: the meaning the page has, k: "term" for a term, x: the page's example}; false when it is already there
    wc.add = function (it) {
      if (!it || !it.w || wc.has(it.w, it.lang)) return false;
      items.push(it);
      wc.save();
      return true;
    };
    wc.remove = function (i) {
      items.splice(i, 1);
      return wc.save();
    };
    // an item back at its place (the Undo of Remove)
    wc.restore = function (it, i) {
      if (!it || wc.has(it.w, it.lang)) return wc;
      items.splice(Math.min(Math.max(0, i), items.length), 0, it);
      return wc.save();
    };
    wc.clear = function () {
      items.length = 0;
      return wc.save();
    };
    // WC.part() -> the picked words as the part "words" of the page's document in a folder and of its backup (klasordeki-belge-modulu, doc.part): one unit a word
    // and its language, its value the item
    wc.part = function () {
      var sound = function (u, v) {
        var x =
          v && typeof v === 'object' && !Array.isArray(v) ? mend([Object.assign({}, v)], function () {})[0] : null;
        return x && idOf(x) === u ? x : undefined;
      };
      var to = function (l) {
        return function (s, o) {
          return cfg.t || !PC ? T(s, o) : PC.T(TEXT, s, o, l || PC.lang());
        };
      };
      return {
        id: 'words',
        title: function (l) {
          return to(l)('Word Cards');
        },
        named: function (n, l) {
          return to(l)(n === 1 ? '1 word picked for Word Cards' : '{n} words picked for Word Cards', { n: n });
        },
        units: function () {
          var out = {};
          items.forEach(function (x) {
            out[idOf(x)] = Object.assign({}, x);
          });
          return out;
        },
        sound: sound,
        // the word picked in two places: this page's sentence, with what only the other item has
        join: function (u, mine, theirs) {
          return Object.assign({}, theirs, mine);
        },
        label: function (u) {
          var x = items.find(function (a) {
            return idOf(a) === u;
          });
          return x ? x.w : u.split('|')[0];
        },
        show: function (x) {
          return x ? x.w + (x.s ? ': ' + x.s : '') : '';
        },
        md: function () {
          return items
            .map(function (x) {
              return '- ' + x.w + (x.lang ? ' (' + x.lang + ')' : '') + (x.s ? ': ' + x.s : '');
            })
            .join('\n');
        },
        apply: function (changes) {
          Object.keys(changes).forEach(function (u) {
            var i = items.findIndex(function (a) {
                return idOf(a) === u;
              }),
              x = changes[u] === null ? null : sound(u, changes[u]);
            if (x === undefined) return;
            if (x === null) {
              if (i >= 0) items.splice(i, 1);
            } else if (i >= 0) items[i] = x;
            else items.push(x);
          });
          rec.save();
          changed(false);
        },
      };
    };
    // the picked items as text for an AI chat that writes the cards in the Kelime Kartı format
    wc.copyText = function (title) {
      return [
        'Word cards — ' +
          (title || document.title) +
          ' (write a card for each word in the word-list format of the dil-koclugu skill, kelime-listesi-bicimi.md)',
        '',
      ]
        .concat(
          items.map(function (c) {
            return (
              '- ' +
              (c.l || c.w) +
              ' (' +
              c.lang +
              (c.k === 'term' ? ', term' : '') +
              ') — ' +
              c.s +
              (c.t ? ' — ' + c.t : '')
            );
          })
        )
        .join('\n');
    };
    // The word box's Add to Word Cards through the word meanings module's hook: pick() gives the item of the word in the box
    // (the host knows its sentence and translation), after(item, added) tells the reader
    // without the host's after / afterMany the page core's notice says what happened
    var tell = function (t) {
      if (PC && PC.notify) PC.notify(t);
    };
    // The item of the word opened in the box: the occurrence the reader opened, not the first word with the same letters. The word
    // meanings module gives what the box shows (cur.info: the word, its language, its sentence and the sentence's translation from
    // the opened place; cur.entry; cur.key, the word's segment); a host gives pick() only for what the box does not show
    wc.pickOpened = function (WM, cur) {
      if (!cur || !cur.word) return null;
      var i = cur.info || {},
        e = cur.entry || null,
        lang = String(i.wordLang || '').slice(0, 2);
      var row = e && cur.key && WM && WM.rowItem ? WM.rowItem({ k: cur.key, e: e }) : null; // the segment's language and sentence, when the box has none
      var it = { w: cur.word, lang: lang || (row ? row.lang : ''), s: clean(i.sentence) || (row ? row.s : '') };
      if (i.translation) {
        it.t = clean(i.translation);
        if (i.translationLang) it.tl = String(i.translationLang).slice(0, 2);
      }
      if (e) {
        if (e.l) it.l = e.l;
        if (e.k === 'term') it.k = 'term';
        if (e.x) it.x = clean(e.x);
        var m = WM && WM.meaningText ? WM.meaningText(e, it.lang) : '';
        if (m) it.m = clean(m);
      } else if (i.plain) {
        var pm = Array.isArray(i.plain)
          ? i.plain
              .map(function (p) {
                return clean(p[0]);
              })
              .filter(Boolean)
              .join(' · ')
          : clean(i.plain);
        if (pm) it.m = pm;
      }
      return it;
    };
    wc.attach = function (WM, o) {
      o = o || {};
      if (!WM || !WM.addAction) return wc;
      var pick = function (cur) {
        return o.pick ? o.pick(cur) : wc.pickOpened(WM, cur);
      };
      // the box closes after the button (as Add Meaning), the notice says what happened
      var after =
        o.after ||
        function (it, ok) {
          if (WM.close) WM.close();
          tell(ok ? T('Added to Word Cards: {w}', { w: it.w }) : T('Already in Word Cards: {w}', { w: it.w }));
        };
      var afterMany =
        o.afterMany ||
        (o.after
          ? null
          : function (added, already) {
              tell(
                T('Added to Word Cards: {n}', { n: added.length }) +
                  (already.length ? ' · ' + T('{n} already in Word Cards', { n: already.length }) : '')
              );
            });
      // the labels in the page's language: translated here and again when the display language changes (the word meanings module keeps
      // the objects and reads their labels when it draws)
      var one = {
        id: o.id || 'wadd',
        label: T('Add to Word Cards'),
        title: T('Adds this word with its sentence to Word Cards'),
        onClick: function (cur) {
          var it = pick(cur);
          if (!it) return;
          var ok = wc.add(it);
          after(it, ok);
        },
        // only for a word with a meaning (a card needs one; a word without gets the word meanings module's Add Meaning)
        when: function (cur) {
          return WM.hasMeaning ? WM.hasMeaning(cur) : true;
        },
        // a word already picked: the button says so and is off (as Add Meaning → Meaning Requested)
        state: function (cur) {
          var it = cur && cur.word ? pick(cur) : null;
          return it && wc.has(it.w, it.lang) ? { disabled: true, label: T('In Word Cards') } : null;
        },
      };
      WM.addAction(one);
      // the selected rows of Words and Terms at once (ui-template 10.5 "Seçilebilir liste"): "Add 12 to Word Cards" at the list's top;
      // pickRow(row) gives the item of a list row (default: the word meanings module's rowItem), afterMany(added, already) tells the reader
      var many = {
        id: (o.id || 'wadd') + '-many',
        kinds: ['word', 'term'],
        empty: T('Add Selected to Word Cards'),
        label: T('Add {n} to Word Cards'),
        title: T('Adds the chosen words with their sentences to Word Cards; one already there is skipped'),
        item: function (row) {
          return o.pickRow ? o.pickRow(row) : WM.rowItem(row);
        },
        run: function (items) {
          var added = [],
            already = [];
          items.forEach(function (it) {
            if (!it || !it.w) return;
            (wc.add(it) ? added : already).push(it);
          });
          if (afterMany) afterMany(added, already);
          else
            added.forEach(function (it) {
              after(it, true);
            });
        },
      };
      if (WM.addListAction) WM.addListAction(many);
      // o.rowButton: + at the right of each row of Words and Terms too: this one word (ui-template §10.5)
      var row = {
        id: (o.id || 'wadd') + '-row',
        kinds: ['word', 'term'],
        text: '+',
        label: T('Add to Word Cards'),
        title: T('Adds this word with its sentence to Word Cards'),
        item: many.item,
        run: function (it) {
          if (it && it.w) after(it, wc.add(it));
        },
      };
      if (o.rowButton && WM.addRowAction) WM.addRowAction(row);
      if (PC && PC.onLang && !cfg.t)
        PC.onLang(function () {
          row.label = T('Add to Word Cards');
          row.title = T('Adds this word with its sentence to Word Cards');
          one.label = T('Add to Word Cards');
          one.title = T('Adds this word with its sentence to Word Cards');
          many.empty = T('Add Selected to Word Cards');
          many.label = T('Add {n} to Word Cards');
          many.title = T('Adds the chosen words with their sentences to Word Cards; one already there is skipped');
          var b = document.getElementById(one.id);
          if (b) {
            b.textContent = one.label;
            b.title = one.title;
          }
        });
      return wc;
    };
    // ---- the Word Cards list (ui-template §10.5, §10.11): each picked word with its language and sentence, its Remove
    // (Undo in the notice), then the host's buttons, Copy for an AI and Clear List… (the page core's dialog, the action's name on its
    // button). o: {buttons: [{id, label, title, run(items), disabled(items)}], empty: the text of the empty list}
    wc.label = function () {
      return T('Word Cards ({n})', { n: items.length });
    };
    wc.list = function (el, o) {
      if (!el) return wc;
      var l = null;
      lists.forEach(function (x) {
        if (x.el === el) l = x;
      });
      if (!l) {
        l = { el: el };
        lists.push(l);
      }
      l.o = o || l.o || {};
      draw(l);
      live();
      return wc;
    };
    function draw(l) {
      var el = l.el,
        o = l.o,
        n = items.length;
      el.classList.add('wcl');
      el.innerHTML = '<ol class="wcl-l" tabindex="-1"></ol><div class="wcl-b"></div>';
      var ol = el.firstChild,
        bar = el.lastChild;
      items.forEach(function (c, i) {
        var li = document.createElement('li'),
          lg = (c.lang || '').toUpperCase();
        li.innerHTML =
          '<span class="wcl-t"><span class="wcl-w"></span>' +
          (lg ? ' <span class="wcl-g">(' + esc(lg) + ')</span>' : '') +
          (c.s ? '<span class="wcl-s"></span>' : '') +
          '</span>' +
          '<button type="button" class="wcl-x pc-hit">' +
          TRASH +
          '</button>';
        var w = li.querySelector('.wcl-w');
        w.textContent = c.l || c.w;
        if (c.lang) w.setAttribute('lang', c.lang);
        var s = li.querySelector('.wcl-s');
        if (s) {
          sentenceIn(s, c);
          if (c.lang) s.setAttribute('lang', c.lang);
        }
        var x = li.querySelector('.wcl-x');
        x.title = T('Remove');
        x.setAttribute('aria-label', T('Remove {w}', { w: c.w }));
        x.addEventListener('click', function () {
          removeAt(i, el);
        });
        ol.appendChild(li);
      });
      if (!n) {
        var e = document.createElement('li');
        e.className = 'wcl-e';
        e.textContent = o.empty || T('No words yet: open a word’s meaning and choose Add to Word Cards.');
        ol.appendChild(e);
      }
      (o.buttons || []).forEach(function (b) {
        var bt = button(b.label, b.title);
        bt.id = b.id || '';
        bt.disabled = !n || (b.disabled ? !!b.disabled(items) : false);
        bt.addEventListener('click', function () {
          b.run(items.slice());
        });
        bar.appendChild(bt);
      });
      var cp = button(
        T('Copy for an AI'),
        T('Copies the words with their sentences, to paste into an AI chat that writes the cards')
      );
      cp.classList.add('wcl-copy');
      cp.disabled = !n;
      cp.addEventListener('click', copyAll);
      var cl = button(T('Clear List…'), T('Removes every word from this list'));
      cl.classList.add('wcl-clear');
      cl.disabled = !n;
      cl.addEventListener('click', function () {
        clearAsk();
      });
      bar.appendChild(cp);
      bar.appendChild(cl);
      fit(el);
      if (!l.ro && window.ResizeObserver) {
        var w0 = 0;
        l.ro = new ResizeObserver(function () {
          var w = el.clientWidth;
          if (w && w !== w0) {
            w0 = w;
            fit(el);
          }
        });
        l.ro.observe(el);
      } // another width, or shown now
    }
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
    function copyAll() {
      var k = items.length,
        t = wc.copyText(document.title);
      (PC && PC.copy ? PC.copy(t) : Promise.resolve(false)).then(function (ok) {
        if (ok)
          tell(
            k === 1
              ? T('Copied: 1 word. Paste it into the chat with the AI.')
              : T('Copied: {n} words. Paste them into the chat with the AI.', { n: k })
          );
      });
    }
    function button(label, title) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pc-hit';
      b.textContent = label;
      if (title) b.title = title;
      return b;
    }
    // Remove at once with Undo (ui-template §10.11: what can be undone is not asked); the focus stays in the list
    function removeAt(i, el) {
      var it = items[i];
      if (!it) return;
      wc.remove(i);
      var f = el.querySelectorAll('.wcl-x')[Math.min(i, items.length - 1)] || el.querySelector('.wcl-l');
      if (f && f.focus) f.focus(); // the next row's Remove, else the (empty) list
      if (PC && PC.notify)
        PC.notify(T('Removed from Word Cards: {w}', { w: it.w }), {
          undo: function () {
            wc.restore(it, i);
          },
        });
    }
    // Clear List… asks first: every word at once (§10.11: a whole list, the count and the action's name on its button)
    function clearAsk() {
      var n = items.length;
      if (!n) return;
      if (!PC || !PC.dialog) {
        wc.clear();
        return;
      }
      PC.dialog({
        title:
          n === 1
            ? T('Remove “{w}” from the list?', { w: items[0].w })
            : T('Remove all {n} words from the list?', { n: n }),
        lang: PC.lang ? PC.lang() : undefined,
        buttons: [
          ['cancel', T('Cancel')],
          ['clear', T('Clear List'), 'pc-danger'],
        ],
        onClose: function (v) {
          if (v === 'clear') {
            wc.clear();
            tell(T('Word Cards list cleared'));
          }
        },
      });
    }
    // a Contents panel view (icindekiler-modulu): "Word Cards" with the list; wc.open() shows it (a host's ⋯ item "Word Cards (n)")
    wc.addView = function (CP, o) {
      o = o || {};
      var id = o.id || 'word-cards';
      if (!CP || !CP.addView) return wc;
      CP.addView({
        id: id,
        title: function () {
          return T('Word Cards');
        },
        render: function (el) {
          wc.list(el, o);
        },
      });
      wc.open = function () {
        CP.show(id);
        return wc;
      };
      return wc;
    };
    wc.T = T;
    return wc;
  }

  return { create: create, TEXT: TEXT, VERSION: VERSION, version: VERSION };
})();
