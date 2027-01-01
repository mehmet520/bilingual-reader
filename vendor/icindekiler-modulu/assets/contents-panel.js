// contents-panel.js - the Contents side panel of a single-file page (icindekiler-modulu skill): Keep Open (beside the text, the text
// moves) and Peek (over the text; closes when a part is chosen, the text is clicked, Esc or ✕); one ☰ button opens the panel in its last
// mode, 📌 Keep Sidebar Open in the panel changes the mode (ÖNERİ-521 A, 522 A); a narrow window has Peek only. A tree of the page's headings (or the host's list) with Collapse All / Expand All, the part being read
// highlighted, read marks, per-row counts, rows added by other modules, other views in the same panel ("‹ Contents" back) and the
// "↩ Back" chip after a link inside the page. Keys C and ⌃ ⌘ S. The texts, the single key C, light dismiss and one panel at a time
// are the page core's (sayfa-cekirdegi, PageCore); with the settings module (ayarlar-modulu) on the page Keep Open is its Settings
// row. One global: ContentsPanel; needs PageCore (its head() brings it). No network.
// API and embedding: the skill's README.md; the rules: arayuz-tasarimi skill, references/ui-template.md §2.
var ContentsPanel = (function () {
  'use strict';
  var VERSION = '1.7.2';
  var TEXT = []; // [[en, tr, de]] (contents-panel-text.json, pushed by head() or the host)
  var ICONS = {
    list: '<path d="M5.5 4h8M5.5 8h8M5.5 12h8"/><path d="M2.5 4h.1M2.5 8h.1M2.5 12h.1" stroke-width="2"/>',
    down: '<path d="M4 6l4 4 4-4"/>',
    close: '<path d="M4 4l8 8M12 4l-8 8"/>',
    collapse: '<path d="M4 2.5l4 4 4-4M4 13.5l4-4 4 4"/>',
    expand: '<path d="M4 6l4-4 4 4M4 10l4 4 4-4"/>',
    pin: '<path class="cpm-pinhead" d="M5.5 2.5h5l-.8 4 2.3 2.2H4l2.3-2.2z"/><path d="M8 8.7v4.8"/>',
  };
  function icon(n) {
    return (
      '<svg class="cpm-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor"' +
      ' stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
      (ICONS[n] || '') +
      '</svg>'
    );
  }
  var PC = window.PageCore,
    editable = PC.editable,
    esc = PC.esc,
    fillv = PC.fill,
    norm = PC.norm; // the page core's (no copies; Gemini 34)
  var N = 0;
  var reduce = function () {
    return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  };

  function create(cfg) {
    cfg = cfg || {};
    var root = document.documentElement,
      P = cfg.key || 'contents',
      uid = 'cpm' + ++N;
    var PAGE = cfg.page || PC.pagePath();
    if (!cfg.page) PC.carryPageKeys(P);
    var SP = cfg.settings || null; // a SettingsPanel instance (ayarlar-modulu), when the page has one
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
        } catch (e) {}
      },
      remove: function (k) {
        try {
          localStorage.removeItem(k);
        } catch (e) {}
      },
    };
    var NARROW = cfg.narrowAt || 720,
      PHONE = 600;
    var el = null,
      body = null,
      btn = null,
      built = false,
      state = '',
      view = 'toc',
      views = {},
      extra = [];
    var tree = [],
      cur = null,
      back = null,
      focusAfter = null,
      keptTop = 0;
    // KEEPK: the mode (📌 pressed: beside the text); OPENK: a kept panel closed by the reader stays closed on the next page (ÖNERİ-522 A)
    var FOLDK = P + '@' + PAGE + '.contentsFold',
      KEEPK = P + '.contentsKeep',
      OPENK = P + '.contentsOpen',
      WIDK = P + '.contentsWidth',
      autoN = 0;
    // the panel's width, set by dragging its edge (WAI-ARIA window splitter; ÖNERİ-498): remembered for every page of the tool; below
    // CLOSE_BELOW px the drag closes the panel (Finder's sidebar) and it opens again at the default width; the text keeps at least MIN_TEXT
    // px (cfg.minText, a number or a function: e.g. two languages side by side need more than one column); double-click: the default width (DEF_W)
    var CLOSE_BELOW = cfg.closeBelow || 160,
      DEF_W = cfg.defaultWidth || 300,
      split = null; // ÖNERİ-507
    function minText() {
      return +(typeof cfg.minText === 'function' ? cfg.minText() : cfg.minText) || 320;
    }
    // no kept panel in a narrow window, nor where the text beside it would get less than minText: the panel goes away by itself and comes back
    // when there is room (Apple HIG, Sidebars: "automatically hiding and revealing a sidebar when its container window resizes", as Mail does)
    function isNarrow() {
      return innerWidth < NARROW || innerWidth - DEF_W < minText();
    }
    if (SP && SP.resetKeys) SP.resetKeys([WIDK]);
    var folded = {};
    try {
      (JSON.parse(store.get(FOLDK) || '[]') || []).forEach(function (id) {
        folded[id] = 1;
      });
    } catch (e) {}

    // ---- texts
    var mt = PC.texts(TEXT, cfg),
      lang = mt.lang,
      ht = mt.host; // the page core's text table and display language

    // ---- Keep Open: a row of the settings module when there is one (Reset All Settings… resets it), else the module's own key
    if (SP && SP.row)
      SP.row({
        key: 'contentsKeep',
        type: 'switch',
        tab: cfg.settingsTab || 'general',
        group: cfg.settingsGroup,
        default: !!cfg.keepDefault,
        label: function () {
          return mt('Keep sidebar open');
        },
        tip: function () {
          return mt(
            '☰ opens the contents beside the text and they stay there while you read; off, they open over the text for a moment ({k})',
            { k: KS }
          );
        },
      });
    function keepPref() {
      if (SP && SP.get && SP.get('contentsKeep') !== undefined) return !!SP.get('contentsKeep');
      var s = store.get(KEEPK);
      return s === null ? !!cfg.keepDefault : s === '1';
    }
    var selfSet = false; // the module's own change of the row: its listener below does not act on it a second time
    function openPref() {
      return store.get(OPENK) !== '0';
    }
    function openSet(on) {
      store.set(OPENK, on ? '1' : '0');
    }
    function keepSet(on) {
      if (SP && SP.set && SP.get('contentsKeep') !== undefined) {
        selfSet = true;
        SP.set('contentsKeep', !!on);
        selfSet = false;
      } else store.set(KEEPK, on ? '1' : '0');
    }

    // ---- the tree: the host's list, else the page's headings
    var levelsOf = function () {
      return cfg.levels || ['h2', 'h3'];
    };
    function scopeEl() {
      return (
        (typeof cfg.scope === 'string' ? document.querySelector(cfg.scope) : cfg.scope) ||
        document.querySelector('main') ||
        document.body
      );
    }
    function headText(h) {
      var t = PC.plainText(h, { flat: true, skip: '[data-contents-skip], button' });
      return t.length > 90 ? t.slice(0, 88) + '…' : t;
    }
    function readHeadings() {
      var lv = levelsOf(),
        out = [],
        stack = [];
      scopeEl()
        .querySelectorAll(lv.join(','))
        .forEach(function (h) {
          if (h.closest('[data-contents-skip], .cpm-panel') || h.hidden) return;
          if (!h.id) {
            var nid;
            do {
              nid = 'cpm-h-' + ++autoN;
            } while (document.getElementById(nid));
            h.id = nid;
          } // never an id in use (Codex 32)
          var d = lv.indexOf(h.tagName.toLowerCase()),
            it = { id: h.id, title: headText(h), children: [], depth: d };
          while (stack.length && stack[stack.length - 1].depth >= d) stack.pop();
          (stack.length ? stack[stack.length - 1].children : out).push(it);
          stack.push(it);
        });
      return out;
    }
    function build_tree() {
      var t = typeof cfg.items === 'function' ? cfg.items() : cfg.items;
      tree = (t || readHeadings()).concat(
        extra.slice().sort(function (a, b) {
          return (a.order || 0) - (b.order || 0);
        })
      );
    }
    function flat(list, out) {
      (list || tree).forEach(function (x) {
        out.push(x);
        if (x.children) flat(x.children, out);
      });
      return out;
    }

    // ---- the part being read: the host says it, else the last heading above the reading line (a third below the bar)
    function barBottom() {
      var b =
        typeof cfg.bar === 'string' ? document.querySelector(cfg.bar) : cfg.bar || document.querySelector('header');
      return b ? Math.max(0, b.getBoundingClientRect().bottom) : 0;
    }
    function currentId() {
      if (cfg.current) return cfg.current();
      var top = barBottom(),
        line = top + (innerHeight - top) / 3,
        best = null;
      flat(null, []).forEach(function (x) {
        var h = x.id && document.getElementById(x.id);
        if (!h || x.module) return;
        var r = h.getBoundingClientRect();
        if (r.height || r.width) {
          if (r.top <= line) best = x.id;
        }
      });
      if (!best) {
        var f = flat(null, []).filter(function (x) {
          return !x.module;
        })[0];
        best = f ? f.id : null;
      }
      return best;
    }
    // the chain of rows from the top-level part down to the current one: each is marked, a folded part shows its mark on its own row
    function chain(id) {
      var path = [];
      (function walk(list, acc) {
        list.forEach(function (x) {
          if (path.length) return;
          var a = acc.concat([x.id]);
          if (x.id === id) path = a;
          else if (x.children) walk(x.children, a);
        });
      })(tree, []);
      return path;
    }

    // ---- drawing
    function countHtml(x) {
      var own = x.count != null,
        n = own ? (typeof x.count === 'function' ? x.count() : x.count) : cfg.count ? cfg.count(x.id, x) : null,
        lab = own ? x.countLabel : cfg.countLabel;
      if (n == null || n === '' || n === 0) return '';
      // the number is seen; a screen reader hears it with its label ("Widerstand, 5 found")
      return (
        '<span class="cpm-n"><span aria-hidden="true">' +
        esc(n) +
        '</span><span class="cpm-sr">, ' +
        esc(lab ? ht(lab, { n: n }) : n) +
        '</span></span>'
      );
    }
    function rowsHtml(list, depth) {
      return list
        .map(function (x) {
          var kids = x.children && x.children.length,
            f = kids && folded[x.id],
            read = !x.module && cfg.read && cfg.read(x.id, x);
          return (
            '<li class="cpm-li' +
            (depth ? '' : ' cpm-top') +
            (x.module ? ' cpm-mod' : '') +
            '" data-id="' +
            esc(x.id) +
            '"><div class="cpm-row">' +
            '<a class="cpm-a" href="#' +
            esc(x.id) +
            '" data-id="' +
            esc(x.id) +
            '"><span class="cpm-t">' +
            esc(ht(x.title)) +
            '</span>' +
            (read
              ? '<span class="cpm-read" title="' +
                esc(mt('Already read')) +
                '">✓<span class="cpm-sr"> ' +
                esc(mt('read')) +
                '</span></span>'
              : '') +
            countHtml(x) +
            '</a>' +
            (kids
              ? '<button type="button" class="cpm-fold" tabindex="-1" data-id="' +
                esc(x.id) +
                '" aria-expanded="' +
                (f ? 'false' : 'true') +
                '" aria-controls="' +
                uid +
                '-c-' +
                esc(x.id) +
                '" aria-label="' +
                esc(mt(f ? 'Expand: {name}' : 'Collapse: {name}', { name: ht(x.title) })) +
                '">' +
                icon('down') +
                '</button>'
              : '') +
            '</div>' +
            (kids
              ? '<ol class="cpm-sub" id="' +
                uid +
                '-c-' +
                esc(x.id) +
                '"' +
                (f ? ' hidden' : '') +
                '>' +
                rowsHtml(x.children, depth + 1) +
                '</ol>'
              : '') +
            '</li>'
          );
        })
        .join('');
    }
    // every part with sub-parts, at any depth (Collapse All folds them all, Codex 31); the button shows with two or more top-level ones
    function foldable() {
      var out = [];
      (function walk(list) {
        list.forEach(function (x) {
          if (x.children && x.children.length) {
            out.push(x);
            walk(x.children);
          }
        });
      })(tree);
      return out;
    }
    function topFoldable() {
      return tree.filter(function (x) {
        return x.children && x.children.length;
      });
    }
    function head() {
      var v = views[view],
        toc = view === 'toc',
        narrow = isNarrow();
      return (
        '<div class="cpm-hd">' +
        (toc
          ? ''
          : '<button type="button" class="cpm-back" title="' +
            esc(mt('Goes back to the contents')) +
            '">‹ ' +
            esc(mt('Contents')) +
            '</button>') +
        '<div class="cpm-hrow"><h2 id="' +
        uid +
        '-h" tabindex="-1">' +
        esc(toc ? mt('Contents') : ht(v && v.title)) +
        '</h2>' +
        (toc && topFoldable().length >= 2 ? '<button type="button" class="cpm-btn cpm-all"></button>' : '') +
        '<span class="cpm-right">' +
        (narrow
          ? ''
          : '<button type="button" class="cpm-btn cpm-keep" aria-pressed="' +
            (state === 'kept') +
            '" title="' +
            esc(
              mt(
                'Keeps the contents beside the text while you read; pressed again, they show only for a moment ({k})',
                { k: KS }
              )
            ) +
            '">' +
            icon('pin') +
            '<span>' +
            esc(mt('Keep Sidebar Open')) +
            '</span></button>') +
        '<button type="button" class="cpm-btn cpm-x" title="' +
        esc(mt('Closes the panel (Esc)')) +
        '">' +
        icon('close') +
        '<span>' +
        esc(mt('Close')) +
        '</span></button></span></div></div>'
      );
    }
    // drawn again (the language, a list, a view, another part opened): the tree comes back at its scroll place; the row of the part being read comes into view unless
    // the reader scrolled the panel away from it (byReader, until another part is read), as an outline that follows the cursor does (VS Code, Word's Navigation pane)
    var tocTop = 0,
      drawn = '',
      setAt = 0,
      byReader = false;
    function scrollPanel(y) {
      el.scrollTop = y;
      setAt = el.scrollTop;
    }
    function render() {
      if (!el) return;
      if (drawn === 'toc') tocTop = el.scrollTop;
      var inside = el.contains(document.activeElement); // the keyboard is in the panel: it is not moved under the reader
      el.setAttribute('lang', lang());
      if (view === 'toc') build_tree(); // the tree first: the head's Collapse All depends on it (Codex 43)
      el.innerHTML = head() + '<div class="cpm-body"></div>';
      body = el.querySelector('.cpm-body');
      if (view === 'toc') {
        body.innerHTML = '<ol class="cpm-list">' + rowsHtml(tree, 0) + '</ol>';
        scrollPanel(tocTop);
        mark(true, inside);
        allLabel();
      } else {
        var v = views[view];
        try {
          if (v && v.render) v.render(body, api);
        } catch (e) {
          console.error(e);
        }
        scrollPanel(0);
      }
      drawn = view;
      tight();
    }
    // the head on one line: where the names do not fit beside the title (a longer title, German, a narrow panel), 📌 shows without its name, then Collapse All, then ✕
    // (tooltip and accessible name stay); where even that is too wide, all names stay, on two lines
    var TIGHT = ['cpm-tight', 'cpm-tight2', 'cpm-tight3'];
    function tight() {
      var r = el && el.querySelector('.cpm-hrow');
      if (!r) return;
      var none = function () {
        TIGHT.forEach(function (c) {
          r.classList.remove(c);
        });
      };
      none();
      var h = r.querySelector('h2'),
        x = r.querySelector('.cpm-right'),
        two = function () {
          return !!h && !!x && h.offsetHeight > 0 && x.offsetTop >= h.offsetTop + h.offsetHeight - 4;
        };
      for (var i = 0; i < TIGHT.length && two(); i++) r.classList.add(TIGHT[i]);
      if (two()) none();
    }
    function allLabel() {
      var b = el && el.querySelector('.cpm-all');
      if (!b) return;
      var open = [].some.call(el.querySelectorAll('.cpm-fold'), function (f) {
        return f.getAttribute('aria-expanded') === 'true';
      });
      b.innerHTML =
        icon(open ? 'collapse' : 'expand') + '<span>' + esc(mt(open ? 'Collapse All' : 'Expand All')) + '</span>';
      b.title = mt(open ? 'Hides the sub-headings of every part' : 'Shows the sub-headings of every part');
      tight();
    }
    function fold(id, close) {
      var f = el.querySelector('.cpm-fold[data-id="' + cssq(id) + '"]');
      if (!f) return;
      var ol = document.getElementById(f.getAttribute('aria-controls')),
        a = f.parentNode.querySelector('.cpm-a'),
        it = flat(null, []).filter(function (x) {
          return x.id === id;
        })[0];
      if (ol) ol.hidden = close;
      f.setAttribute('aria-expanded', String(!close));
      f.setAttribute('aria-label', mt(close ? 'Expand: {name}' : 'Collapse: {name}', { name: it ? ht(it.title) : id }));
      if (close) folded[id] = 1;
      else delete folded[id];
      store.set(FOLDK, JSON.stringify(Object.keys(folded)));
      mark(true);
    }
    function cssq(s) {
      return String(s).replace(/["\\]/g, '\\$&');
    }
    // the part being read: its row (or its folded part's row) in the accent colour; in a kept panel it stays in view
    function mark(force, still) {
      // still: only the mark, the panel does not move
      if (!el || view !== 'toc') return;
      var id = currentId(),
        path = chain(id);
      if (!force && id === cur) return;
      if (id !== cur) byReader = false;
      cur = id;
      el.querySelectorAll('.cpm-a.cur').forEach(function (a) {
        a.classList.remove('cur');
        a.removeAttribute('aria-current');
      });
      for (var i = path.length - 1; i >= 0; i--) {
        var a = el.querySelector('.cpm-a[data-id="' + cssq(path[i]) + '"]');
        if (a && a.offsetParent !== null) {
          a.classList.add('cur');
          a.setAttribute('aria-current', 'location');
          if (state && !still && !byReader && !el.contains(document.activeElement)) reveal(a);
          break;
        }
      }
    }
    function reveal(a) {
      var r = a.getBoundingClientRect(),
        b = el.getBoundingClientRect();
      if (r.top < b.top + 60 || r.bottom > b.bottom - 30) scrollPanel(el.scrollTop + r.top - b.top - b.height / 3);
    }

    // ---- states: '' (closed), 'kept' (beside the text), 'peek' (over it)
    function defWidth() {
      return DEF_W;
    }
    function maxWidth() {
      return Math.max(CLOSE_BELOW, innerWidth - minText());
    }
    function width() {
      if (innerWidth < PHONE) return innerWidth;
      var s = +store.get(WIDK);
      return s ? Math.round(Math.min(maxWidth(), Math.max(CLOSE_BELOW, s))) : Math.min(defWidth(), maxWidth());
    }
    function place() {
      if (!el || !state) {
        if (split) split.hidden = true;
        return;
      }
      var top = state === 'kept' ? 0 : barBottom(),
        w = width(); // kept: the whole height beside the moved page; Peek: under the bar
      el.style.top = top + 'px';
      el.style.width = w + 'px';
      root.style.setProperty('--cpm-w', w + 'px');
      root.style.setProperty('--cpm-top', top + 'px');
      placeSplit(w, top);
      tight();
    }
    // the divider: dragged (pointer), ← → (10 px, ⇧ 50 px), Home / End, Enter or a double-click: the default width
    function placeSplit(w, top) {
      if (!split) {
        split = document.createElement('div');
        split.className = 'cpm-split';
        split.tabIndex = 0;
        split.setAttribute('role', 'separator');
        split.setAttribute('aria-orientation', 'vertical');
        split.setAttribute('aria-controls', uid);
        document.body.appendChild(split);
        var drag = null;
        split.addEventListener('pointerdown', function (e) {
          if (e.button) return;
          e.preventDefault();
          split.setPointerCapture(e.pointerId);
          drag = { x: e.clientX, w: width() };
          split.classList.add('on');
          root.classList.add('cpm-resizing');
        });
        split.addEventListener('pointermove', function (e) {
          if (!drag) return;
          var raw = drag.w + e.clientX - drag.x;
          drag.raw = raw;
          var w2 = Math.round(Math.min(maxWidth(), Math.max(CLOSE_BELOW, raw)));
          el.classList.toggle('cpm-will-close', raw < CLOSE_BELOW);
          setWidth(w2, true);
        });
        var end = function () {
          if (!drag) return;
          var d = drag;
          drag = null;
          split.classList.remove('on');
          root.classList.remove('cpm-resizing');
          el.classList.remove('cpm-will-close');
          if (d.raw != null && d.raw < CLOSE_BELOW) {
            store.remove(WIDK); // ☰ brings it back at the default width
            place();
            if (state === 'kept') openSet(false);
            setState('');
            if (btn) btn.focus();
            return;
          }
          if (d.raw != null) {
            store.set(WIDK, String(parseInt(el.style.width, 10)));
            place();
          }
        };
        split.addEventListener('pointerup', end);
        split.addEventListener('pointercancel', end);
        split.addEventListener('dblclick', function () {
          store.remove(WIDK);
          place();
        });
        split.addEventListener('keydown', function (e) {
          var st = e.shiftKey ? 50 : 10,
            w0 = width(),
            w2 = null;
          if (e.key === 'ArrowLeft') w2 = w0 - st;
          else if (e.key === 'ArrowRight') w2 = w0 + st;
          else if (e.key === 'Home') w2 = CLOSE_BELOW;
          else if (e.key === 'End') w2 = maxWidth();
          else if (e.key === 'Enter') {
            e.preventDefault();
            store.remove(WIDK);
            place();
            return;
          }
          if (w2 == null) return;
          e.preventDefault();
          setWidth(Math.round(Math.min(maxWidth(), Math.max(CLOSE_BELOW, w2))));
          store.set(WIDK, String(width()));
        });
      }
      split.hidden = innerWidth < PHONE;
      split.style.top = top + 'px';
      split.style.left = w - 4 + 'px';
      split.style.zIndex = state === 'kept' ? '21' : ''; // kept: just above the panel, not above the page's overlays
      splitLabel();
      split.setAttribute('aria-valuenow', String(w));
      split.setAttribute('aria-valuemin', String(CLOSE_BELOW));
      split.setAttribute('aria-valuemax', String(maxWidth()));
    }
    function splitLabel() {
      if (split) {
        split.setAttribute('aria-label', mt('Contents width'));
        split.title = mt('Drag to change the width of the contents; double-click: the default width (← →)');
        split.setAttribute('lang', lang());
      }
    }
    function chipLabel() {
      chip.textContent = mt('↩ Back');
      chip.title = mt('Goes back to where you were before the link');
      chip.setAttribute('lang', lang());
    }
    function setWidth(w, live) {
      if (!live) store.set(WIDK, String(w));
      else {
        el.style.width = w + 'px';
        root.style.setProperty('--cpm-w', w + 'px');
        split.style.left = w - 4 + 'px';
        split.setAttribute('aria-valuenow', String(w));
      }
      if (!live) place();
    }
    function modal(m) {
      // the phone's Peek: a modal dialog, the page behind it inert (the core's helper, ÖNERİ-523)
      el.setAttribute('role', m ? 'dialog' : 'navigation');
      if (m) el.setAttribute('aria-modal', 'true');
      else el.removeAttribute('aria-modal');
      PC.inertOthers(uid, m, el);
    }
    function setState(s, focus) {
      if (!build()) return;
      var was = state;
      if (s === 'kept' && isNarrow()) s = 'peek';
      if (was && view === 'toc') keptTop = el.scrollTop; // opened again, the panel comes back at the same place (§2)
      if (s === 'peek' && was !== 'peek') {
        PC.panels.closeOthers(closePeek);
        if (!el.contains(document.activeElement)) back = document.activeElement;
      }
      state = s;
      if (!s) view = 'toc'; // a closed panel opens on Contents again, whatever it showed last: ☰ is named Contents (WCAG 2.4.6, 4.1.2)
      el.classList.remove('closing', 'picked-wait');
      var splitFocus = split && document.activeElement === split;
      el.hidden = !s;
      el.classList.toggle('kept', s === 'kept');
      el.classList.toggle('peek', s === 'peek');
      if (!s && split) {
        split.hidden = true;
        split.classList.remove('on');
        root.classList.remove('cpm-resizing');
      }
      root.classList.toggle('cpm-kept', s === 'kept');
      root.classList.toggle('cpm-open', !!s);
      if (s) {
        if (!was || view === 'toc' || s !== was) render();
        place();
        if (!was && view === 'toc') {
          scrollPanel(keptTop);
          byReader = false;
          mark(true);
        }
      }
      modal(s === 'peek' && innerWidth < PHONE);
      if (btn) btn.setAttribute('aria-expanded', String(!!s));
      if (s && focus) {
        var a = el.querySelector('.cpm-a.cur') || el.querySelector('.cpm-a') || el.querySelector('h2');
        if (a) {
          a.focus({ preventScroll: true });
          if (a.classList.contains('cpm-a')) reveal(a);
        }
      }
      if (!s && was && focusAfter) {
        focusAfter.focus({ preventScroll: true });
        focusAfter = null;
      } else if (!s && was && (el.contains(document.activeElement) || splitFocus)) {
        var f = back && back.isConnected ? back : btn;
        if (f && f.focus) f.focus();
      }
      if (cfg.onState)
        try {
          cfg.onState(s, was);
        } catch (e) {
          console.error(e);
        }
      try {
        window.dispatchEvent(new Event('resize'));
      } catch (e) {} // the text column changed width: the host's own measures follow
    }
    // a chosen row lights up, then the panel slides away (ui-template.md §2: "kısa animasyonla")
    function closeAnimated(a) {
      if (state !== 'peek') return;
      if (a) a.classList.add('picked');
      var r = reduce(),
        s0 = el;
      setTimeout(
        function () {
          if (state !== 'peek') return;
          s0.classList.add('closing');
          setTimeout(
            function () {
              if (s0.classList.contains('closing')) setState('');
            },
            r ? 0 : 230
          );
        },
        r ? 120 : 160
      );
    }
    function closePeek() {
      if (state === 'peek') setState('');
    }
    PC.panels.add(closePeek);
    function toggleKeep() {
      // ⌃ ⌘ S (Finder's Show Sidebar): kept open ↔ closed; a narrow window: peek
      if (isNarrow()) {
        setState(state ? '' : 'peek', true);
        return;
      }
      if (state === 'kept') {
        openSet(false);
        setState('', false);
      } else {
        keepSet(true);
        openSet(true);
        setState('kept', state !== 'peek');
      }
    }
    // ☰: open in the last mode (📌 pressed: beside the text, else over it), or close; the mode does not change (ÖNERİ-522 A)
    function toggleOpen(kb) {
      if (state) {
        if (state === 'kept') openSet(false);
        setState('');
        return;
      }
      if (keepPref() && !isNarrow()) {
        openSet(true);
        setState('kept', !!kb);
      } else setState('peek', true);
    }
    function togglePeek(kb) {
      // C: for a moment; with the panel kept open it takes the focus there
      if (state === 'kept') {
        if (view !== 'toc') show('toc');
        var a = el.querySelector('.cpm-a.cur') || el.querySelector('h2');
        if (a) a.focus();
        return;
      }
      if (state === 'peek') {
        setState('');
        return;
      }
      setState('peek', true);
    }

    // ---- other views in the same panel (help, lists): "‹ Contents" goes back
    function addView(v) {
      views[v.id] = v;
      return api;
    }
    function show(id) {
      if (id !== 'toc' && !views[id]) return api;
      view = id;
      if (!state) setState(keepPref() && !isNarrow() ? 'kept' : 'peek', false);
      else render();
      var h = el.querySelector(id === 'toc' ? '.cpm-a.cur, h2' : 'h2');
      if (h) h.focus();
      setAt = el.scrollTop;
      return api;
    }

    // ---- input
    function go(id, a, kb) {
      var it = flat(null, []).filter(function (x) {
        return x.id === id;
      })[0];
      if (it && it.onSelect) {
        // a row that opens another view of the panel (Notes) keeps the panel open; any other closes Peek (Codex 30)
        var v0 = view;
        try {
          it.onSelect(it, api);
        } catch (e) {
          console.error(e);
        }
        if (view === v0) closeAnimated(a);
        return;
      }
      if (cfg.onNavigate && cfg.onNavigate(id, it) === true) {
        closeAnimated(a);
        return;
      }
      var t = document.getElementById(id);
      if (!t) return;
      var y = t.getBoundingClientRect().top + scrollY - barBottom() - 8;
      PC.places.ownScroll(300);
      window.scrollTo({ top: Math.max(0, y), behavior: reduce() ? 'auto' : 'instant' });
      try {
        history.replaceState(history.state, '', '#' + encodeURIComponent(id));
      } catch (e) {}
      if (state === 'peek' || kb) {
        // the focus goes to the part; behind a modal panel (phone) once the panel has closed
        if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
        if (el.getAttribute('aria-modal') === 'true') focusAfter = t;
        else t.focus({ preventScroll: true });
      }
      setTimeout(function () {
        mark(true);
      }, 30);
      closeAnimated(a);
    }
    function wire() {
      el.addEventListener(
        'scroll',
        function () {
          if (Math.abs(el.scrollTop - setAt) > 1) {
            setAt = el.scrollTop;
            byReader = true;
          }
        },
        { passive: true }
      );
      el.addEventListener('click', function (e) {
        var t = e.target,
          a;
        if (t.closest('.cpm-x')) {
          // ✕: a view goes back to a kept Contents; Close also ends Keep Open
          if (view !== 'toc' && state === 'kept') {
            show('toc');
            return;
          }
          if (state === 'kept') openSet(false); // the mode stays: ☰ opens it beside the text again (ÖNERİ-522 A)
          setState('');
          var f = back && back.isConnected ? back : btn;
          if (f && f.focus) f.focus();
          return;
        }
        if (t.closest('.cpm-back')) {
          show('toc');
          return;
        }
        if (t.closest('.cpm-keep')) {
          if (state === 'kept') {
            keepSet(false);
            setState('peek', false);
          } else {
            keepSet(true);
            openSet(true);
            setState('kept', false);
          }
          var k = el.querySelector('.cpm-keep');
          if (k) k.focus();
          return;
        }
        if (t.closest('.cpm-all')) {
          var open = [].some.call(el.querySelectorAll('.cpm-fold'), function (f) {
            return f.getAttribute('aria-expanded') === 'true';
          });
          foldable().forEach(function (x) {
            fold(x.id, open);
          });
          allLabel();
          return;
        }
        var fb = t.closest('.cpm-fold');
        if (fb) {
          fold(fb.dataset.id, fb.getAttribute('aria-expanded') === 'true');
          allLabel();
          return;
        }
        if ((a = t.closest('.cpm-a'))) {
          e.preventDefault();
          go(a.dataset.id, a, e.detail === 0);
        }
      });
      // tree keys: ↑ ↓ the next visible row, → opens a part, ← closes it (or goes to its part), Home End
      el.addEventListener('keydown', function (e) {
        var a = e.target.closest && e.target.closest('.cpm-a');
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (state === 'peek') {
            setState('');
          } else if (view !== 'toc') show('toc');
          else {
            var f = btn || back;
            if (f && f.focus) f.focus();
          }
          return;
        }
        if (e.key === 'Tab' && el.getAttribute('aria-modal') === 'true') {
          PC.trapTab(el, e);
          return;
        } // the core's Tab trap (ÖNERİ-523)
        if (!a) return;
        var vis = [].filter.call(el.querySelectorAll('.cpm-a'), function (x) {
            return x.offsetParent !== null;
          }),
          i = vis.indexOf(a),
          li = a.closest('.cpm-li'),
          id = a.dataset.id;
        var d = { ArrowDown: 1, ArrowUp: -1, Home: -1e3, End: 1e3 }[e.key];
        if (d) {
          e.preventDefault();
          vis[Math.max(0, Math.min(vis.length - 1, Math.abs(d) > 1 ? (d > 0 ? vis.length - 1 : 0) : i + d))].focus();
          return;
        }
        var fb2 = li.querySelector(':scope > .cpm-row > .cpm-fold'),
          ex = fb2 ? fb2.getAttribute('aria-expanded') : null;
        if (e.key === 'ArrowRight' && ex === 'false') {
          e.preventDefault();
          fold(id, false);
          allLabel();
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          if (ex === 'true') {
            fold(id, true);
            allLabel();
            return;
          }
          var up = li.parentNode.closest('.cpm-li');
          if (up) up.querySelector('.cpm-a').focus();
        }
      });
    }
    // Peek opened on purpose (☰, C) does not close when the pointer leaves it: only a chosen part, a click on the text, Esc or ✕ close it
    // (Edge's Favorites flyout, Material's modal drawer; ÖNERİ-521 A)
    // Light dismiss (§10.8, the page core's): with Peek open, a press that starts and ends outside only closes it; the page does not act
    // on that click (wired in build())

    // ---- keys: C (peek) through the page core's shortcut registry: it runs while the settings module's Single-key shortcuts switch is
    // on (single-key shortcuts need ayarlar-modulu, WCAG 2.1.4); without it only when the host asks (keyC: true). ⌃ ⌘ S (keep open) always
    var KS = PC.combo ? PC.combo('ctrl+meta', 'S') : '⌃ ⌘ S';
    if (PC.keys.info)
      PC.keys.info(
        KS,
        function () {
          return mt('Keep Sidebar Open');
        },
        { owner: 'icindekiler-modulu' }
      );
    if (PC.keys.info)
      PC.keys.info(
        '↑ ↓ → ←',
        function () {
          return mt('Move through the contents; → ← open or close a part');
        },
        { owner: 'icindekiler-modulu' }
      ); // Claude L2
    // the phone's Peek is modal (the page behind it inert): no single key runs behind it (§10.13; Gemini 17)
    PC.keys.pause(function () {
      return state === 'peek' && innerWidth < PHONE;
    });
    if (cfg.keyC !== false)
      PC.keys.add(
        'c',
        function () {
          if (!(cfg.busy && cfg.busy())) togglePeek(true);
        },
        {
          id: 'contents',
          label: function () {
            return mt('Contents for a moment');
          },
          owner: 'icindekiler-modulu',
          standalone: cfg.keyC === true,
        }
      );
    // Clear This File's Browser Data… (the page core's 'clear' event): the folded parts of this page open again in memory too
    if (PC.onClear)
      PC.onClear(function (info) {
        if (info.keys && info.keys.indexOf(FOLDK) < 0) return;
        folded = {};
        if (el) render();
      });
    document.addEventListener('keydown', function (e) {
      var modal = PC.modalOpen ? PC.modalOpen() : !!document.querySelector('dialog[open]');
      if (e.key === 'Escape' && state === 'peek' && !el.contains(e.target) && !modal) {
        e.preventDefault();
        setState('');
        return;
      }
      if (
        e.ctrlKey &&
        e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        !modal &&
        (e.code === 'KeyS' || String(e.key).toLowerCase() === 's')
      ) {
        e.preventDefault();
        toggleKeep();
      }
    });

    // ---- "↩ Back" after a link inside the page: a chip at the target goes back to where the reader was; it goes away after 15 s or
    // when the reader scrolls on by most of a screen
    var chip = null,
      from = null,
      chipT = 0,
      chipY = 0;
    function hideChip() {
      if (chip) chip.hidden = true;
      clearTimeout(chipT);
    }
    if (cfg.backChip !== false) {
      document.addEventListener(
        'click',
        function (e) {
          var a = e.target.closest && e.target.closest('a[href^="#"]');
          if (!a || a.getAttribute('href').length < 2 || e.defaultPrevented) return;
          if (a.closest('.cpm-panel, header, nav, [data-no-back]' + (cfg.backChipSkip ? ', ' + cfg.backChipSkip : '')))
            return;
          var t = document.getElementById(PC.safeDecode(a.getAttribute('href').slice(1)));
          if (!t) return;
          from = { y: scrollY, hash: location.hash, id: currentId() };
          setTimeout(function () {
            var r = t.getBoundingClientRect();
            if (!r.height && !r.width) return;
            if (!chip) {
              chip = document.createElement('button');
              chip.type = 'button';
              chip.className = 'cpm-chip';
              chip.hidden = true;
              document.body.appendChild(chip);
              chip.addEventListener('click', function () {
                var f = from;
                hideChip();
                if (!f) return;
                if (cfg.onNavigate && f.id) cfg.onNavigate(f.id, null, true);
                PC.places.ownScroll(300);
                window.scrollTo({ top: f.y, behavior: 'instant' });
                from = null;
                try {
                  history.replaceState(history.state, '', f.hash || location.pathname + location.search);
                } catch (er) {}
              });
            }
            chipLabel();
            chip.hidden = false;
            chip.style.top = Math.max(r.top, barBottom() + 8) + scrollY + 'px';
            chip.style.left =
              Math.max(
                8,
                Math.min(
                  r.right + scrollX - chip.offsetWidth,
                  scrollX + document.documentElement.clientWidth - chip.offsetWidth - 8
                )
              ) + 'px';
            chipY = scrollY;
            clearTimeout(chipT);
            chipT = setTimeout(hideChip, 15000);
          }, 350);
        },
        true
      );
      addEventListener(
        'scroll',
        function () {
          if (chip && !chip.hidden && Math.abs(scrollY - chipY) > innerHeight * 0.75) hideChip();
        },
        { passive: true }
      );
    }

    // ---- page events
    var raf = 0;
    addEventListener(
      'scroll',
      function () {
        if (!state || raf) return;
        raf = requestAnimationFrame(function () {
          raf = 0;
          mark(false);
          place();
        });
      },
      { passive: true }
    );
    var lastN = null;
    function fit() {
      // after a resize, and by the host when the text needs more or less room than before (a second column came or went)
      if (!el) return;
      var n = isNarrow(),
        cross = lastN !== null && lastN !== n;
      lastN = n;
      if (cross) {
        // a narrow window has no kept panel; back to wide, the remembered choice comes back
        if (n && state === 'kept') setState('');
        else if (!n && !state && keepPref() && openPref()) setState('kept', false);
        else if (state) render();
      }
      if (state) {
        place();
        modal(state === 'peek' && innerWidth < PHONE);
      }
    }
    addEventListener('resize', fit);
    if (SP && SP.on)
      SP.on('contentsKeep', function (v) {
        if (!selfSet) {
          if (v && !state && !isNarrow()) {
            openSet(true);
            setState('kept', false);
          } else if (!v && state === 'kept') setState('');
        }
      });
    PC.onLang(function () {
      relabel();
    });
    function relabel() {
      if (state) render();
      label();
      splitLabel();
      if (chip) chipLabel();
    } // every text the module has on the page

    // ---- the host's buttons and the panel
    function label() {
      if (btn) {
        btn.setAttribute('aria-label', mt('Contents'));
        btn.title = mt(
          'Shows or hides the contents ({key:contents}); 📌 in the panel keeps them beside the text ({k})',
          { k: KS }
        );
      }
    }
    function wireButtons() {
      // one ☰ button (ÖNERİ-522 A); a host page made before still giving a ⌄ peek button: that button is hidden
      var b = typeof cfg.button === 'string' ? document.querySelector(cfg.button) : cfg.button,
        p = typeof cfg.peekButton === 'string' ? document.querySelector(cfg.peekButton) : cfg.peekButton;
      if (b && b !== btn) {
        btn = b;
        if (!btn.innerHTML.trim()) btn.innerHTML = icon('list');
        btn.setAttribute('aria-expanded', 'false');
        btn.removeAttribute('aria-pressed');
        btn.setAttribute('aria-controls', uid);
        btn.addEventListener('click', function (e) {
          back = btn;
          toggleOpen(e.detail === 0);
        });
      }
      if (p && p !== b) p.hidden = true;
      label();
    }
    function build() {
      if (built) return true;
      if (!document.body) return false;
      el = document.createElement('nav');
      el.className = 'cpm-panel';
      el.id = uid;
      el.hidden = true;
      el.setAttribute('aria-labelledby', uid + '-h');
      document.body.appendChild(el);
      built = true;
      wire();
      PC.lightDismiss(
        el,
        function () {
          setState('');
        },
        {
          eat: true,
          when: function () {
            return state === 'peek';
          },
          inside: function () {
            return [btn, split];
          },
        }
      );
      return true;
    }
    function start() {
      wireButtons();
      build();
      lastN = isNarrow();
      if (keepPref() && openPref() && !isNarrow()) setState('kept', false);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else setTimeout(start, 0);

    var api = {
      open: function (how) {
        setState(how === 'peek' ? 'peek' : 'kept', true);
        return api;
      },
      close: function () {
        setState('');
        return api;
      },
      toggleKeep: function () {
        toggleKeep();
        return api;
      },
      togglePeek: function () {
        togglePeek(false);
        return api;
      },
      toggle: function () {
        toggleOpen(false);
        return api;
      },
      fit: function () {
        fit();
        return api;
      },
      state: function () {
        return state;
      },
      view: function () {
        return view;
      },
      refresh: function () {
        if (state && view === 'toc') render();
        return api;
      },
      marks: function () {
        mark(true);
        return api;
      },
      current: currentId,
      addView: addView,
      show: show,
      add: function (g) {
        extra = extra.filter(function (x) {
          return x.id !== g.id;
        });
        g.module = true;
        extra.push(g);
        if (state && view === 'toc') render();
        return api;
      },
      remove: function (id) {
        extra = extra.filter(function (x) {
          return x.id !== id;
        });
        if (state && view === 'toc') render();
        return api;
      },
      collapseAll: function (close) {
        if (!state || view !== 'toc') return api;
        foldable().forEach(function (x) {
          fold(x.id, close !== false);
        });
        allLabel();
        return api;
      },
      tree: function () {
        build_tree();
        return tree;
      },
      element: function () {
        build();
        return el;
      },
      lang: lang,
      text: mt,
      relabel: relabel,
      buttons: function (b) {
        cfg.button = b;
        wireButtons();
        return api;
      },
    };
    return api;
  }

  return { create: create, TEXT: TEXT, icon: icon, version: VERSION };
})();
