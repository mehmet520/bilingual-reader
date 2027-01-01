// page-find.js - Find on a single-file page (bul-modulu skill): 🔍 and / open a find bar; the matches are highlighted while typing,
// "3 / 12", Enter / ⇧ Enter and ↑ ↓ go through them, Esc removes the marks and gives the focus back. A letter without a mark finds the
// marked ones (uber: über, sogus: soğuş, ss: ß, i: ı İ), case does not matter in the text's language. The marks are drawn with the
// CSS Custom Highlight API: the page's text is never changed (other modules' marks stay, a long page stays fast). A match in a
// closed <details> or in a part the host hides (a tab, a page of Single Page) opens it through the host's hook. Settings, panels,
// menus and formula internals (KaTeX MathML) are never searched; the visible formula text is. Per-part counts go to the Contents
// panel (icindekiler-modulu) when it is there. The texts, the single key / and one panel at a time are the page core's (sayfa-cekirdegi,
// PageCore); / runs while the settings module's Single-key shortcuts switch is on. One global: PageFind; needs PageCore (its head()
// brings it). No network. API: the skill's README.md; rules: arayuz-tasarimi ui-template.md §6.
var PageFind = (function () {
  'use strict';
  var VERSION = '1.4.2';
  var TEXT = []; // [[en, tr, de]] (page-find-text.json, pushed by head() or the host)
  var ICONS = {
    search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5l3.5 3.5"/>',
    up: '<path d="M4 10l4-4 4 4"/>',
    down: '<path d="M4 6l4 4 4-4"/>',
    close: '<path d="M4 4l8 8M12 4l-8 8"/>',
  };
  function icon(n) {
    return (
      '<svg class="fnd-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor"' +
      ' stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
      (ICONS[n] || '') +
      '</svg>'
    );
  }
  var PC = window.PageCore,
    norm = PC.norm,
    editable = PC.editable,
    esc = PC.esc,
    fillv = PC.fill; // the page core's (no copies; Gemini 34)
  var HL = !!(window.CSS && CSS.highlights && window.Highlight);
  // ---- matching (the rule of Bilingual Reader and the study page, J-01/J-03): the text and the query are lowered in the text's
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

  function create(cfg) {
    cfg = cfg || {};
    var root = document.documentElement,
      SP = cfg.settings || null,
      CP = cfg.contents || null;
    var bar = null,
      input = null,
      out = null,
      btn = null,
      built = false,
      open = false,
      back = null;
    var index = null,
      hits = [],
      hi = -1,
      lastQ = '',
      timer = 0, // what was typed waits to be looked for
      changeT = 0, // the page changed: the same word again. Of its own, so that a change does not stop what was just typed
      counts = {},
      mo = null;
    var BLOCK =
      'p, li, dt, dd, td, th, h1, h2, h3, h4, h5, h6, pre, blockquote, figcaption, caption, summary, div, section, article, main, label';

    // ---- texts
    var mt = PC.texts(TEXT, cfg),
      lang = mt.lang; // the page core's text table and display language
    function scopes() {
      var s = cfg.scope || 'main';
      var list = typeof s === 'string' ? Array.prototype.slice.call(document.querySelectorAll(s)) : [].concat(s);
      return list.length ? list : [document.body];
    }

    // ---- the index of the searchable text: built once, again after the page's text changed
    var revealable = cfg.revealable || '';
    function hiddenOk(el, memo) {
      // shown, or hidden only in a way search can open (closed <details>, a part the host can show)
      if (memo.has(el)) return memo.get(el);
      var ok = true;
      for (var e = el; e && e.nodeType === 1 && e !== document.body; e = e.parentElement) {
        if (memo.has(e) && e !== el) {
          ok = memo.get(e);
          break;
        }
        if (e.hidden || getComputedStyle(e).display === 'none') {
          if (!(revealable && e.matches(revealable)) && !(e.parentElement && e.parentElement.tagName === 'DETAILS')) {
            ok = false;
            break;
          }
        }
      }
      memo.set(el, ok);
      return ok;
    }
    function build_index() {
      var nodes = [],
        U = [],
        memo = new Map(),
        lmemo = new Map(),
        bmemo = new Map(),
        g = 0,
        lastBlock = null;
      scopes().forEach(function (sc) {
        // the text the reader sees, a formula by its drawn part (the page core's list of what is no text)
        PC.textNodes(sc, {
          base: cfg.skipBase,
          skip: '[data-find-skip]' + (cfg.skip ? ', ' + cfg.skip : ''),
          accept: function (t) {
            return hiddenOk(t.parentElement, memo);
          },
        }).forEach(function (t) {
          var p = t.parentElement,
            n = nodes.length;
          var lg = lmemo.get(p);
          if (lg === undefined) {
            var le = p.closest('[lang]');
            lg = le ? le.getAttribute('lang') : '';
            lmemo.set(p, lg);
          }
          var blk = bmemo.get(p);
          if (blk === undefined) {
            blk = p.closest(BLOCK);
            bmemo.set(p, blk);
          }
          if (blk !== lastBlock) {
            g++;
            lastBlock = blk;
          }
          var k = !!p.closest('.katex'),
            v = t.nodeValue;
          nodes.push(t);
          for (var o = 0; o < v.length; o++) {
            var ch = v[o];
            if (WS.test(ch)) {
              if (U.length && U[U.length - 1].s && U[U.length - 1].g === g) continue;
              U.push({ c: ' ', b: ' ', n: n, o: o, k: k, s: true, g: g });
              continue;
            }
            pushChar(U, ch, lg, n, o, k, g);
          }
        });
      });
      index = { nodes: nodes, U: U };
      return index;
    }
    function invalidate() {
      index = null;
    }
    function watch() {
      if (mo || !window.MutationObserver) return;
      mo = new MutationObserver(function (ms) {
        if (
          ms.every(function (m) {
            return m.target.closest && m.target.closest('.fnd-bar');
          })
        )
          return;
        invalidate();
        if (open && lastQ) {
          clearTimeout(changeT);
          changeT = setTimeout(function () {
            if (open) run(lastQ, true);
          }, 300);
        }
      });
      scopes().forEach(function (s) {
        mo.observe(s, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ['hidden', 'class', 'open', 'lang'],
        });
      });
    }

    // ---- search
    function rangeOf(h) {
      if (h.range) return h.range;
      var I = index,
        a = I.U[h[0]],
        z = I.U[h[1]],
        r = document.createRange();
      r.setStart(I.nodes[a.n], a.o);
      r.setEnd(I.nodes[z.n], Math.min(I.nodes[z.n].nodeValue.length, z.e != null ? z.e : z.o + 1));
      h.range = r;
      return r;
    }
    function paint() {
      if (!HL) return;
      CSS.highlights.delete('fnd-hit');
      CSS.highlights.delete('fnd-cur');
      if (!hits.length) return;
      var all = hits.map(rangeOf);
      CSS.highlights.set('fnd-hit', new Highlight(...all));
      if (hi >= 0) CSS.highlights.set('fnd-cur', new Highlight(all[hi]));
    }
    // the parts of the Contents panel (or the page's headings): each match counts for its sub-part and for its top part
    function heads() {
      var ids = [];
      if (CP && CP.tree) {
        (function walk(list, top) {
          list.forEach(function (x) {
            if (!x.module) ids.push([x.id, top || x.id]);
            if (x.children) walk(x.children, top || x.id);
          });
        })(CP.tree(), null);
      } else
        scopes().forEach(function (s) {
          s.querySelectorAll('h2[id], h3[id]').forEach(function (h) {
            ids.push([h.id, h.id]);
          });
        });
      return ids
        .map(function (x) {
          return { id: x[0], top: x[1], el: document.getElementById(x[0]) };
        })
        .filter(function (x) {
          return x.el;
        });
    }
    function countAll() {
      counts = {};
      var H = heads();
      if (!H.length || !hits.length) return;
      var j = -1;
      hits.forEach(function (h) {
        var node = index.nodes[index.U[h[0]].n];
        while (j + 1 < H.length && H[j + 1].el.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) j++;
        if (j < 0) return;
        counts[H[j].id] = (counts[H[j].id] || 0) + 1;
        if (H[j].top !== H[j].id) counts[H[j].top] = (counts[H[j].top] || 0) + 1;
      });
    }
    function readingLine() {
      var hd = document.querySelector(cfg.bar || 'header'),
        top = hd ? Math.max(0, hd.getBoundingClientRect().bottom) : 0;
      return top + (innerHeight - top) / 3;
    }
    function run(q, keepPlace) {
      var t0 = performance.now();
      lastQ = q;
      var oldRange = keepPlace && hi >= 0 && hits[hi] ? hits[hi].range : null; // the page changed: stay at the same match
      if (!index) build_index();
      hits = q ? matchAll(index.U, queryUnits(q, root.lang)) : [];
      hi = -1;
      countAll();
      if (hits.length) {
        // the first match the reader sees (below the bar, in the window), else the next one below: the browsers' find (Claude L4)
        var hd = document.querySelector(cfg.bar || 'header'),
          y =
            (hd ? Math.max(0, hd.getBoundingClientRect().bottom) : 0) +
            (bar && bar.classList.contains('fnd-float') ? bar.offsetHeight + 6 : 0),
          first = -1;
        if (keepPlace && oldRange) {
          for (var i = 0; i < hits.length; i++) {
            var c = rangeOf(hits[i]).compareBoundaryPoints(Range.START_TO_START, oldRange);
            if (c >= 0) {
              first = i;
              break;
            }
          }
        } else
          for (var k = 0; k < hits.length; k++) {
            var rr = rangeOf(hits[k]).getBoundingClientRect();
            if ((rr.width || rr.height) && rr.top >= y - 4) {
              first = k;
              break;
            }
          }
        hi = first < 0 ? 0 : first;
      }
      paint();
      status();
      if (hi >= 0 && !keepPlace) show(false);
      if (CP && CP.refresh) CP.refresh();
      if (cfg.onResults)
        try {
          cfg.onResults(hits.length, counts);
        } catch (e) {
          console.error(e);
        }
      api.lastMs = Math.round(performance.now() - t0);
    }
    function status() {
      if (!out) return;
      out.textContent = !lastQ ? '' : hits.length ? mt('{i} / {n}', { i: hi + 1, n: hits.length }) : mt('No matches');
      out.classList.toggle('none', !!lastQ && !hits.length);
      bar.querySelectorAll('.fnd-nav').forEach(function (b) {
        b.disabled = hits.length < 2;
      });
    }
    // the current match: a hidden part opens first (closed <details>, or the host's hook), then it comes to the middle of the screen
    function show(focusless) {
      var r = rangeOf(hits[hi]),
        node = r.startContainer.parentElement;
      // a closed <details> opens whatever the range's rectangles say (Chromium gives a range in a closed <details> rectangles, Codex 44);
      // a match in a <summary> needs nothing opened
      for (var d = node.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) {
        var sm = d.querySelector(':scope > summary');
        if (!(sm && sm.contains(node)) && !d.open) d.open = true;
      }
      if (cfg.reveal && !r.getClientRects().length)
        try {
          cfg.reveal(node);
        } catch (e) {
          console.error(e);
        }
      var b = r.getBoundingClientRect(),
        hd = document.querySelector(cfg.bar || 'header'),
        top = hd ? Math.max(0, hd.getBoundingClientRect().bottom) : 0;
      // out of sight (or behind the bar): to the middle of the space under the bar
      if ((b.width || b.height) && (b.top < top + 8 || b.bottom > innerHeight - 24)) {
        PC.places.ownScroll(300);
        window.scrollBy({ top: b.top + b.height / 2 - (top + innerHeight) / 2, behavior: 'instant' });
      }
      if (!HL) {
        var s = getSelection();
        s.removeAllRanges();
        s.addRange(r);
        if (!focusless && input) input.focus();
      } else paint();
    }
    function go(d) {
      if (!hits.length) {
        status();
        return;
      }
      hi = (hi + d + hits.length) % hits.length;
      show();
      status();
    }

    // ---- the bar
    function build() {
      if (built) return true;
      if (!document.body) return false;
      bar = document.createElement('div');
      bar.className = 'fnd-bar';
      bar.setAttribute('role', 'search');
      bar.hidden = true;
      var host = typeof cfg.container === 'string' ? document.querySelector(cfg.container) : cfg.container;
      bar.classList.toggle('fnd-float', !host);
      (host || document.body).appendChild(bar);
      bar.addEventListener('click', function (e) {
        // once: render() redraws the bar's contents in another language (Codex 34)
        var b = e.target.closest('button');
        if (!b) return;
        if (b.classList.contains('fnd-x')) close();
        else if (b.dataset.d) {
          go(+b.dataset.d);
        }
      });
      built = true;
      render();
      return true;
    }
    function render() {
      var v = input ? input.value : '';
      bar.setAttribute('lang', lang());
      bar.setAttribute('aria-label', mt('Find on this page'));
      bar.innerHTML =
        '<input type="search" class="fnd-in" autocomplete="off" spellcheck="false" enterkeyhint="search" aria-label="' +
        esc(mt('Find on this page')) +
        '" placeholder="' +
        esc(mt('Find on this page')) +
        '">' +
        '<output class="fnd-out" aria-live="polite"></output>' +
        '<button type="button" class="fnd-b fnd-nav" data-d="-1" aria-label="' +
        esc(mt('Previous Match')) +
        '" title="' +
        esc(mt('Goes to the match before this one (⇧ Enter, {k})', { k: PC.combo('shift+mod', 'G') })) +
        '">' +
        icon('up') +
        '</button>' +
        '<button type="button" class="fnd-b fnd-nav" data-d="1" aria-label="' +
        esc(mt('Next Match')) +
        '" title="' +
        esc(mt('Goes to the next match (Enter, {k})', { k: PC.combo('mod', 'G') })) +
        '">' +
        icon('down') +
        '</button>' +
        '<button type="button" class="fnd-b fnd-x" aria-label="' +
        esc(mt('Close')) +
        '" title="' +
        esc(mt('Closes the find bar and removes the marks (Esc)')) +
        '">' +
        icon('close') +
        '</button>';
      input = bar.querySelector('.fnd-in');
      out = bar.querySelector('.fnd-out');
      input.value = v;
      input.addEventListener('input', function () {
        clearTimeout(timer);
        var q = input.value.trim();
        timer = setTimeout(
          function () {
            if (open) run(q);
          },
          cfg.delay == null ? 120 : cfg.delay
        );
      });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          clearTimeout(timer);
          var q = input.value.trim();
          if (q !== lastQ) run(q);
          else go(e.shiftKey ? -1 : 1);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      });
      status();
    }
    function place() {
      if (!bar || !bar.classList.contains('fnd-float')) return;
      var hd = document.querySelector(cfg.bar || 'header');
      bar.style.top = (hd ? Math.max(0, hd.getBoundingClientRect().bottom) : 0) + 6 + 'px';
    }
    function doOpen() {
      if (!build()) return api;
      if (!open) PC.panels.closeOthers(null);
      if (!open) back = document.activeElement !== document.body ? document.activeElement : btn;
      open = true;
      bar.hidden = false;
      root.classList.add('fnd-open');
      place();
      watch();
      if (btn) btn.setAttribute('aria-expanded', 'true');
      input.focus();
      input.select();
      if (input.value.trim() && input.value.trim() !== lastQ) run(input.value.trim());
      return api;
    }
    function close() {
      if (!open) return api;
      open = false;
      bar.hidden = true;
      root.classList.remove('fnd-open');
      clearTimeout(timer); // a search still waiting never runs (Codex 33)
      clearTimeout(changeT);
      lastQ = '';
      hits = [];
      hi = -1;
      counts = {};
      paint();
      status(); // the query stays in the field: opened again, it is there, selected (Claude L4)
      if (!HL) getSelection().removeAllRanges();
      if (CP && CP.refresh) CP.refresh();
      if (btn) btn.setAttribute('aria-expanded', 'false');
      var f = back && back.isConnected ? back : btn;
      if (f && f.focus) f.focus();
      if (cfg.onResults)
        try {
          cfg.onResults(0, {});
        } catch (e) {
          console.error(e);
        }
      return api;
    }
    // Esc with the focus outside the bar (on the page) closes it too; with a panel or dialog open that one goes first
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !open || e.defaultPrevented || (bar && bar.contains(e.target))) return;
      if (
        (PC.modalOpen ? PC.modalOpen() : document.querySelector('dialog[open]')) ||
        root.classList.contains('spm-open') ||
        (CP && CP.state && CP.state() === 'peek')
      )
        return;
      e.preventDefault();
      close();
    });
    addEventListener('resize', place);
    addEventListener('scroll', place, { passive: true });

    // ---- keys: / through the page core's shortcut registry: it runs while the settings module's Single-key shortcuts switch is on (they
    // need ayarlar-modulu: there the reader can turn them off, WCAG 2.1.4); without it only when the host asks (keySlash: true)
    if (PC.keys.info) {
      // the keys of the open find bar, listed in "?" (Gemini 22)
      PC.keys.info(
        'Enter',
        function () {
          return mt('Next Match');
        },
        { owner: 'bul-modulu' }
      );
      PC.keys.info(
        PC.combo('shift', 'Enter'),
        function () {
          return mt('Previous Match');
        },
        { owner: 'bul-modulu' }
      );
      PC.keys.info(
        PC.combo('mod', 'G') + ' · ' + PC.combo('shift+mod', 'G'),
        function () {
          return mt('Next Match') + ' · ' + mt('Previous Match');
        },
        { owner: 'bul-modulu' }
      );
    }
    // ⌘ G / ⇧ ⌘ G (Ctrl+G, F3 elsewhere): next / previous match while the bar is open (Apple HIG, Safari, Chrome; Claude L3)
    document.addEventListener('keydown', function (e) {
      if (!open || e.defaultPrevented || e.altKey) return;
      var g = (PC.MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && String(e.key).toLowerCase() === 'g',
        f3 = !PC.MAC && e.key === 'F3' && !e.ctrlKey && !e.metaKey;
      if (!g && !f3) return;
      e.preventDefault();
      clearTimeout(timer);
      var q = input.value.trim();
      if (q && q !== lastQ) run(q);
      else go(e.shiftKey ? -1 : 1);
    });
    if (cfg.keySlash !== false)
      PC.keys.add(
        '/',
        function () {
          if (!(cfg.busy && cfg.busy())) doOpen();
        },
        {
          id: 'find',
          label: function () {
            return mt('Find');
          },
          owner: 'bul-modulu',
          standalone: cfg.keySlash === true,
        }
      );
    function label() {
      if (btn) {
        btn.setAttribute('aria-label', mt('Find'));
        btn.title = mt('Finds words on this page ({key:find})');
      }
    }
    PC.keys.onChange(function () {
      label();
    });
    // Clear This File's Browser Data… (the page core's 'clear' event): what was typed in the bar goes with the rest of the page's data
    if (PC.onClear)
      PC.onClear(function () {
        if (input) input.value = '';
        close();
      });
    function wireButton() {
      var b = typeof cfg.button === 'string' ? document.querySelector(cfg.button) : cfg.button;
      if (!b || b === btn) return;
      btn = b;
      if (!btn.innerHTML.trim()) btn.innerHTML = icon('search');
      btn.setAttribute('aria-expanded', 'false');
      label();
      btn.addEventListener('click', function () {
        if (open) close();
        else doOpen();
      });
    }
    PC.onLang(function () {
      relabel();
    });
    function relabel() {
      label();
      if (built) render();
    }
    function start() {
      wireButton();
      build();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();

    var api = {
      open: doOpen,
      close: close,
      isOpen: function () {
        return open;
      },
      search: function (q) {
        doOpen();
        input.value = q;
        run(String(q).trim());
        return api;
      },
      next: function () {
        go(1);
        return api;
      },
      prev: function () {
        go(-1);
        return api;
      },
      count: function (id) {
        return counts[id] || 0;
      },
      counts: function () {
        return counts;
      },
      hits: function () {
        return hits.length;
      },
      current: function () {
        return hi;
      },
      query: function () {
        return lastQ;
      },
      currentRange: function () {
        return hi >= 0 ? rangeOf(hits[hi]) : null;
      },
      invalidate: invalidate,
      relabel: relabel,
      lang: lang,
      text: mt,
      lastMs: 0,
      highlightApi: HL,
    };
    return api;
  }

  return {
    create: create,
    TEXT: TEXT,
    icon: icon,
    version: VERSION,
    match: function (text, q, lg) {
      // for tests: [[start, end]] in text
      var U = [];
      Array.from(text).forEach(function (ch, o) {
        if (WS.test(ch)) {
          U.push({ c: ' ', b: ' ', o: o, s: true, g: 0 });
          return;
        }
        pushChar(U, ch, lg, 0, o, false, 0);
      });
      return matchAll(U, queryUnits(q, lg)).map(function (r) {
        return [U[r[0]].o, U[r[1]].e];
      });
    },
  };
})();
