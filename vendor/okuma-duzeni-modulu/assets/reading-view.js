// reading-view.js - the reading view of a single-file HTML tool (okuma-duzeni-modulu skill): one section at a time or all of them one
// after the other, the way from section to section (links at a section's end, N and P, ← →, a swipe), the place the reader left and the
// browser's Back to it, read marks, a toolbar that moves away while the reader scrolls down, a progress line and Skip to Text.
// One global: ReadingView. Needs the page core (PageCore with places and menu); the settings module, when the page has it, keeps the view
// and the toolbar's switch. API and decisions: README.md.
var ReadingView =
  window.ReadingView ||
  (function () {
    'use strict';
    var VERSION = '1.1.3';
    var TEXT = []; // [[en, tr, de]], from reading-view-text.json
    var PC = window.PageCore;
    var P = PC.places;
    var root = document.documentElement;
    var DOWN = 24; // px the reader scrolls down before the bar goes, and up before it comes back; slow or fast does not matter
    var UP = 8;
    var GAP = 12; // between the bar and a place shown under it
    var KEYS = { next: 'n', previous: 'p', nextStep: ']', previousStep: '[', toolbar: 'h', view: null, markRead: null };

    function one(x) {
      return typeof x === 'string' ? document.querySelector(x) : x || null;
    }
    function make(tag, cls) {
      var e = document.createElement(tag);
      if (cls) e.className = cls;
      if (tag === 'button') e.type = 'button';
      return e;
    }
    function drawn(e) {
      return !!e && e.getClientRects().length > 0;
    }

    function create(cfg) {
      cfg = Object.assign(
        { key: 'reading', bar: 'header', scope: 'main', sections: 'main > section[id]', view: 'scroll' },
        cfg
      );
      var SP = cfg.settings || null;
      var mt = PC.texts(TEXT, cfg);
      var page = cfg.page || PC.pagePath();
      var bar = one(cfg.bar);
      var scope = one(cfg.scope);
      var store = cfg.store;
      var hooks = {};
      var REV = [];
      var secs = []; // [{id, el, title, with: [elements shown with it]}]
      var cur = null;
      var view = '';
      var pinned = false;

      function host(x) {
        return mt.host(x);
      }
      function fire(name, info) {
        (hooks[name] || []).slice().forEach(function (f) {
          try {
            f(info);
          } catch (e) {
            console.error(e);
          }
        });
      }
      function single() {
        return view === 'single';
      }

      // ================================================================ the sections
      function list() {
        var L = typeof cfg.sections === 'function' ? cfg.sections() : document.querySelectorAll(cfg.sections);
        var had = secs;
        secs = [].map.call(L, function (x) {
          var s = x.nodeType === 1 ? { id: x.id, el: x } : x;
          var old = had.filter((o) => o.el === s.el)[0]; // its row and links stand in the page already
          return Object.assign(old || { with: [] }, s);
        });
      }
      function away(s) {
        return s.el.hidden || (cfg.hidden ? !!cfg.hidden(s.el) : false);
      }
      function shown() {
        return secs.filter((s) => !away(s));
      }
      function titleOf(s) {
        if (s.title) return host(s.title);
        if (cfg.title) return host(cfg.title(s.el)) || s.id;
        var h = s.el.querySelector('h1,h2,h3');
        return h ? PC.plainText(h, { flat: true }) : s.id;
      }
      function byId(id) {
        return secs.filter((s) => s.id === id)[0] || null;
      }
      function near(d, from) {
        var i = secs.indexOf(from || cur) + d;
        while (secs[i] && away(secs[i])) i += d;
        return secs[i] || null;
      }
      // the section an element stands in; of a heading above sections the first one under it
      function sectionOf(el) {
        var s = secs.filter((x) => x.el.contains(el))[0];
        if (s) return s;
        return (
          secs.filter((x) => x.el.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING && !away(x))[0] || null
        );
      }
      // Single Page: everything but the section read is out of sight (on screen only; what is printed is the print module's)
      function mark() {
        var all = [];
        secs.forEach(function (s) {
          all = all.concat(s.el, s.with);
        });
        var keep = cur ? [cur.el].concat(cur.with) : [];
        all.forEach(function (e) {
          e.classList.toggle('rv-off', single() && keep.indexOf(e) < 0);
        });
        root.classList.toggle('rv-single', single());
      }
      // by: how the reader came here: 'scroll', 'go' (a key, a link, the contents), 'back' (the browser's Back, a place kept), or what show() was told
      function setCur(s, by) {
        var was = cur;
        if (!s || s === cur) return;
        cur = s;
        mark();
        if (single()) flowHeight(true);
        pagers();
        stepNow = -1;
        fire('section', { section: s, was: was, by: by || 'scroll' });
        if (single()) flowHeight(true); // a row of the bar the tool draws for this section
        progress();
      }

      // ================================================================ the bar
      // its height in the page's flow stays what it was: a second row that comes or goes with the section, or a timer's chip, would move the
      // text and, at the end of the page, change the section again (the bar went in and out there, 48 px each time)
      var flow = 0;
      function flowHeight(again) {
        if (!bar) return;
        var h = bar.offsetHeight;
        if (again || !flow) flow = h;
        bar.style.marginBottom = flow - h ? flow - h + 'px' : '';
        root.style.setProperty('--rv-bar', h + 'px');
        root.style.setProperty('--rv-top', (hiddenBar() ? 0 : h) + 'px');
      }
      function hiddenBar() {
        return root.classList.contains('rv-bar-hidden');
      }
      function hideBar(h) {
        if (!bar || h === hiddenBar()) return;
        root.classList.toggle('rv-bar-hidden', h);
        flowHeight();
        fire('bar', { shown: !h, height: bar.offsetHeight });
      }
      function showNow() {
        // also when it is on its way already
        bar.style.transition = 'none';
        hideBar(false);
        void bar.offsetHeight;
        bar.style.transition = '';
      }
      var barUntil = 0;
      var overBar = false; // the mouse; a tap leaves :hover behind
      function holdBar(ms) {
        P.ownScroll(ms || 300);
        barUntil = Date.now() + (ms || 300);
        went = 0;
        hideBar(false);
      }
      function busy() {
        var a = document.activeElement;
        if (pinned || Date.now() < barUntil || (SP && SP.isOpen && SP.isOpen()) || (cfg.busy && cfg.busy()))
          return true;
        if (PC.modalOpen() || document.querySelector('[role=menu]:not([hidden])')) return true;
        // a control of the bar with the keyboard's focus is never taken out of sight (WCAG 2.4.11), nor one under the pointer
        try {
          if (bar.contains(a) && a.matches(':focus-visible')) return true;
        } catch (e) {}
        return overBar;
      }
      var lastY = scrollY;
      var went = 0; // how far the page went in one direction
      function barScroll() {
        var dy = scrollY - lastY;
        lastY = scrollY;
        if (!bar || !dy) return;
        if (scrollY <= bar.offsetHeight) return hideBar(false);
        if (P.ownScroll()) {
          went = 0;
          return;
        }
        went = went > 0 === dy > 0 ? went + dy : dy;
        if (went < -UP) hideBar(false);
        else if (went > DOWN && !busy()) hideBar(true);
      }
      if (bar) {
        bar.classList.add('rv-bar');
        bar.addEventListener('focusin', showNow);
        // a panel is about to open (each one asks the others to close): it takes its place from the bar, which stands there at once
        PC.panels.add(showNow);
        bar.addEventListener('pointerenter', function (e) {
          overBar = e.pointerType === 'mouse';
        });
        bar.addEventListener('pointerleave', function () {
          overBar = false;
        });
        addEventListener(
          'pointermove',
          function (e) {
            if (e.pointerType === 'mouse' && e.clientY < 24) hideBar(false);
          },
          { passive: true }
        );
        if (typeof ResizeObserver !== 'undefined')
          new ResizeObserver(function () {
            flowHeight(scrollY < 1);
          }).observe(bar);
      }

      // ================================================================ where the reader is: section, progress
      // continuous: the section at a line a third down the window; near the end of the page the line goes down with the rest of the way, so
      // every short last section gets its turn, once, and nothing depends on the height of the bar
      function spy() {
        var L = shown();
        var rest = root.scrollHeight - innerHeight - scrollY;
        var y = Math.max(innerHeight / 3, innerHeight - rest);
        var s = L[0];
        L.forEach(function (x) {
          if (x.el.getBoundingClientRect().top <= y) s = x;
        });
        setCur(s);
      }
      var line = null;
      var state = { index: 0, count: 0, percent: 0 };
      function progress() {
        var L = shown();
        var what = cfg.progress === undefined ? (single() ? 'section' : 'page') : cfg.progress;
        if (!cur) return;
        var a = what === 'section' ? cur.el : L[0].el;
        var z = what === 'section' ? cur.el : L[L.length - 1].el;
        var from = a.getBoundingClientRect().top + scrollY - (bar ? bar.offsetHeight : 0) - GAP;
        if (what === 'page') from = 0;
        var to = Math.min(z.getBoundingClientRect().bottom + scrollY, root.scrollHeight) - innerHeight;
        var f = to <= from ? 1 : Math.max(0, Math.min(1, (scrollY - from) / (to - from)));
        state = {
          index: L.indexOf(cur) + 1,
          count: L.length,
          percent: Math.round(f * 100),
          read: L.filter((s) => isRead(s.id)).length,
        };
        if (line) {
          line.firstChild.style.width = (f * 100).toFixed(1) + '%';
          line.setAttribute('aria-valuenow', state.percent);
          line.setAttribute(
            'aria-valuetext',
            mt('{n} %', { n: state.percent }) +
              (L.length > 1 ? ', ' + mt('{i} of {n}', { i: state.index, n: state.count }) : '')
          );
        }
        [].forEach.call(document.querySelectorAll('.rv-count'), function (e) {
          e.textContent = state.index + ' / ' + state.count;
        });
        fire('progress', state);
      }

      // ================================================================ sub-sections
      var stepNow = -1;
      function steps() {
        return cfg.steps && cur
          ? [].filter.call(cur.el.querySelectorAll(cfg.steps), (h) => !(cfg.stepSkip && h.closest(cfg.stepSkip)))
          : [];
      }
      function stepAt(L) {
        var y = P.barBottom() + GAP + 2;
        var k = -1;
        L.forEach(function (h, i) {
          if (drawn(h) && h.getBoundingClientRect().top <= y) k = i;
        });
        return k;
      }
      function step(d) {
        var L = steps();
        var k = stepAt(L);
        var s;
        if (d < 0 && k >= 0 && P.barBottom() + GAP - L[k].getBoundingClientRect().top > 60)
          return show(L[k], { history: false });
        do k += d;
        while (L[k] && !drawn(L[k]));
        if (L[k]) return show(L[k], { history: false });
        if (d < 0 && !atStart()) return show(cur.el, { history: false });
        s = near(d);
        if (s) show(s.el);
      }
      function stepMark() {
        if (!cfg.steps) return;
        var L = steps();
        var k = stepAt(L);
        if (k === stepNow) return;
        stepNow = k;
        fire('step', { steps: L, index: k });
      }

      // ================================================================ going somewhere
      function reveal(el) {
        var up = [];
        for (var e = el; e && e !== document.body; e = e.parentElement) up.unshift(e);
        up.forEach(function (x) {
          if (
            x.tagName === 'DETAILS' &&
            x !== el &&
            !x.open &&
            !(x.firstElementChild && x.firstElementChild.tagName === 'SUMMARY' && x.firstElementChild.contains(el))
          )
            x.open = true;
          if (!x.hidden && getComputedStyle(x).display !== 'none') return;
          REV.some(function (r) {
            if (!x.matches(r[0])) return false;
            r[1](x, el);
            return !x.hidden && getComputedStyle(x).display !== 'none';
          });
        });
      }
      function goTo(y) {
        P.ownScroll(300);
        scrollTo({ top: Math.max(0, y), behavior: 'instant' });
        lastY = scrollY;
      }
      // brings an element (or the start of a section) under the bar, which is shown. o.history: 'push' (a step of its own for the browser's
      // Back: default in Single Page when the section changes), 'replace', false (the address stays); o.focus: the focus goes there too
      function show(x, o) {
        var el = typeof x === 'string' ? document.getElementById(x) : x && x.el ? x.el : x;
        var s = el && sectionOf(el);
        var was = cur;
        var how;
        o = o || {};
        if (!el || !s) return false;
        unpin();
        stamp();
        holdBar();
        if (bar && o.scroll === false) showNow(); // the caller scrolls itself and measures the bar: it stands there already, not on its way
        if (single() || s.el === el) setCur(s, o.by || 'go');
        reveal(el);
        var start = el === s.el;
        function put() {
          // the first section of the page, and every one of Single Page, starts at the top of the page (with what stands above it)
          if (start && (single() || s === shown()[0])) goTo(0);
          else goTo(el.getBoundingClientRect().top + scrollY - (bar ? bar.offsetHeight : 0) - GAP);
        }
        if (o.scroll !== false) {
          if (o.hold) hold(put);
          else put();
        }
        how = o.history === undefined ? (single() && s !== was ? 'push' : 'replace') : o.history;
        if (how) entry(how, el.id || s.id);
        if (!single()) spy();
        progress();
        stepMark();
        if (o.focus) focusOn(el);
        moved = true;
        soon();
        return true;
      }
      function focusOn(el) {
        if (!el.matches('a[href],button,input,select,textarea,[tabindex]')) {
          el.tabIndex = -1;
          el.addEventListener(
            'blur',
            function () {
              el.removeAttribute('tabindex');
            },
            { once: true }
          );
        }
        el.focus({ preventScroll: true });
      }
      function atStart() {
        if (!cur) return true;
        if (single()) return scrollY < 26;
        return (
          cur.el.getBoundingClientRect().top >= (bar ? bar.offsetHeight : 0) + GAP - 26 ||
          (cur === shown()[0] && scrollY < 26)
        );
      }
      // P inside a section goes to its beginning first, at its beginning to the one before (as the previous key of a player)
      function go(d) {
        var s = d < 0 && !atStart() ? cur : near(d);
        if (!s) return false;
        show(s.el);
        return true;
      }

      // ================================================================ the place the reader left
      // {section, place: PageCore.places.make(), d: its line's distance from the bar, r: the line's part of the block}. It is kept in the
      // browser for the next visit and, with the address the page writes itself, in the entry of the browser's history: an entry with it
      // is this page's own and brings its place back (Back, Forward, a reload); an address without it came from outside and is followed
      var moved = false;
      var placeT = 0;
      var place = null;
      var PLACE = { scope: scope, keyOf: cfg.keyOf, byKey: cfg.byKey };
      function here() {
        var at, r, s;
        if (!cur) return null;
        if (scrollY < 2) return { section: cur.id, top: true };
        at = P.atLine();
        s = at && secs.filter((x) => x.el.contains(at.el))[0];
        if (!s) return { section: cur.id, d: Math.round(cur.el.getBoundingClientRect().top - P.barBottom()) };
        r = at.el.getBoundingClientRect();
        return {
          section: s.id,
          place: P.make(at.range || at.el, PLACE),
          d: Math.round(at.y - P.barBottom()),
          r: +(r.height ? (at.y - r.top) / r.height : 0).toFixed(3),
        };
      }
      var REC = PC.record(cfg.key + '@' + page + '.place', {
        page: true,
        store: store,
        valid: (v) => typeof v === 'object' && !Array.isArray(v) && typeof v.section === 'string',
        value: () => place,
        merge: function () {}, // the page the reader moved in last says where they are
        clear: function () {
          place = null;
          moved = false;
        },
      });
      function keepPlace() {
        clearTimeout(placeT);
        placeT = 0;
        if (!moved || pin) return;
        place = here();
        if (place) REC.save();
        stamp(place);
        leaveAddress();
      }
      // Continuous Scroll: the address names a place the reader has scrolled away from: it goes, a copied or reopened address would lead back there
      function leaveAddress() {
        var el = !single() && location.hash && hashEl();
        var r = el && drawn(el) ? el.getBoundingClientRect() : null;
        if (!r || (r.bottom > 0 && r.top < innerHeight)) return;
        try {
          history.replaceState(history.state, '', location.pathname + location.search);
        } catch (e) {}
      }
      function soon() {
        clearTimeout(placeT);
        placeT = setTimeout(keepPlace, 400);
      }
      function stamp(p) {
        if (!cur) return;
        var st = Object.assign({}, history.state, { rv: p || here() });
        try {
          history.replaceState(st, '');
        } catch (e) {}
      }
      function entry(how, id) {
        try {
          history[how === 'push' ? 'pushState' : 'replaceState']({ rv: here() }, '', '#' + encodeURIComponent(id));
        } catch (e) {}
      }

      // pictures, drawings and fonts that come later change the heights above the place: it is put back until the reader does something
      var pin = null;
      function unpin() {
        if (!pin) return;
        pin.off();
        pin = null;
      }
      function hold(put) {
        put();
        var ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(put);
        var mine;
        var timer = setTimeout(done, 4000);
        // a font that is still on its way changes every line: the place is held until it is there
        function done() {
          var F = document.fonts;
          if (!F || F.status !== 'loading') return unpin();
          F.ready.then(function () {
            if (pin === mine) timer = setTimeout(done, 300);
          });
        }
        // the browser goes to the address's #… by itself, more than once while the page loads, and puts it under the bar
        function back() {
          if (Math.abs(scrollY - lastY) > 1) put();
        }
        addEventListener('scroll', back);
        pin = mine = {
          off: function () {
            clearTimeout(timer);
            removeEventListener('scroll', back);
            if (ro) ro.disconnect();
          },
        };
        if (!ro) return;
        if (scope) ro.observe(scope);
        if (bar) ro.observe(bar);
      }
      function restore(p) {
        var s = p && byId(p.section);
        var found, y;
        if (!s || away(s)) return false;
        unpin();
        setCur(s, 'back');
        if (p.top) {
          goTo(0);
          if (!single()) spy();
          return true;
        }
        found = p.place && P.find(p.place, Object.assign({ near: true }, PLACE));
        if (found && !s.el.contains(found.el)) found = null;
        if (found) reveal(found.el);
        function put() {
          var r;
          y = null;
          // a place of an older version says no distance: its line comes to the reading line
          if (found && p.d === undefined) p.d = Math.round(P.lineY() - P.barBottom());
          if (found) {
            y = P.topOf(found.range);
            r = found.el.getBoundingClientRect();
            if (y === null && r.height) y = r.top + (p.r || 0) * r.height;
          }
          if (y === null) y = s.el.getBoundingClientRect().top;
          holdBar();
          goTo(y + scrollY - (bar ? bar.offsetHeight : 0) - (p.d || 0));
        }
        hold(put);
        progress();
        return true;
      }
      ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(function (t) {
        addEventListener(
          t,
          function () {
            unpin();
            moved = true;
          },
          { passive: true, capture: true }
        );
      });

      // ================================================================ read marks
      var read = [];
      function without(a, b) {
        return a.filter((x) => b.indexOf(x) < 0);
      }
      PC.pageKeys.add(() => [].concat((cfg.former && cfg.former.view) || []));
      var MARKS = PC.kept(cfg.key + '@' + page + '.read', {
        page: true,
        store: store,
        what: () => mt('read marks'),
        valid: Array.isArray,
        mend: PC.mendList((x) => typeof x === 'string'),
        value: () => (read.length ? read : null),
        merge: function (theirs, was) {
          read = PC.laid.set(read, was, theirs);
        },
        clear: function (was) {
          read = PC.laid.set(read, was, []);
        },
        changed: drawMarks,
      });
      // the records of the tool before it used this module: each state taken over once (PageCore.former). They stay: a page of the former version in the same browser lives from them, and what its
      // reader marks there later comes over too. former: {read: [key or {key, when(ids)}], view: [key], toView(text), place: [key],
      // toPlace({key: text})}; a text is what the storage holds
      function former() {
        var L = cfg.former || {};
        var S = store || {
          get: (k) => localStorage.getItem(k),
          set: (k, v) => localStorage.setItem(k, v),
        };
        var by = cfg.key + '@' + page;
        function text(k) {
          try {
            return S.get(k);
          } catch (e) {
            return null;
          }
        }
        function ids(t) {
          var v = null;
          try {
            v = JSON.parse(t);
          } catch (e) {}
          return Array.isArray(v) ? v.filter((id) => typeof id === 'string') : null;
        }
        [].concat(L.read || []).forEach(function (x) {
          var k = x.key || x;
          var ours = function (t) {
            var v = ids(t);
            return !!v && (!x.when || !!x.when(v));
          };
          var f = PC.former(k, { by: by, whole: true, page: ours, store: store });
          if (!f || !ours(f.text)) return;
          // only what is new since the last time: a mark the reader took off here does not come back
          read = read.concat(without(without(ids(f.text), ids(f.was) || []), read));
          if (MARKS.save(true)) f.took();
        });
        // the view was kept for each page: the first page with a choice gives the one of the tool, and only once
        var once = cfg.key + '.viewTaken';
        var old = [].concat(L.view || []).filter((k) => text(k) !== null)[0];
        var v = SP && old && text(once) === null && L.toView(text(old));
        if (v) {
          SP.set('view', v);
          if (SP.get('view') === v)
            try {
              S.set(once, '1');
            } catch (e) {}
        }
        var fs = [].concat(L.place || []).map((k) => PC.former(k, { by: by, page: true, store: store }));
        if (fs.some(Boolean)) {
          var at = {};
          [].concat(L.place).forEach((k) => text(k) !== null && (at[k] = text(k)));
          try {
            if (!place && L.toPlace) place = L.toPlace(at) || null;
          } catch (e) {}
          if (!place || REC.save()) fs.forEach((f) => f && f.took());
        }
      }
      function isRead(id) {
        return read.indexOf(id) >= 0;
      }
      function markRead(id, on) {
        if (on === isRead(id)) return;
        read = on ? read.concat(id) : without(read, [id]);
        MARKS.save();
        drawMarks();
        fire('read', { id: id, on: on });
      }
      function drawMarks() {
        secs.forEach(function (s) {
          var row = s.row;
          var on = isRead(s.id);
          if (!row) return;
          row.classList.toggle('rv-on', on);
          row.firstChild.textContent = on ? mt('✓ Read') : '';
          row.lastChild.textContent = mt(on ? 'Mark as Unread' : 'Mark as Read');
          row.lastChild.title = mt(
            on ? 'Takes the mark off this section' : 'Marks this section as read: ✓ here and in the contents'
          );
        });
        progress();
        fire('marks', read.slice());
      }

      // ================================================================ what stands at a section's end: Mark as Read, the sections beside it
      function foot() {
        secs.forEach(function (s) {
          var before = cfg.footBefore ? cfg.footBefore(s.el) : null;
          if (cfg.marks !== false && !s.row) {
            s.row = make('div', 'rv-read pc-hits');
            s.row.setAttribute('data-rv', '');
            s.row.appendChild(make('span', 'rv-state')).setAttribute('role', 'status');
            s.row.appendChild(make('button', 'rv-mark pc-hit')).addEventListener('click', function () {
              markRead(s.id, !isRead(s.id));
            });
          }
          if (!s.nav) s.nav = pager();
          [s.row, s.nav].forEach(function (e) {
            if (e && e.parentNode !== s.el) s.el.insertBefore(e, before);
          });
        });
      }
      function pager() {
        var n = make('nav', 'rv-pager pc-hits');
        n.setAttribute('data-rv', '');
        [-1, 1].forEach(function (d) {
          var a = make('a', d < 0 ? 'rv-prev pc-hit' : 'rv-next pc-hit');
          a.setAttribute('data-no-back', '');
          a.addEventListener('click', function (e) {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !a.hasAttribute('href')) return;
            e.preventDefault();
            var s = byId(a.getAttribute('data-to'));
            if (s) show(s.el, { focus: e.detail === 0 });
          });
          n.appendChild(a);
        });
        return n;
      }
      var topNav = null;
      function fillPager(n, s) {
        n.setAttribute('aria-label', mt('Previous and next'));
        [-1, 1].forEach(function (d, i) {
          var to = near(d, s);
          var a = n.querySelector(i ? '.rv-next' : '.rv-prev');
          var t = to ? titleOf(to) : '';
          a.hidden = !to;
          if (!to) return a.removeAttribute('href');
          a.href = '#' + encodeURIComponent(to.id);
          a.setAttribute('data-to', to.id);
          a.textContent = d < 0 ? '← ' + t : t + ' →';
          a.setAttribute('aria-label', mt(d < 0 ? 'Previous: {t}' : 'Next: {t}', { t: t }));
        });
      }
      function pagers() {
        if (cur && cur.nav) fillPager(cur.nav, cur);
        if (topNav && cur) fillPager(topNav, cur);
      }

      // ================================================================ the view
      function setView(v, first) {
        var at;
        v = v === 'single' ? 'single' : 'scroll';
        if (v === view) return;
        if (first) {
          view = v;
          mark();
          return;
        }
        at = P.atLine();
        // at the top of the page Continuous Scroll opens at its top; a later section of Single Page stands there too, and that is where the reader is
        var there = scrollY > 1 || (single() && cur !== shown()[0]);
        P.keep(
          function () {
            var s = at && sectionOf(at.el);
            view = v;
            if (s && !away(s)) cur = s;
            mark();
            flowHeight(true);
            pagers(); // the links above the text have a height
            fire('view', v); // the tool lays out what is shown now, before the line is brought back
          },
          { at: there ? at || (cur && cur.el) : null }
        );
        holdBar();
        if (!single()) spy();
        progress();
        stepNow = -1;
        stepMark();
        fire('section', { section: cur, was: cur, by: 'view' });
        if (single() && bar && bar.offsetHeight !== flow) P.keep(() => flowHeight(true)); // the tool's row, as in setCur()
        moved = true;
        soon();
      }
      function chosenView() {
        if (shown().length < 2) return 'scroll';
        return SP ? SP.get('view') : cfg.view;
      }

      // ================================================================ keys, a swipe
      function sideways(e) {
        // something at this place scrolls sideways itself (a wide formula, a table), or has a use for ← →
        for (; e && e.nodeType === 1 && e !== document.body; e = e.parentElement)
          if (e.scrollWidth > e.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true;
        return root.scrollWidth > root.clientWidth + 2;
      }
      document.addEventListener('keydown', function (e) {
        var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        var a = e.target;
        if (
          !d ||
          !single() ||
          cfg.arrows === false ||
          e.defaultPrevented ||
          e.metaKey ||
          e.ctrlKey ||
          e.altKey ||
          e.shiftKey
        )
          return;
        if (PC.editable(a) || PC.modalOpen()) return;
        if (
          a.closest &&
          a.closest(
            '[role=radio],[role=tab],[role=slider],[role=menu],[role=listbox],[role=tree],[role=separator],[role=dialog],audio,video,input,select'
          )
        )
          return;
        if (a !== document.body && sideways(a)) return;
        if (a === document.body && root.scrollWidth > root.clientWidth + 2) return;
        if (getComputedStyle(cur.el).direction === 'rtl') d = -d;
        e.preventDefault();
        go(d > 0 ? 1 : -1);
      });
      if (cfg.swipe && scope) {
        var from = null;
        scope.addEventListener(
          'touchstart',
          function (e) {
            var t = e.touches[0];
            // from the edge the browser's own Back begins
            from =
              e.touches.length === 1 && t.clientX > 24 && t.clientX < innerWidth - 24 && !sideways(e.target)
                ? [t.clientX, t.clientY]
                : null;
          },
          { passive: true }
        );
        scope.addEventListener(
          'touchend',
          function (e) {
            var t = e.changedTouches[0];
            var dx, dy, s;
            if (!from || !single()) return;
            dx = t.clientX - from[0];
            dy = t.clientY - from[1];
            from = null;
            if (Math.abs(dx) < 60 || Math.abs(dy) > 30 || String(getSelection()).trim()) return;
            s = near((getComputedStyle(cur.el).direction === 'rtl' ? -1 : 1) * (dx < 0 ? 1 : -1));
            if (!s) return;
            show(s.el);
            say();
          },
          { passive: true }
        );
      }
      // a short notice where the reader is now, after a swipe; after N and P too when the tool gives its words (said)
      function say() {
        PC.notify(cfg.said ? cfg.said(cur, state) : titleOf(cur) + ' (' + state.index + ' / ' + state.count + ')');
      }
      function keyNames() {
        var K = Object.assign({}, KEYS, cfg.keys);
        var many = secs.length > 1;
        function add(name, fn, label, when) {
          if (when === false || !K[name]) return;
          var o = { id: name, label: label, owner: 'okuma-duzeni-modulu' };
          if (SP && SP.key) SP.key(K[name], fn, o);
          else PC.keys.add(K[name], fn, o);
        }
        function text(s) {
          return () => mt(s);
        }
        function goAndSay(d) {
          var was = cur;
          go(d);
          if (cfg.said && single() && cur !== was) say();
        }
        add('next', () => goAndSay(1), text('Next section'), many);
        add('previous', () => goAndSay(-1), text('Previous section'), many);
        add('nextStep', () => step(1), text('Next sub-section'), !!cfg.steps);
        add('previousStep', () => step(-1), text('Previous sub-section'), !!cfg.steps);
        add(
          'view',
          () => SP && SP.set('view', single() ? 'scroll' : 'single'),
          text('View: Single Page or Continuous Scroll'),
          many && !!SP
        );
        add(
          'toolbar',
          function () {
            SP.set('toolbar', !SP.get('toolbar'));
            PC.notify(mt(SP.get('toolbar') ? 'Always show toolbar: on' : 'Always show toolbar: off'));
          },
          text('Always show toolbar'),
          !!SP && !!bar
        );
        add('markRead', () => cur && markRead(cur.id, !isRead(cur.id)), text('Mark as Read'), cfg.marks !== false);
      }

      // ================================================================ the settings' rows
      function rows() {
        if (!SP) return;
        var place = { tab: cfg.settingsTab || 'appearance' };
        if (cfg.settingsGroup) place = { group: cfg.settingsGroup };
        SP.row(
          Object.assign({}, place, {
            key: 'view',
            type: 'segmented',
            default: cfg.view,
            wrap: true,
            options: [
              ['single', () => mt('Single Page')],
              ['scroll', () => mt('Continuous Scroll')],
            ],
            label: () => mt('View'),
            tip: () =>
              mt('Shows one section at a time or all of them one after the other{key}', { key: keyIn('view') }),
            showIf: () => secs.length > 1,
          })
        );
        if (bar)
          SP.row(
            Object.assign({}, place, {
              key: 'toolbar',
              type: 'switch',
              default: false,
              label: () => mt('Always show toolbar'),
              tip: () => mt('Stops the toolbar from hiding while you scroll down{key}', { key: keyIn('toolbar') }),
            })
          );
        SP.on('view', function (v, key, info) {
          if (!view) return; // taken over from an older record while the module is made
          if (cfg.former && cfg.former.view && info && info.source === 'user')
            try {
              (store || localStorage)[store ? 'set' : 'setItem'](cfg.key + '.viewTaken', '1');
            } catch (e) {}
          setView(chosenView());
        });
        SP.on('toolbar', function (v) {
          pinned = !!v;
          if (v) hideBar(false);
        });
        pinned = !!SP.get('toolbar');
        if (SP.pageData) {
          SP.pageData({
            keys: () => MARKS.keys(),
            label: () => mt(read.length === 1 ? '1 read mark' : '{n} read marks', { n: read.length }),
          });
          SP.pageData({ keys: () => REC.keys(), label: () => mt('the reading position') });
        }
      }
      function keyIn(name) {
        var k = PC.keys.shown(name);
        return k ? ' (' + k + ')' : '';
      }

      // ================================================================ Skip to Text, ↑ ↓, the progress line, the row above the text
      var skip = null;
      var jump = null;
      function furniture() {
        if (cfg.skip !== false) {
          skip = make('a', 'rv-skip');
          skip.href = '#';
          skip.setAttribute('data-no-back', '');
          skip.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            // at the beginning of a section its heading, else the paragraph being read; the page does not move
            var at = atStart() ? null : P.atLine();
            var h = cur && cur.el.querySelector('h1,h2,h3');
            focusOn(at ? at.el : h && drawn(h) ? h : cur ? cur.el : scope);
          });
          document.body.insertBefore(skip, document.body.firstChild);
        }
        if (cfg.progress !== false && bar) {
          line = make('div', 'rv-line');
          line.appendChild(make('span'));
          line.setAttribute('role', 'progressbar');
          line.setAttribute('aria-valuemin', '0');
          line.setAttribute('aria-valuemax', '100');
          bar.appendChild(line);
        }
        if (cfg.pagerTop && scope) {
          topNav = pager();
          topNav.classList.add('rv-topnav');
          topNav.insertBefore(make('span', 'rv-count'), topNav.lastChild);
          scope.insertBefore(topNav, scope.firstChild);
        }
        if (cfg.steps && cfg.stepButtons !== false) {
          jump = make('div', 'rv-jump pc-hits');
          [-1, 1].forEach(function (d) {
            var b = make('button', 'pc-hit');
            b.textContent = d < 0 ? '↑' : '↓';
            b.addEventListener('click', function () {
              step(d);
            });
            jump.appendChild(b);
          });
          jump.addEventListener('focusin', showNow); // in a narrow window the two go with the bar
          document.body.appendChild(jump);
          root.classList.add('rv-jumps');
        }
      }
      function label() {
        if (skip) skip.textContent = mt('Skip to Text');
        if (line) line.setAttribute('aria-label', mt('Reading progress'));
        if (jump)
          [].forEach.call(jump.children, function (b, i) {
            var t = mt(i ? 'Next sub-section' : 'Previous sub-section');
            b.setAttribute('aria-label', t);
            b.title = t + keyIn(i ? 'nextStep' : 'previousStep');
          });
        pagers();
        drawMarks();
      }

      // ================================================================ links inside the page, the browser's Back
      function hashEl() {
        var id = PC.safeDecode(location.hash.slice(1));
        return id ? document.getElementById(id) : null;
      }
      document.addEventListener(
        'click',
        function (e) {
          var a = e.target.closest && e.target.closest('a[href^="#"]');
          if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          keepPlaceNow(); // where the reader was, for Back
          // the address is this already: the browser moves but says nothing
          if (
            a.getAttribute('href').length > 1 &&
            PC.safeDecode(a.getAttribute('href')) === PC.safeDecode(location.hash)
          )
            setTimeout(function () {
              if (!e.defaultPrevented && hashEl()) show(hashEl(), { history: 'replace' });
            }, 0);
        },
        true
      );
      function keepPlaceNow() {
        moved = true;
        keepPlace();
      }
      addEventListener('hashchange', function () {
        if (history.state && history.state.rv) return; // an entry of this page's own: popstate has brought its place back
        var el = hashEl();
        if (el) show(el, { history: 'replace' });
      });
      addEventListener('popstate', function (e) {
        clearTimeout(placeT);
        if (!e.state || !e.state.rv) return;
        restore(e.state.rv);
        unpin();
        place = e.state.rv;
        REC.save();
      });

      // ================================================================ start
      var tick = false;
      function onScroll() {
        if (tick) return;
        tick = true;
        requestAnimationFrame(function () {
          tick = false;
          barScroll();
          if (!single()) spy();
          progress();
          stepMark();
          if (moved) soon();
        });
      }
      function refresh() {
        list();
        foot();
        if (!cur || secs.indexOf(byId(cur.id)) < 0 || away(byId(cur.id))) {
          cur = null;
          setCur(shown()[0]);
        } else cur = byId(cur.id);
        mark();
        label();
      }

      list();
      P.line({ bar: bar, scope: scope });
      rows();
      keyNames();
      furniture();
      foot();
      read = MARKS.load() || [];
      place = REC.load();
      former();
      setView(chosenView(), true);
      flowHeight(true);
      cur = null;
      setCur(shown()[0], 'start');
      label();
      try {
        history.scrollRestoration = 'manual';
      } catch (e) {}
      // start: false: the tool lays its text out first and calls RV.start(); until then nothing is scrolled or kept
      function start() {
        var own = history.state && history.state.rv;
        var el = hashEl();
        if (own && restore(own)) return;
        if (el && show(el, { history: 'replace', hold: true })) return;
        if (place && restore(place)) return;
        if (!single()) spy();
      }
      function begin() {
        if (begun) return;
        begun = true;
        flowHeight(true);
        start();
        moved = false;
        lastY = scrollY;
        progress();
        stepMark();
        addEventListener('scroll', onScroll, { passive: true });
      }
      var begun = false;
      addEventListener('resize', function () {
        flowHeight();
        onScroll();
      });
      // a tap on Home, another tab, the window closed: the 400 ms may not pass any more
      addEventListener('pagehide', keepPlace);
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') keepPlace();
      });
      // the keyboard's focus never lands under the bar (WCAG 2.4.11)
      if (scope)
        scope.addEventListener('focusin', function (e) {
          var t = e.target;
          try {
            if (!bar || !t.matches(':focus-visible')) return;
          } catch (er) {
            return;
          }
          // once the browser has brought it into the window; a whole paragraph (Skip to Text) is only asked for, not moved
          requestAnimationFrame(function () {
            var r = t.getBoundingClientRect();
            if (r.height > 80 || r.top >= P.barBottom() + 4 || r.bottom < 0 || scrollY < 1) return;
            P.ownScroll(200);
            scrollBy({ top: r.top - P.barBottom() - GAP, behavior: 'instant' });
          });
        });
      PC.onStored(function (e) {
        var L = cfg.former;
        if (!L || (e && e.key !== null && [].concat(L.read || []).every((x) => (x.key || x) !== e.key))) return;
        var was = JSON.stringify(read);
        former();
        if (JSON.stringify(read) !== was) drawMarks();
      });
      PC.onClear(function () {
        read = [];
        place = null;
        moved = false;
        clearTimeout(placeT);
        try {
          history.replaceState(Object.assign({}, history.state, { rv: undefined }), '');
        } catch (e) {}
        drawMarks();
      });
      PC.onLang(label);
      PC.keys.onChange(label);

      var RV = {
        start: begin,
        show: show,
        next: () => go(1),
        prev: () => go(-1),
        step: step,
        near: (d) => near(d),
        current: () => (cur ? cur.id : ''),
        section: () => cur,
        sections: shown,
        title: (id) => (byId(id) ? titleOf(byId(id)) : ''),
        view: () => view,
        setView: function (v) {
          if (SP) SP.set('view', v);
          else {
            cfg.view = v;
            setView(v);
          }
        },
        isRead: isRead,
        markRead: markRead,
        reveal: function (sel, open) {
          REV.push([sel, open]);
        },
        revealable: () => ['.rv-off'].concat(REV.map((r) => r[0])).join(', '),
        holdBar: function (ms) {
          unpin(); // the tool takes over the scrolling
          holdBar(ms);
        },
        bar: () => !hiddenBar(),
        progress: () => state,
        refresh: refresh,
        on: function (name, f) {
          (hooks[name] = hooks[name] || []).push(f);
          return function () {
            hooks[name] = hooks[name].filter((x) => x !== f);
          };
        },
      };
      if (cfg.start !== false) begin();
      return RV;
    }

    return { create: create, TEXT: TEXT, VERSION: VERSION, version: VERSION };
  })();
window.ReadingView = ReadingView;
