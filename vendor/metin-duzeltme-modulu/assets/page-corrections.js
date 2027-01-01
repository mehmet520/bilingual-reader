// page-corrections.js - the reader corrects a text of the page or flags it as wrong (metin-duzeltme-modulu skill). A correction and a flag are one
// kind of record: with a new text it is a correction, without one a flag; both may carry a reason and a note. A record belongs to a text the host
// has a key for, and carries the old text: it is shown only where that text still is, and who writes it into the source (text_patch.py) finds
// the same text or writes nothing. It waits until the page is made again with it, then it is done: hidden, not deleted, because an older
// copy of the page may still be open. Where the records go (an app, the chosen folder, the clipboard) the host decides. One global:
// PageCorrections. Needs PageCore (record, places, popover, dialogs) and corrections-text.js. API and decisions: the skill's README.md
var PageCorrections =
  window.PageCorrections ||
  (function () {
    'use strict';
    const VERSION = '1.1.0';
    const PC = window.PageCore;
    const CT = window.CorrectionText;
    const TEXT = []; // [[en, tr, de]], page-corrections-text.json, pushed by head()
    const KEEP_DONE = 180 * 86400000; // how long a correction that is in the page is kept (README.md, Decisions)
    const ICON = {
      edit: '<path d="M10.8 2.6l2.6 2.6L5.6 13l-3.2.6.6-3.2z"/><path d="M9.2 4.2l2.6 2.6"/>',
      flag: '<path d="M4 14V2.5"/><path d="M4 3h7.5l-1.8 2.8 1.8 2.7H4"/>',
      trash: '<path d="M2.5 4.5h11M6.3 4.5V2.8h3.4v1.7M4 4.5l.7 8.7h6.6l.7-8.7M6.7 6.8v4.4M9.3 6.8v4.4"/>',
      later: '<circle cx="8" cy="8" r="5.7"/><path d="M8 4.7V8l2.3 1.6"/>',
      check: '<path d="M3.2 8.6l3.1 3.1 6.5-7"/>',
      go: '<path d="M3 8h9.5M8.8 4.2L12.6 8l-3.8 3.8"/>',
    };
    const icon = (n) =>
      `<svg class="tc-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${ICON[n]}</svg>`;
    const esc = PC.esc;
    const clean = (s) => String(s).replace(/\s+/g, ' ').trim();
    const isText = (x) => typeof x === 'string';
    const REASONS = [
      { id: 'wrong', label: 'Wrong' },
      { id: 'typo', label: 'Typo' },
      { id: 'unclear', label: 'Hard to understand' },
      { id: 'display', label: 'Not shown correctly' },
      { id: 'other', label: 'Something else' },
    ];

    // A flag the reader set to come back to a place, not because it is wrong: it is never sent, and a page made again does not make it done
    const LATER = { id: 'later', label: 'Look at it later' };
    const isLater = (x) => x.kind === 'flag' && x.reason === LATER.id;

    // a record from the storage or a file: its fields in their kinds; undefined: it is none
    function sound(id, x) {
      if (!x || typeof x !== 'object' || Array.isArray(x) || !isText(x.key) || !isText(x.old) || !x.old.trim())
        return undefined;
      const out = {
        id: String(id),
        kind: x.kind === 'edit' && isText(x.new) ? 'edit' : 'flag',
        key: x.key,
        old: x.old,
      };
      for (const k of [
        'lang',
        'type',
        'place',
        'quote',
        'before',
        'after',
        'anchor',
        'stamp',
        'reason',
        'note',
        'updated',
      ])
        if (isText(x[k]) && x[k]) out[k] = x[k];
      if (out.kind === 'edit') out.new = x.new;
      if (Number.isInteger(x.sentence) && x.sentence >= 0) out.sentence = x.sentence;
      if (x.extra && typeof x.extra === 'object' && !Array.isArray(x.extra)) out.extra = x.extra;
      const p = x.parts;
      if (out.kind === 'edit' && p && Array.isArray(p.old) && p.old.every(isText) && Array.isArray(p.new)) {
        const fits = (n) =>
          n &&
          isText(n.t) &&
          Array.isArray(n.from) &&
          n.from.every((i) => Number.isInteger(i) && i >= 0 && i < p.old.length);
        if (p.new.every(fits))
          out.parts = { old: p.old, new: p.new.map((n) => ({ t: n.t, from: n.from, changed: !!n.changed })) };
      }
      if (x.done && typeof x.done === 'object' && isText(x.done.at))
        out.done = { at: x.done.at, built: isText(x.done.built) ? x.done.built : '' };
      return out;
    }

    function create(cfg) {
      const KEY = (cfg.key || 'page') + '@' + (cfg.page || PC.pagePath()) + '.corrections';
      const SP = cfg.settings;
      const CP = cfg.contents;
      const mt = PC.texts(TEXT, cfg);
      // a label of the host's ({en, tr, de}, a function, its own text), or one of this module's
      const word = (x) => (isText(x) && TEXT.some((row) => row[0] === x) ? mt(x) : mt.host(x));
      const say = (s, v, o) => PC.notify(mt(s, v), Object.assign({ lang: mt.lang() }, o));
      const canEdit = cfg.edit !== false;
      const canFlag = cfg.flag !== false;
      const reasons = () =>
        (cfg.reasons || REASONS).filter((r) => !r.when || r.when()).concat(cfg.later === false ? [] : LATER);
      const UNITS = cfg.units || '[data-wm-key]';
      const keyOf = cfg.keyOf || ((el) => el.dataset.wmKey);
      const scope = () =>
        (typeof cfg.scope === 'string' ? document.querySelector(cfg.scope) : cfg.scope) ||
        document.querySelector('main') ||
        document.body;
      const placeOpts = () => ({ scope: scope(), keyOf: (el) => (el.matches(UNITS) ? keyOf(el) : null) });
      const built = Date.parse(cfg.built || '') || 0;

      let items = {}; // id -> the record
      let state = {}; // id -> {el, state: 'waiting' | 'changed' | 'missing' | 'quiet'}; not kept
      const original = new Map(); // a text's element -> {nodes, text}: as the page was made
      let drawn = new Map(); // element -> what is drawn on it, as JSON
      let held = false; // another tab's change waits while the window is open
      let clash = null;

      // ================================================================ the texts
      function unitOf(node) {
        const e = node && node.nodeType !== 1 ? node.parentElement : node;
        if (!e || !e.closest) return null;
        if (cfg.unitAt) return cfg.unitAt(e);
        const u = e.closest(UNITS);
        return u && scope().contains(u) && keyOf(u) ? u : null;
      }
      const units = () => Array.from(scope().querySelectorAll(UNITS)).filter((u) => keyOf(u) && !u.closest('.tc-mark'));
      const langOf = (el) =>
        cfg.langOf ? cfg.langOf(el) : (el.closest('[lang]') || document.documentElement).lang || '';
      // the text as the page was made: the host's untouched copy of it (cfg.original), else what stands there before the first change
      function originalOf(el) {
        let o = original.get(el);
        if (!o) {
          const from = (cfg.original && cfg.original(el)) || el;
          o = { nodes: Array.from(from.childNodes, (n) => n.cloneNode(true)), text: CT.text(from) };
          original.set(el, o);
        }
        return o;
      }
      const textOf = (el) => (original.has(el) || cfg.original ? originalOf(el).text : CT.text(el));
      // the sentences on the page now, wherever they stand: [{text, range}]; make: the host cuts a paragraph that is not cut yet
      function sentencesOf(el, make) {
        if (!cfg.parts) return [];
        const list = cfg.sentences
          ? cfg.sentences(el, !!make)
          : PC.sentences
            ? PC.sentences.of(el, { lang: langOf(el), skip: '.tc-mark' })
            : [];
        // a host's element becomes a range only when one is asked for: thousands of living ranges slow every change of the page down
        return list
          .map((s) => ({
            text: clean(s.text),
            el: s.el,
            get range() {
              if (s.range) return s.range;
              const r = document.createRange();
              r.selectNodeContents(s.el);
              return r;
            },
          }))
          .filter((s) => s.text);
      }
      // the sentence of a flag: by its words, whatever number it has now (another rule may cut the text by now), else by its number
      function sentenceOfFlag(x, list) {
        const w = clean(x.quote || '').slice(0, 60);
        if (!w) return list[x.sentence] ? x.sentence : -1;
        const near = (ok) =>
          list
            .flatMap((s, i) => (ok(s.text) ? [i] : []))
            .sort((a, b) => Math.abs(a - x.sentence) - Math.abs(b - x.sentence))[0];
        for (const ok of [(s) => s.startsWith(w), (s) => s.length > 3 && w.startsWith(s), (s) => s.includes(w)]) {
          const i = near(ok);
          if (i != null) return i;
        }
        return -1;
      }

      // ================================================================ kept in the browser
      const rec = PC.kept(KEY, {
        page: true,
        store: cfg.store,
        what: () => mt('corrections'),
        copy: cfg.copy,
        valid: (v) =>
          !!v &&
          typeof v === 'object' &&
          !Array.isArray(v) &&
          !!v.items &&
          typeof v.items === 'object' &&
          !Array.isArray(v.items),
        mend: (v, lost) => {
          for (const k of Object.keys(v.items)) {
            const x = sound(k, v.items[k]);
            if (x) v.items[k] = x;
            else {
              delete v.items[k];
              lost();
            }
          }
          return v;
        },
        // with records that came with the page (cfg.came) an empty list is kept too: what the reader removed does not come back
        value: () => (Object.keys(items).length || cfg.came ? { v: 1, items: items } : null),
        merge: (theirs, was, live) => {
          if (live && open()) {
            held = true;
            return false;
          }
          held = false;
          const other = {};
          items = PC.laid(items, was ? was.items : {}, theirs.items, (id, m, w, t) => {
            if (m && t && m.done !== t.done && sameWish(m, t)) return m.done ? m : t;
            other[id] = t || null;
          });
          if (Object.keys(other).length) setTimeout(() => sayClash(other), 0);
        },
        clear: (was) => {
          held = false;
          items = PC.laid(items, was ? was.items : {}, {});
        },
        changed: () => refresh(),
      });
      const wish = (x) => [x.kind, x.new, x.reason, x.note, x.parts];
      const sameWish = (a, b) => PC.laid.alike(wish(a), wish(b));

      function save() {
        const ok = rec.save();
        if (cfg.doc) cfg.doc.changed();
        return ok;
      }
      // records taken out or put in at once; null: gone. Returns what was there, for Undo
      function put(changes) {
        const was = {};
        for (const id of Object.keys(changes)) {
          was[id] = items[id] || null;
          if (changes[id]) items[id] = changes[id];
          else delete items[id];
        }
        save();
        refresh();
        return was;
      }

      // The same text changed in another open copy too: the one saved last is shown, the other one is offered
      function sayClash(other) {
        if (clash && clash.n.el.isConnected) {
          other = Object.assign({}, clash.other, other);
          clash.n.close();
        }
        const ids = Object.keys(other);
        const t = other[ids[0]];
        const words = !t ? mt('(no correction)') : t.kind === 'flag' ? mt('flagged') : t.new || mt('(deleted)');
        const n = PC.notify(
          ids.length > 1
            ? mt('{n} texts were also changed in another tab. The versions saved last are shown.', { n: ids.length })
            : mt('This text was also changed in another tab: “{t}” The version saved last is shown.', {
                t: short(words, 90),
              }),
          {
            stay: true,
            lang: mt.lang(),
            action: {
              label: mt('Use the Other Version'),
              run: () => {
                const was = put(other);
                say('The other version is shown now.', null, { undo: () => put(was) });
              },
            },
          }
        );
        clash = { other: other, n: n };
      }
      const short = (t, n) => (t.length > n ? t.slice(0, n).replace(/\s\S*$/, '') + ' …' : t);

      // ================================================================ where each record stands now
      // waiting: its old text is there; quiet: it is in the page already (or this is an older copy of the page, which still has the old text
      // and goes on showing the correction); changed: another text stands there; missing: its text is not on the page
      function locate() {
        const same = (a, b) => clean(a) === clean(b);
        const all = units();
        const byKey = new Map();
        for (const u of all) {
          const k = String(keyOf(u));
          if (!byKey.has(k)) byKey.set(k, u);
          byKey.set(k + '@' + langOf(u), u); // the same key in several languages
        }
        const now = new Date().toISOString();
        let wrote = false;
        state = {};
        for (const x of Object.values(items)) {
          const home = (x.lang && byKey.get(x.key + '@' + x.lang)) || byKey.get(x.key) || null;
          let el = home;
          let how = '';
          // a flag may hang on more than its own text (cfg.stamp: the translations beside it)
          const later = isLater(x);
          const fits = (u) =>
            !later && x.kind === 'flag' && x.stamp && cfg.stamp && cfg.stamp(u) !== x.stamp
              ? ''
              : same(textOf(u), x.old)
                ? 'old'
                : x.kind === 'edit' && same(textOf(u), x.new)
                  ? 'new'
                  : '';
          if (el) how = fits(el);
          if (!how) {
            // the text moved: only to the one place that has exactly this text (in the same language)
            const there = all.filter((u) => u !== home && (!x.lang || langOf(u) === x.lang) && fits(u));
            if (there.length === 1) {
              el = there[0];
              how = fits(el);
            }
          }
          // a place to come back to: where its words stand now, the text around them may have changed; else its paragraph
          if (!how && later) {
            const words = clean(x.quote || x.old).slice(0, 60);
            const has = (u) => clean(textOf(u)).includes(words);
            const there = home && has(home) ? [home] : all.filter((u) => (!x.lang || langOf(u) === x.lang) && has(u));
            el = there.length === 1 ? there[0] : home;
            if (el) how = 'place';
          }
          if (how === 'old' && x.done && built > (Date.parse(x.done.built) || Infinity)) {
            delete x.done; // made again after it was in the page, and the old text is back: it waits again
            wrote = true;
          }
          // a text the reader deleted stands nowhere on a page made since then
          const gone = !how && x.kind === 'edit' && !x.new && built > (Date.parse(x.updated || '') || 0);
          if (how === 'new' || gone || (!how && home && x.kind === 'flag')) {
            if (!x.done) {
              x.done = { at: now, built: built ? new Date(built).toISOString() : '' };
              wrote = true;
              arrived.push(x);
            } else if (Date.now() - Date.parse(x.done.at) > KEEP_DONE) {
              delete items[x.id];
              wrote = true;
              continue;
            }
          }
          state[x.id] = {
            el: how ? el : home,
            state: x.done ? 'quiet' : how ? 'waiting' : home ? 'changed' : 'missing',
            old: how === 'old',
          };
        }
        return wrote;
      }
      let arrived = [];
      function sayArrived() {
        const e = arrived.filter((x) => x.kind === 'edit').length;
        const f = arrived.length - e;
        arrived = [];
        const lines = [];
        if (e)
          lines.push(
            mt(e === 1 ? '1 correction is in the page now.' : '{n} corrections are in the page now.', { n: e })
          );
        if (f)
          lines.push(
            mt(
              f === 1
                ? '1 flagged text was changed; its flag is gone.'
                : '{n} flagged texts were changed; their flags are gone.',
              { n: f }
            )
          );
        PC.notify(lines.join(' '), { lang: mt.lang() });
      }
      // what the maker of the page answered (cfg.result: {id: {state: 'declined', why, at}}): not newer than the reader's own change
      function declined(x) {
        const r = cfg.result && cfg.result[x.id];
        return r && r.state === 'declined' && !(Date.parse(x.updated) > Date.parse(r.at)) ? r : null;
      }
      const shownIn = (x) => state[x.id] && state[x.id].old && state[x.id].el;
      const listed = () => order(Object.values(items).filter((x) => state[x.id] && state[x.id].state !== 'quiet'));
      function order(list) {
        const at = (x) => state[x.id] && state[x.id].el;
        return list.sort((a, b) => {
          const p = at(a);
          const q = at(b);
          if (!p || !q) return p ? -1 : q ? 1 : 0;
          if (p === q) return (a.sentence || 0) - (b.sentence || 0);
          return p.compareDocumentPosition(q) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
        });
      }
      // the record of a text, or of one of its sentences
      // wrong: not one the reader only wants to come back to
      function find(el, sentence, wrong) {
        for (const x of Object.values(items)) {
          const s = state[x.id];
          if (
            s &&
            !(wrong && isLater(x)) &&
            s.el === el &&
            s.state !== 'quiet' &&
            (x.sentence === sentence || (sentence != null && x.kind === 'edit'))
          )
            return x;
        }
        return null;
      }
      function newId(el, sentence) {
        const base = keyOf(el) + '@' + langOf(el) + (sentence == null ? '' : '.' + sentence);
        let id = base;
        for (let n = 2; items[id] && !items[id].done; n++) id = base + '~' + n; // the key belongs to another text by now
        return id;
      }
      const wholeText = () => PC.places.index(scope(), { base: CT.BASE, skip: '.tc-mark, button:not(' + UNITS + ')' });
      // W: the text of the scope, when several records are made at once
      function fresh(el, sentence, W) {
        const x = {
          id: newId(el, sentence),
          kind: 'flag',
          key: String(keyOf(el)),
          lang: langOf(el),
          type: el.localName,
          old: textOf(el),
        };
        if (cfg.stamp) x.stamp = cfg.stamp(el);
        x.place = (cfg.nameOf && cfg.nameOf(el)) || PC.places.nameOf(el, { scope: scope() });
        const a = el.closest('[id]');
        if (a && scope().contains(a) && a !== scope()) x.anchor = a.id;
        // the text around the whole paragraph, for who looks for it in the source
        W = W || wholeText();
        const r = document.createRange();
        r.selectNodeContents(el);
        const [i, j] = PC.places.span(W, r);
        if (i < j)
          Object.assign(x, { before: W.s.slice(Math.max(0, i - 60), i).trim(), after: W.s.slice(j, j + 60).trim() });
        if (sentence != null) {
          x.sentence = sentence;
          x.quote = ((sentencesOf(el)[sentence] || {}).text || '').slice(0, 400);
        }
        const extra = cfg.extra && cfg.extra({ el: el, key: x.key, lang: x.lang });
        if (extra) x.extra = extra;
        return x;
      }
      const stamp = (x) => Object.assign(x, { updated: new Date().toISOString() });

      // ================================================================ on the page
      const HL = typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight !== 'undefined';
      function draw() {
        const want = new Map(); // element -> the records drawn on it
        for (const x of Object.values(items)) {
          const el = state[x.id] && state[x.id].el;
          if (!el) continue;
          const s = state[x.id];
          if (x.kind === 'edit' ? !s.old : s.state !== 'waiting') continue;
          want.set(el, (want.get(el) || []).concat([x]));
        }
        const look = (xs) =>
          JSON.stringify(
            (xs || []).map((x) => [x.id, x.kind, isLater(x), x.new, x.quote, state[x.id].state, mt.lang()])
          );
        const turn = new Set(
          [...drawn.keys(), ...want.keys()].filter(
            (el) => look(want.get(el)) !== drawn.get(el) && (drawn.has(el) || want.has(el))
          )
        );
        if (!turn.size) return;
        const edited = [];
        drawing = true;
        const run = () => {
          for (const el of turn) {
            const xs = want.get(el) || [];
            const e = xs.find((x) => x.kind === 'edit');
            unmark(el);
            if (el.classList.contains('tc-edited') || e) {
              const o = originalOf(el);
              edited.push(el);
              rewrite(el, () => {
                if (cfg.original || el.classList.contains('tc-edited'))
                  el.replaceChildren(...o.nodes.map((n) => n.cloneNode(true)));
                if (e && e.new) {
                  CT.write(el, e.new);
                  // the reader's sentences, not those a rule would cut: as elements the host knows
                  if (e.parts && cfg.sentenceClass)
                    CT.cut(
                      el,
                      e.parts.new.map((n) => n.t),
                      cfg.sentenceClass
                    );
                } else if (e)
                  el.replaceChildren(
                    Object.assign(document.createElement('span'), {
                      className: 'tc-none',
                      textContent: mt('(deleted)'),
                    })
                  );
                el.classList.toggle('tc-edited', !!e);
              });
              if (!e) original.delete(el);
            }
            if (xs.length) drawn.set(el, look(xs));
            else drawn.delete(el);
          }
        };
        const keep = PC.places.keep || ((f) => f());
        keep(() => {
          run();
          if (edited.length && cfg.onChange)
            cfg.onChange(
              edited.map((el) => String(keyOf(el))),
              edited
            );
          for (const el of turn) markAll(el, want.get(el));
        });
        drawing = false;
        highlight();
      }
      let drawing = false;
      const rewrite = (el, fn) => (cfg.rewrite ? cfg.rewrite(el, fn) : fn());
      // the marks again where the texts stand now: the host laid them out anew
      function redraw() {
        if (drawing) return;
        const on = new Map([...drawn.keys()].map((el) => [el, []]));
        for (const x of Object.values(items)) {
          const xs = state[x.id] && on.get(state[x.id].el);
          if (xs) xs.push(x);
        }
        for (const [el, xs] of on) {
          unmark(el);
          markAll(el, xs);
        }
        highlight();
      }
      const MARKS = new Map(); // element -> its marks, wherever they stand
      function unmark(el) {
        (MARKS.get(el) || []).forEach((m) => m.remove());
        MARKS.delete(el);
      }
      function markAll(el, xs) {
        for (const x of xs || [])
          if (state[x.id].state === 'waiting' && (x.kind === 'flag' || state[x.id].old)) mark(el, x);
      }
      const marks = (el) => MARKS.get(el) || [];
      function mark(el, x) {
        const b = document.createElement('button');
        b.type = 'button';
        const later = isLater(x);
        b.className = 'tc-mark pc-hit tc-' + (later ? 'later' : x.kind);
        b.dataset.id = x.id;
        b._el = el;
        b.lang = mt.lang();
        b.setAttribute(
          'aria-label',
          mt(later ? 'Look at it later' : x.kind === 'edit' ? 'Corrected text' : 'Flagged text')
        );
        b.title =
          x.kind === 'edit'
            ? mt('Shows the text before and after your correction')
            : mt('Shows what you said about this text');
        b.innerHTML = icon(later ? 'later' : x.kind);
        if (el.matches('button')) {
          b.classList.add('tc-beside'); // no button stands in a button
          el.before(b);
        } else {
          // before its sentence, else before the first one: inside that sentence's element, where the host makes some
          const list = sentencesOf(el, x.sentence != null);
          const s = list[x.sentence != null ? Math.max(0, sentenceOfFlag(x, list)) : 0];
          const r = s && !s.el && s.range.cloneRange();
          if (s && s.el) s.el.prepend(b);
          else if (r && r.startContainer.isConnected) {
            // not into a word or a bold part that begins there, only into the sentence's own element
            const own = (e) => e === el || (!!cfg.sentenceClass && e.classList.contains(cfg.sentenceClass));
            let n = r.startContainer;
            if (n.nodeType === 1 && !own(n)) n = r.startOffset ? null : n;
            else if (n.nodeType === 1) n = n.childNodes[r.startOffset] || null;
            else if (r.startOffset) n = null;
            while (n && !n.previousSibling && n.parentElement && !own(n.parentElement)) n = n.parentElement;
            if (n) n.parentNode.insertBefore(b, n);
            else {
              r.collapse(true);
              r.insertNode(b);
            }
          } else ((cfg.standsIn && cfg.standsIn(el)[0]) || el).prepend(b);
        }
        MARKS.set(el, marks(el).concat([b]));
      }
      // the flagged words: the sentence, or what was marked when it was flagged
      function highlight() {
        if (!HL) return;
        const h = new Highlight();
        const l = new Highlight();
        for (const x of Object.values(items)) {
          const s = state[x.id];
          if (x.kind !== 'flag' || !s || s.state !== 'waiting' || !s.el) continue;
          const r = x.quote ? rangeOf(x, true) : null; // a whole text has its mark only
          if (r) (isLater(x) ? l : h).add(r);
        }
        CSS.highlights.set('tc-flag', h);
        CSS.highlights.set('tc-later', l);
      }
      // the words in one element, also in one the other modules leave out (a translation under a sentence)
      function within(e, words) {
        let s = '';
        const at = [];
        for (const n of PC.textNodes(e, { base: CT.BASE, skip: '.tc-mark' }))
          for (let i = 0; i < n.length; i++) {
            const c = /\s/.test(n.data[i]) ? ' ' : n.data[i];
            if (c === ' ' && (!s || s.endsWith(' '))) continue;
            s += c;
            at.push([n, i]);
          }
        const i = s.indexOf(words);
        if (i < 0 || !words) return null;
        const r = document.createRange();
        r.setStart(...at[i]);
        r.setEnd(at[i + words.length - 1][0], at[i + words.length - 1][1] + 1);
        return r;
      }
      // part: only the words, null when they are not found
      function rangeOf(x, part) {
        const s = state[x.id];
        if (!s || !s.el) return null;
        if (x.sentence != null) {
          const list = sentencesOf(s.el, true);
          const t = list[sentenceOfFlag(x, list)];
          if (t) return t.range;
        } else if (x.quote) {
          for (const e of cfg.standsIn ? cfg.standsIn(s.el) : []) {
            const r = within(e, x.quote);
            if (r) return r;
          }
          const f = !cfg.standsIn && PC.places.find({ quote: x.quote, key: '0' }, { scope: s.el, byKey: () => s.el });
          if (f) return f.range;
        }
        if (part) return null;
        const r = document.createRange();
        r.selectNodeContents((cfg.standsIn && cfg.standsIn(s.el)[0]) || s.el);
        return r;
      }

      function refresh() {
        const wrote = locate();
        if (wrote) rec.save(true);
        draw();
        lists.forEach(render);
        if (CP && CP.refresh) CP.refresh();
        if (cfg.onUpdate) cfg.onUpdate(api);
        if (arrived.length) sayArrived();
      }

      // ================================================================ flagging
      // x: a Range, an element, or nothing: the marked text, else the text being read. Flagged again the flag goes
      function here() {
        const s = getSelection();
        if (s && s.rangeCount && !s.isCollapsed && unitOf(s.getRangeAt(0).startContainer))
          return s.getRangeAt(0).cloneRange();
        if (cfg.current) return cfg.current();
        const line = PC.places.atLine && PC.places.atLine();
        if (line && line.el) return line.range || line.el;
        const top = (document.querySelector(cfg.bar || 'header') || document.body).getBoundingClientRect();
        const y = top.bottom > 0 && top.bottom < innerHeight / 2 ? top.bottom : 0;
        return units().find((u) => u.getClientRects().length && u.getBoundingClientRect().bottom > y + 4) || null;
      }
      function target(x) {
        x = x || here();
        const range = x && typeof x.cloneRange === 'function' ? x : null;
        const el = x && unitOf(range ? range.startContainer : x);
        if (!el) return null;
        let sentence;
        if (cfg.parts) {
          const at = range || (x !== el ? x : null);
          const list = at ? sentencesOf(el, true) : [];
          const i = at
            ? list.findIndex((s) =>
                range ? s.range.comparePoint(range.startContainer, range.startOffset) <= 0 : s.range.intersectsNode(at)
              )
            : -1;
          if (i >= 0 && list.length > 1) sentence = i;
        }
        const quote =
          range && !range.collapsed ? clean(PC.readText(range, { flat: true, skip: '.tc-mark' })).slice(0, 400) : '';
        return { el: el, sentence: sentence, quote: quote };
      }
      function flag(x) {
        if (!canFlag) return null;
        const t = target(x);
        if (!t) {
          say('Mark the text first.');
          return null;
        }
        if (t.quote) {
          t.sentence = undefined; // the marked words say it better than their sentence
          if (t.quote === clean(textOf(t.el)).slice(0, 400)) t.quote = ''; // the whole text is marked
        }
        const was = find(t.el, t.sentence);
        if (was && was.kind === 'edit') {
          editWindow(was); // a corrected text: its reason and note stand with the correction
          return was.id;
        }
        if (was && (!t.quote || t.quote === was.quote)) {
          remove(was.id);
          return null;
        }
        const y = was ? Object.assign({}, was) : fresh(t.el, t.sentence);
        if (t.quote && t.quote !== y.old && t.sentence == null) y.quote = t.quote;
        put({ [y.id]: stamp(y) });
        say('Flagged', null, { action: { label: mt('Add Details…'), run: () => details(y.id) } });
        return y.id;
      }
      function flagAll(els) {
        const add = {};
        const W = wholeText();
        let n = 0;
        for (const el of els || units()) {
          if (find(el, undefined, true) || !textOf(el)) continue;
          const y = stamp(fresh(el, undefined, W));
          add[y.id] = y;
          n++;
        }
        if (!n) return 0;
        const was = put(add);
        say(n === 1 ? '1 text flagged' : '{n} texts flagged', { n: n }, { undo: () => put(was) });
        return n;
      }
      function remove(id) {
        const x = items[id];
        if (!x) return;
        const was = put({ [id]: null });
        say(isLater(x) ? 'Done' : x.kind === 'edit' ? 'The correction was taken back' : 'Flag removed', null, {
          undo: () => put(was),
        });
      }
      const details = (id) => items[id] && state[id] && editWindow(items[id], true);

      // ================================================================ the window: text, reason, note
      let dlg = null;
      let cur = null; // {id, el, x: the record as it was or a new one, parts, i, line}
      const open = () => !!(dlg && dlg.open);

      function build() {
        dlg = document.createElement('dialog');
        dlg.className = 'pc-dlg tc-dlg';
        dlg.innerHTML =
          '<h2 class="tc-h"></h2><p class="tc-before" hidden></p><label class="tc-l" for="tc-text"></label><textarea id="tc-text" rows="4"></textarea>' +
          '<p class="tc-hint" id="tc-hint"></p><div class="tc-row tc-sent pc-hits"><button type="button" class="pc-hit" data-do="split"></button><button type="button" class="pc-hit" data-do="merge"></button><button type="button" class="pc-hit" data-do="delete"></button></div>' +
          '<label class="tc-l" for="tc-reason"></label><select id="tc-reason"></select><label class="tc-l" for="tc-note"></label><textarea id="tc-note" rows="2"></textarea>' +
          '<div class="tc-row tc-end pc-hits"><button type="button" class="pc-hit" data-do="cancel"></button><button type="button" class="pc-hit tc-main" data-do="save"></button></div>';
        document.body.appendChild(dlg);
        PC.wireDialog(dlg, { kind: 'typed' });
        dlg.addEventListener('click', (e) => {
          const b = e.target.closest('button[data-do]');
          if (b) act(b.dataset.do);
        });
        dlg.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            act('save');
          }
        });
        dlg.addEventListener('close', () => {
          if (dlg.open) return; // the event comes later: the window may be open again, for another text
          cur = null;
          if (held) {
            save();
            refresh();
          }
        });
        return dlg;
      }
      const $ = (s) => dlg.querySelector(s);
      function label() {
        if (!dlg) return;
        dlg.lang = mt.lang();
        $('.tc-h').textContent = mt(cur && cur.onlyFlag ? 'Flagged text' : 'Correct the Text');
        $('[for="tc-text"]').textContent = mt(
          cur && cur.onlyFlag ? 'Correct text (optional)' : cur && cur.parts ? 'Sentence' : 'Text'
        );
        $('#tc-hint').textContent =
          cur && cur.parts
            ? mt('Split at Cursor makes two sentences where the cursor is.')
            : mt('A formula stands between $ signs. An empty field deletes the text.');
        $('[data-do="split"]').textContent = mt('Split at Cursor');
        $('[data-do="merge"]').textContent = mt('Merge with Next');
        $('[data-do="delete"]').textContent = mt('Delete Sentence');
        $('[data-do="cancel"]').textContent = mt('Cancel');
        $('[data-do="save"]').textContent = mt('Save');
        $('[for="tc-reason"]').textContent = mt(cur && cur.onlyFlag ? 'Why? (optional)' : 'What is wrong? (optional)');
        $('[for="tc-note"]').textContent = mt('Note (optional)');
        const sel = $('#tc-reason');
        const v = sel.value;
        sel.replaceChildren(
          new Option(mt('Choose…'), ''),
          ...reasons()
            .filter((r) => r !== LATER || !cur || cur.onlyFlag)
            .map((r) => new Option(word(r.label), r.id))
        );
        sel.value = v;
      }

      const unedited = (old) => old.map((t, i) => ({ t: t, from: [i], changed: false }));
      const copyOf = (v) => JSON.parse(JSON.stringify(v));
      // the window for a record (or a new one of el). onlyFlag: a flag's details, the text field holds the text as it is
      function editWindow(x, onlyFlag, el, at) {
        el = el || state[x.id].el;
        if (!el) return;
        if (!dlg) build();
        cur = { x: x, el: el, onlyFlag: !!onlyFlag || !canEdit, i: 0, parts: null };
        if (cfg.parts && !cur.onlyFlag) {
          const old = x.parts ? x.parts.old : sentencesOf(el).map((s) => s.text);
          if (old.length) {
            cur.parts = { old: old, new: x.parts ? copyOf(x.parts.new) : unedited(old) };
            if (x.kind === 'edit' && !x.parts) cur.parts = null;
            else if (at != null) cur.i = Math.min(at, Math.max(0, cur.parts.new.length - 1));
          }
        }
        const line = cur.parts
          ? cur.parts.new[cur.i]
            ? cur.parts.new[cur.i].t
            : ''
          : x.kind === 'edit'
            ? x.new
            : x.old;
        cur.line = clean(line);
        label();
        $('#tc-text').value = line;
        $('#tc-text').lang = x.lang || '';
        $('#tc-text').hidden = $('[for="tc-text"]').hidden = $('#tc-hint').hidden = !canEdit;
        $('#tc-reason').value = x.reason || '';
        $('#tc-note').value = x.note || '';
        $('.tc-sent').hidden = !cur.parts;
        $('.tc-before').hidden = canEdit;
        $('.tc-before').textContent = short(x.quote || x.old, 300);
        $('[data-do="merge"]').disabled = !cur.parts || cur.i >= cur.parts.new.length - 1;
        dlg.showModal();
        (cur.onlyFlag ? $('#tc-reason') : $('#tc-text')).focus();
      }

      // the whole text of a list of sentences: between two that followed each other what stood between them, else a space
      function joined(el, parts) {
        const whole = textOf(el);
        const ends = [];
        let at = 0;
        for (const t of parts.old) {
          const i = whole.indexOf(t, at);
          if (i < 0) return parts.new.map((n) => n.t).join(' ');
          ends.push([i, (at = i + t.length)]);
        }
        let out = '';
        parts.new.forEach((n, k) => {
          const p = parts.new[k - 1];
          const a = p && p.from[p.from.length - 1];
          if (k) out += p.from.length && n.from[0] === a + 1 ? whole.slice(ends[a][1], ends[a + 1][0]) : ' ';
          out += n.t;
        });
        return out;
      }

      function act(what) {
        if (!cur) return;
        if (what === 'cancel') return dlg.close();
        const p = cur.parts;
        const field = $('#tc-text');
        const value = cur.el.matches('pre') ? field.value.replace(/\s+$/, '') : clean(field.value);
        const c = p && p.new[cur.i];
        if (what === 'split') {
          const i = field.selectionStart;
          const a = clean(field.value.slice(0, i));
          const b = clean(field.value.slice(i));
          if (!c || !a || !b) {
            say('Put the cursor where the sentence should be split.');
            return field.focus();
          }
          // sentences end at their end marks: without one the split would not last
          const end = /[.!?…:;。？！؟]$/.test(a) ? a : a + '.';
          p.new.splice(cur.i, 1, { t: end, from: c.from, changed: true }, { t: b, from: c.from, changed: true });
        } else if (what === 'merge') {
          const d = p && p.new[cur.i + 1];
          if (!c || !d) return;
          const t = value || c.t;
          p.new.splice(cur.i, 2, {
            t: t + ' ' + d.t,
            from: c.from.concat(d.from),
            changed: c.changed || d.changed || t !== c.t,
          });
        } else if (what === 'delete') p.new.splice(cur.i, 1);
        else if (p) {
          if (!c) {
            if (value) p.new.push({ t: value, from: [], changed: true });
          } else if (!value) p.new.splice(cur.i, 1);
          else if (value !== clean(c.t))
            p.new[cur.i] = {
              t: value,
              from: c.from,
              changed: c.from.length !== 1 || value !== clean(p.old[c.from[0]]),
            }; // written back: as it was
        }
        const x = Object.assign({}, cur.x, { reason: $('#tc-reason').value, note: $('#tc-note').value.trim() });
        for (const k of ['reason', 'note']) if (!x[k]) delete x[k];
        const el = cur.el;
        take(el, x, p, !p && canEdit && (value !== cur.line || x.kind === 'edit') ? value : null);
        dlg.close();
      }
      // a record after the window: its new text, or the plain flag it is without one
      function take(el, x, parts, value) {
        delete x.parts;
        if (parts && !PC.laid.alike(parts.new, unedited(parts.old))) {
          x.kind = 'edit';
          x.new = joined(el, parts);
          x.parts = parts;
        } else if (value != null && value !== clean(x.old)) {
          x.kind = 'edit';
          x.new = value;
        } else {
          const was = x.kind === 'edit';
          x.kind = 'flag';
          delete x.new;
          if ((was || !items[x.id]) && !x.reason && !x.note) return items[x.id] ? put({ [x.id]: null }) : null; // as it was: nothing is left of it
        }
        if (x.kind === 'edit') {
          delete x.quote;
          if (x.reason === LATER.id) delete x.reason; // it has its right text: nothing is left for later
        }
        return put({ [x.id]: stamp(x) });
      }

      function edit(x) {
        if (!canEdit) return null;
        const t = target(x);
        if (!t) {
          say('Mark the text first.');
          return null;
        }
        const was = find(t.el, undefined, true) || null;
        let at = t.sentence;
        if (was && was.parts && at != null) at = sentenceOf(was, t.el, at);
        editWindow(was || fresh(t.el), false, t.el, at);
        return true;
      }
      // the sentence at a place of an edited text, in the list of its new sentences (the page may split them otherwise)
      function sentenceOf(x, el, i) {
        const upTo = sentencesOf(el)
          .slice(0, i)
          .reduce((n, s) => n + s.text.replace(/\s/g, '').length, 0);
        let n = 0;
        for (let k = 0; k < x.parts.new.length; k++) {
          n += x.parts.new[k].t.replace(/\s/g, '').length;
          if (n > upTo) return k;
        }
        return Math.max(0, x.parts.new.length - 1);
      }

      // ================================================================ before and after: the box of a mark
      const pop = PC.popover({
        className: 'tc-pop',
        role: 'dialog',
        label: mt('Correction'),
        place: () => 'below',
        clickTarget: (t) => (t && t.closest ? t.closest('.tc-mark') : null),
        open: (how, m, px, py) => {
          const x = items[m.dataset.id];
          if (!x) return false;
          const why = [reasonText(x), x.note].filter(Boolean);
          const later = isLater(x);
          pop.el.lang = mt.lang();
          pop.el.setAttribute('aria-label', x.kind === 'edit' ? mt('Corrected text') : mt('Flagged text'));
          pop.el.innerHTML =
            (x.kind === 'edit'
              ? beforeAfter(x)
              : `<p class="tc-q${later ? ' tc-ql' : ''}" lang="${esc(x.lang || '')}">${esc(short(quoteOf(x), 300))}</p>`) +
            why.map((w) => `<p class="tc-why">${esc(w)}</p>`).join('') +
            `<div class="tc-row pc-hits"><button type="button" class="pc-hit" data-a="edit">${esc(mt(x.kind === 'edit' ? 'Edit…' : x.reason || x.note ? 'Change Details…' : 'Add Details…'))}</button>` +
            `<button type="button" class="pc-hit" data-a="remove">${esc(mt(later ? 'Done' : x.kind === 'edit' ? 'Undo Change' : 'Remove Flag'))}</button></div>`;
          const r = m.getBoundingClientRect();
          pop.show(m, { x: px || r.left, line: r, block: r, right: r }, how);
          return true;
        },
      });
      pop.el.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-a]');
        const m = pop.trigger();
        if (!b || !m) return;
        const id = m.dataset.id;
        pop.close('act');
        if (b.dataset.a === 'remove') remove(id);
        else if (items[id]) editWindow(items[id], items[id].kind === 'flag');
      });
      const reasonText = (x) => {
        const r = (cfg.reasons || REASONS).concat(LATER).find((y) => y.id === x.reason);
        return r ? word(r.label) : x.reason || '';
      };
      function quoteOf(x) {
        if (x.quote) return x.quote;
        const s = state[x.id];
        const t = x.sentence != null && s && s.el ? sentencesOf(s.el)[x.sentence] : null;
        return t ? t.text : x.old;
      }
      function beforeAfter(x) {
        const l = esc(x.lang || '');
        // the changed words marked in both lines (a shape too, not only a colour)
        const a = [];
        const b = [];
        const D = CT.diff(x.old, x.new);
        // of a long text the words around the changes
        const cut = D.length && D[0][0] > 140 ? x.old.lastIndexOf(' ', D[0][0] - 80) + 1 : 0;
        let at = cut;
        for (const [from, to, put_] of D) {
          const same = (at === cut && cut ? '… ' : '') + esc(x.old.slice(at, from));
          a.push(same, to > from ? `<del>${esc(x.old.slice(from, to))}</del>` : '');
          b.push(same, put_ ? `<ins>${esc(put_)}</ins>` : '');
          at = to;
        }
        const end = x.old.length - at > 140 ? x.old.indexOf(' ', at + 80) : -1;
        const rest = esc(x.old.slice(at, end < 0 ? undefined : end)) + (end < 0 ? '' : ' …');
        return (
          `<p class="tc-ba"><b>${esc(mt('Before'))}</b> <span lang="${l}">${a.join('')}${rest}</span></p>` +
          `<p class="tc-ba"><b>${esc(mt('After'))}</b> ${x.new ? `<span lang="${l}">${b.join('')}${rest}</span>` : `<span class="tc-none">${esc(mt('(deleted)'))}</span>`}</p>`
        );
      }

      // ================================================================ modes: a click corrects or flags; several sentences at once
      let MODE = null;
      let bar = null;
      let picked = []; // [{el, i}]
      const SUP = HL;
      function mode(m) {
        m = m === 'edit' && canEdit ? 'edit' : m === 'flag' && canFlag ? 'flag' : null;
        if (m === MODE) return api;
        MODE = m;
        picked = [];
        document.documentElement.classList.toggle('tc-editing', m === 'edit');
        document.documentElement.classList.toggle('tc-flagging', m === 'flag');
        drawBar();
        lists.forEach(render);
        if (cfg.onMode) cfg.onMode(m);
        return api;
      }
      function drawBar() {
        if (!MODE && !bar) return;
        if (!bar) {
          bar = document.createElement('div');
          bar.className = 'tc-bar pc-hits';
          bar.setAttribute('role', 'region');
          bar.innerHTML =
            '<span class="tc-bt" role="status"></span><button type="button" class="pc-hit" data-b="go"></button><button type="button" class="pc-hit" data-b="clear"></button><button type="button" class="pc-hit" data-b="done"></button>';
          document.body.appendChild(bar);
          bar.addEventListener('click', (e) => {
            const b = e.target.closest('button');
            if (!b) return;
            if (b.dataset.b === 'done') mode(null);
            else if (b.dataset.b === 'clear') pick(null);
            else many();
          });
        }
        bar.hidden = !MODE;
        bar.lang = mt.lang();
        room();
        const n = picked.length;
        bar.setAttribute('aria-label', mt(MODE === 'flag' ? 'Flag Text' : 'Edit Text'));
        const t = n
          ? mt('Selected: {n}', { n: n })
          : mt(MODE === 'flag' ? 'A click on a text flags it.' : 'A click on a text opens it.');
        if (bar.querySelector('.tc-bt').textContent !== t) bar.querySelector('.tc-bt').textContent = t;
        bar.querySelector('[data-b="go"]').hidden = bar.querySelector('[data-b="clear"]').hidden = !n;
        bar.querySelector('[data-b="go"]').textContent = mt('Edit Selected…');
        bar.querySelector('[data-b="clear"]').textContent = mt('Clear Selection');
        bar.querySelector('[data-b="done"]').textContent = mt('Done');
        if (SUP) {
          const h = new Highlight();
          for (const p of picked) {
            const s = sentencesOf(p.el)[p.i];
            if (s) h.add(s.range);
          }
          CSS.highlights.set('tc-picked', h);
        }
      }
      // the bar stands above the page's own bar at the bottom, and the notices above both (the core's --bar-bottom)
      let inline = null; // what the page had written there itself
      function room() {
        const s = document.body.style;
        if (inline != null) s.setProperty('--bar-bottom', inline);
        inline = null;
        if (bar.hidden) return;
        inline = s.getPropertyValue('--bar-bottom');
        const base = getComputedStyle(document.body).getPropertyValue('--bar-bottom').trim() || '0px';
        bar.style.setProperty('--tc-base', base);
        s.setProperty('--bar-bottom', `calc(${base} + ${bar.offsetHeight + 16}px)`);
      }
      // ⌘ or ⇧ click: one sentence more, or all up to it
      function pick(t, range) {
        if (!t) picked = [];
        else {
          const all = units().flatMap((el) => sentencesOf(el).map((s, i) => ({ el: el, i: i })));
          const at = (p) => all.findIndex((q) => q.el === p.el && q.i === p.i);
          const p = { el: t.el, i: t.sentence || 0 };
          const last = picked[picked.length - 1];
          const has = picked.findIndex((q) => q.el === p.el && q.i === p.i);
          if (range && last) {
            const [a, b] = [at(last), at(p)].sort((x, y) => x - y);
            for (const q of all.slice(a, b + 1)) if (!picked.some((r) => r.el === q.el && r.i === q.i)) picked.push(q);
          } else if (has >= 0) picked.splice(has, 1);
          else picked.push(p);
        }
        drawBar();
      }
      function many() {
        const list = picked.map((p) => {
          const x = find(p.el, undefined, true) || fresh(p.el);
          const old = x.parts ? x.parts.old : sentencesOf(p.el).map((s) => s.text);
          return {
            el: p.el,
            x: x,
            i: x.parts ? sentenceOf(x, p.el, p.i) : p.i,
            parts: { old: old, new: x.parts ? copyOf(x.parts.new) : unedited(old) },
          };
        });
        const ix = list.map((p) => p.i).sort((a, b) => a - b);
        const one =
          new Set(list.map((p) => p.el)).size === 1 && ix.length > 1 && ix.every((v, k) => !k || v === ix[k - 1] + 1);
        const done = (changes) => {
          const was = put(changes);
          pick(null);
          say(
            list.length === 1 ? '1 sentence changed' : '{n} sentences changed',
            { n: list.length },
            { undo: () => put(was) }
          );
        };
        const record = (el, x, parts) => {
          const y = Object.assign({}, x, { kind: 'edit', parts: parts, new: joined(el, parts) });
          delete y.quote;
          return PC.laid.alike(parts.new, unedited(parts.old)) ? null : stamp(y);
        };
        PC.dialog({
          title: list.length === 1 ? mt('1 Sentence') : mt('{n} Sentences', { n: list.length }),
          html:
            '<ol class="tc-many">' +
            list
              .map((p) => `<li lang="${esc(p.x.lang || '')}">${esc(p.parts.new[p.i] ? p.parts.new[p.i].t : '')}</li>`)
              .join('') +
            '</ol>',
          className: 'tc-dlg',
          lang: mt.lang(),
          buttons: [['cancel', mt('Cancel')]].concat(one ? [['merge', mt('Merge Selected')]] : [], [
            ['delete', mt('Delete Selected')],
          ]),
          onClose: (v) => {
            if (v === 'merge') {
              const p = list[0];
              const a = ix[0];
              const some = p.parts.new.slice(a, ix[ix.length - 1] + 1);
              p.parts.new.splice(a, some.length, {
                t: some.map((n) => n.t).join(' '),
                from: some.flatMap((n) => n.from),
                changed: some.some((n) => n.changed),
              });
              done({ [p.x.id]: record(p.el, p.x, p.parts) });
            } else if (v === 'delete') {
              const by = new Map();
              for (const p of list) {
                if (!by.has(p.el)) by.set(p.el, { x: p.x, parts: p.parts, out: [] });
                by.get(p.el).out.push(p.i);
              }
              const changes = {};
              for (const [el, p] of by) {
                p.parts.new = p.parts.new.filter((n, i) => !p.out.includes(i));
                changes[p.x.id] = record(el, p.x, p.parts);
              }
              done(changes);
            }
          },
        });
      }
      document.addEventListener(
        'click',
        (e) => {
          if (!MODE || e.button || !e.target.closest) return;
          if (e.target.closest('.tc-mark, .tc-bar, .pc-pop, .pc-ns, dialog, header, nav')) return;
          const u = unitOf(e.target);
          const control = e.target.closest('a, button, input, textarea, select, summary, label');
          if (!u || (control && !control.contains(u))) return; // a text that is a button itself (an answer option) is a text here
          if (!getSelection().isCollapsed) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          let x = e.target;
          const c = document.caretPositionFromPoint ? document.caretPositionFromPoint(e.clientX, e.clientY) : null;
          const old = !c && document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
          if (c && unitOf(c.offsetNode) === u) {
            x = document.createRange();
            x.setStart(c.offsetNode, c.offset);
          } else if (old && unitOf(old.startContainer) === u) x = old;
          if (MODE === 'flag') flag(x);
          else if (cfg.parts && (e.metaKey || e.ctrlKey || e.shiftKey || matchMedia('(pointer: coarse)').matches))
            pick(target(x), e.shiftKey);
          else edit(x);
        },
        true
      );

      // ================================================================ the list
      const lists = new Set();
      const SENDS = {
        copy: {
          id: 'copy',
          label: 'Copy for the AI',
          title: 'Copies the corrections and flags as text, for an AI that fixes the page',
          run: () =>
            PC.copy(cfg.text ? cfg.text(api) : api.markdown()).then((ok) =>
              say(
                ok ? 'Copied' : 'Not copied: the browser did not allow the clipboard.',
                null,
                ok ? {} : { stay: true }
              )
            ),
        },
      };
      const sends = () => (cfg.send || ['copy']).map((s) => (isText(s) ? SENDS[s] : s)).filter(Boolean);
      function stateLine(x) {
        const d = declined(x);
        if (d) return mt('Not applied: {why}', { why: d.why || mt('no reason was given') });
        const s = state[x.id].state;
        if (s === 'changed')
          return mt('The text has changed since. It stands there now: “{t}”', {
            t: short(textOf(state[x.id].el), 200),
          });
        if (s === 'missing') return mt('The text is not on this page any more.');
        return '';
      }
      // the name of its place in the display language of the moment; the one it was made with, where its text is gone
      const placeNow = (x) => {
        const el = state[x.id] && state[x.id].el;
        return (el && cfg.nameOf && cfg.nameOf(el)) || x.place || '';
      };
      function card(x) {
        const s = state[x.id];
        const later = isLater(x);
        const why = [later ? '' : reasonText(x), x.note].filter(Boolean);
        const line = stateLine(x);
        const B = (a, ic, name) =>
          `<button type="button" class="pc-hit" data-a="${a}" title="${esc(name)}" aria-label="${esc(name)}">${icon(ic)}</button>`;
        return (
          `<li class="tc-card" data-id="${esc(x.id)}"><div class="tc-top"><span class="tc-k">${icon(later ? 'later' : x.kind)}<span>${esc(mt(later ? 'Look at it later' : x.kind === 'edit' ? 'Correction' : 'Flagged text'))}</span></span><span class="tc-pl">${esc(placeNow(x))}</span>` +
          `<span class="tc-acts pc-hits">${s.el ? B('go', 'go', mt('Go to Place')) : ''}${s.el && s.state === 'waiting' ? B('edit', 'edit', mt(x.kind === 'edit' ? 'Edit…' : 'Change Details…')) : ''}${later ? B('remove', 'check', mt('Done')) : B('remove', 'trash', mt('Delete'))}</span></div>` +
          (x.kind === 'edit'
            ? beforeAfter(x)
            : `<p class="tc-q${later ? ' tc-ql' : ''}" lang="${esc(x.lang || '')}">${esc(short(quoteOf(x), 200))}</p>`) +
          why.map((w) => `<p class="tc-why">${esc(w)}</p>`).join('') +
          (line ? `<p class="tc-state">${esc(line)}</p>` : '') +
          (s.state === 'changed' && x.kind === 'edit'
            ? `<button type="button" class="pc-hit tc-mine" data-a="mine">${esc(mt('Use My Version'))}</button>`
            : '') +
          '</li>'
        );
      }
      // the corrections and flags, then what the reader only wants to come back to
      function cards(all) {
        const ol = (xs) => (xs.length ? `<ol class="tc-cards">${xs.map(card).join('')}</ol>` : '');
        const later = all.filter(isLater);
        return (
          ol(all.filter((x) => !isLater(x))) +
          (later.length
            ? `<h3 class="tc-gh">${esc(mt('Look at it later'))} (${later.length})</h3><p class="tc-hint">${esc(mt('Places you want to come back to. They are not sent.'))}</p>${ol(later)}`
            : '')
        );
      }
      function render(el) {
        if (!el.isConnected && !el._tcNew) {
          lists.delete(el);
          return;
        }
        el._tcNew = false;
        el.classList.add('tc-list');
        el.lang = mt.lang();
        const all = listed();
        const f = document.activeElement && el.contains(document.activeElement) ? document.activeElement : null;
        const back = f && { id: (f.closest('.tc-card') || {}).dataset, a: f.dataset.a, s: f.dataset.s, m: f.dataset.m };
        const sw = (m, name, tip) =>
          `<button type="button" role="switch" class="tc-sw pc-hit" data-m="${m}" aria-checked="${MODE === m}" title="${esc(mt(tip))}"><span>${esc(mt(name))}</span><i aria-hidden="true"></i></button>`;
        const modes =
          cfg.modes === false
            ? ''
            : (canEdit ? sw('edit', 'Edit Text', 'Opens a clicked text for correcting') : '') +
              (canFlag ? sw('flag', 'Flag Text', 'Flags a clicked text') : '');
        el.innerHTML =
          `<p class="tc-hint">${esc(cfg.hint ? word(cfg.hint) : mt('What you correct or flag here waits until the page is made again.'))}</p>` +
          (modes ? `<div class="tc-modes pc-hits">${modes}</div>` : '') +
          `<div class="tc-send pc-hits">${sends()
            .map(
              (s) =>
                `<button type="button" class="pc-hit" data-s="${esc(s.id)}" title="${esc(word(s.title || s.label))}"${(s.when ? s.when(api) : api.count()) ? '' : ' disabled'}>${esc(word(s.label))}</button>`
            )
            .join(
              ''
            )}${all.some((x) => !isLater(x)) ? `<button type="button" class="pc-hit" data-s="*all">${esc(mt('Delete All…'))}</button>` : ''}</div>` +
          (all.length
            ? cards(all)
            : `<p class="tc-hint">${esc(mt(canFlag ? 'Nothing is corrected or flagged. {key:corrections.flag} flags the text being read.' : 'Nothing is corrected.'))}</p>`);
        if (cfg.listExtra) cfg.listExtra(el, api); // what the host has to say beside the list
        if (back) {
          const card_ =
            back.id && back.id.id
              ? Array.from(el.querySelectorAll('.tc-card')).find((c) => c.dataset.id === back.id.id)
              : null;
          const to = back.m
            ? el.querySelector(`[data-m="${back.m}"]`)
            : back.s
              ? Array.from(el.querySelectorAll('[data-s]')).find((b) => b.dataset.s === back.s)
              : card_ && card_.querySelector(`[data-a="${back.a}"]`);
          const first = el.querySelector('.tc-card button, button:not(:disabled)');
          (to && !to.disabled ? to : first || el).focus({ preventScroll: true });
        }
      }
      function list(el) {
        if (!lists.has(el)) {
          el._tcNew = true;
          lists.add(el);
          if (!el._tc) el.addEventListener('click', onList);
          el._tc = true;
        }
        render(el);
        return api;
      }
      function onList(e) {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.m) return mode(MODE === b.dataset.m ? null : b.dataset.m);
        if (b.dataset.s === '*all') return removeAll();
        if (b.dataset.s) {
          const s = sends().find((y) => y.id === b.dataset.s);
          return s && s.run(api.payload(), api);
        }
        const c = b.closest('.tc-card');
        const x = c && items[c.dataset.id];
        if (!x) return;
        const a = b.dataset.a;
        if (a === 'go') go(x.id);
        else if (a === 'remove') remove(x.id);
        else if (a === 'edit') editWindow(x, x.kind === 'flag');
        else if (a === 'mine') {
          const el = state[x.id].el;
          const y = Object.assign({}, x, { old: textOf(el) });
          delete y.parts;
          const was = put({ [x.id]: stamp(y) });
          say('Your version is shown now.', null, { undo: () => put(was) });
        }
      }
      function removeAll() {
        const all = listed().filter((x) => !isLater(x));
        PC.dialog({
          title:
            all.length === 1
              ? mt('Delete the correction or flag?')
              : mt('Delete all {n} corrections and flags?', { n: all.length }),
          html: '',
          lang: mt.lang(),
          buttons: [
            ['cancel', mt('Cancel')],
            ['ok', mt('Delete All'), 'pc-danger'],
          ],
          onClose: (v) => {
            if (v !== 'ok') return;
            const was = put(Object.fromEntries(all.map((x) => [x.id, null])));
            say('Deleted', null, { undo: () => put(was) });
          },
        });
      }
      function go(id) {
        const r = items[id] && rangeOf(items[id]);
        if (!r) return;
        const el = state[id].el;
        if (cfg.reveal) cfg.reveal(el);
        if (CP && CP.isPeek && CP.isPeek() && CP.close) CP.close();
        PC.places.ownScroll(900);
        el.scrollIntoView({
          block: 'center',
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        });
        const m = marks(el).find((y) => y.dataset.id === id);
        if (m) m.focus({ preventScroll: true });
        el.classList.add('tc-glow');
        setTimeout(() => el.classList.remove('tc-glow'), 1600);
      }

      // ================================================================ what is sent
      function payload() {
        const page = cfg.pageInfo ? cfg.pageInfo() : {};
        const out = {
          v: 1,
          page_id: cfg.id || (document.querySelector('meta[name="page-id"]') || {}).content || '',
          page: page.title || cfg.title || document.title,
          page_file: page.file || PC.pagePath().split('/').pop(),
          tool: cfg.tool || '',
          lang: document.documentElement.lang || '',
          written: new Date().toISOString(),
          items: [],
        };
        for (const x of listed()) {
          if (declined(x) || isLater(x)) continue;
          const s = state[x.id];
          const y = Object.assign({}, x, { state: s.state });
          if (s.el && s.state === 'waiting') y.key = String(keyOf(s.el)); // where its text stands now
          if (x.kind === 'edit') y.changes = CT.changes(x.old, x.new);
          else if (x.sentence != null || x.quote) y.quote = quoteOf(x);
          out.items.push(y);
        }
        return out;
      }
      function markdown() {
        const p = payload();
        const L = [`# Corrections: ${p.page}`, '', `File: ${p.page_file}${p.page_id ? ` (${p.page_id})` : ''}`, ''];
        L.push(
          'Check each one before you apply it: the reader may be wrong. Change only the words named, in the source the page is made from.',
          ''
        );
        p.items.forEach((x, i) => {
          L.push(
            `## ${i + 1}. ${x.kind === 'edit' ? 'Correction' : 'Flag'}${x.place ? ' · ' + x.place : ''}`,
            '',
            `- id: ${x.id} · text: ${x.key}${x.lang ? ` · language: ${x.lang}` : ''}`
          );
          if (x.state !== 'waiting') L.push('- the text has changed since');
          L.push(`- now: ${x.old}`);
          if (x.kind === 'edit') L.push(`- should be: ${x.new || '(deleted)'}`);
          else if (x.quote && x.quote !== x.old) L.push(`- flagged words: ${x.quote}`);
          if (x.reason) L.push(`- reason: ${x.reason}`);
          if (x.note) L.push(`- note: ${x.note.replace(/\s*\n\s*/g, ' ')}`);
          for (const [k, v] of Object.entries(x.extra || {})) L.push(`- ${k}: ${isText(v) ? v : JSON.stringify(v)}`);
          L.push('');
        });
        return L.join('\n');
      }

      // the records as a part of the page's document in the chosen folder (klasordeki-belge-modulu: doc.part, doc.output)
      function part() {
        return {
          id: 'corrections',
          order: 3,
          title: (l) => PC.T(TEXT, 'Corrections', null, l),
          md: () =>
            listed()
              .map(
                (x) =>
                  `- ${placeNow(x) ? placeNow(x) + ': ' : ''}${x.kind === 'edit' ? `“${x.old}” → “${x.new}”` : `⚑ “${quoteOf(x)}”`}${[
                    reasonText(x),
                    x.note,
                  ]
                    .filter(Boolean)
                    .map((t) => ' · ' + t)
                    .join('')}`
              )
              .join('\n'),
          units: () => items,
          apply: (changes) => {
            for (const id of Object.keys(changes)) {
              const x = changes[id] && sound(id, changes[id]);
              if (x) items[id] = x;
              else if (!changes[id]) delete items[id];
            }
            rec.save();
            refresh();
          },
          has: () => true,
          sound: (id, v) => {
            const x = sound(id, v);
            return x && x.done && Date.now() - Date.parse(x.done.at) > KEEP_DONE ? undefined : x;
          },
          busy: (id) => open() && !!cur && cur.x.id === id,
          label: (id) => (items[id] && items[id].place) || id,
          newer: (mine, theirs) =>
            mine.updated > theirs.updated ? 'mine' : mine.updated < theirs.updated ? 'theirs' : 'both',
        };
      }
      const output = () => ({
        sub: 'ai',
        suffix: '_corrections.json',
        text: () => JSON.stringify(payload(), null, 1) + '\n',
      });

      // ================================================================ the other modules
      function barExtra() {
        return {
          label: '⚑\uFE0E',
          title: mt('Flags the marked text ({key:corrections.flag})'),
          show: (x) =>
            canFlag &&
            !(SP && SP.get && SP.get('flagButton') === false) &&
            !!(x && x.range ? unitOf(x.range.startContainer) : true),
          run: (x) => flag(x && x.range),
        };
      }
      if (SP && SP.row && canFlag && cfg.settingsRow !== false) {
        if (SP.group)
          SP.group({
            id: 'general:selbuttons',
            tab: 'general',
            title: () => mt('Buttons shown at selected text'),
            note: false,
          });
        SP.row({
          key: 'flagButton',
          type: 'switch',
          group: SP.group ? 'general:selbuttons' : undefined,
          tab: 'general',
          default: true,
          label: () => '⚑\uFE0E ' + mt('Flag'),
          tip: () => mt('Shows a button that flags the marked text'),
        });
      }
      if (SP && SP.pageData)
        SP.pageData({
          keys: () => (listed().length ? rec.keys() : []),
          label: () =>
            listed().length === 1
              ? mt('1 correction or flag')
              : mt('{n} corrections and flags', { n: listed().length }),
        });
      if (canFlag && cfg.keyboard !== false)
        PC.keys.add('f', () => flag(), {
          id: 'corrections.flag',
          label: () => mt('Flag'), // what for, the tool says in its own list of keys
          owner: 'metin-duzeltme-modulu',
        });
      if (CP && CP.addView)
        CP.addView({
          id: 'corrections',
          title: () => mt('Corrections'),
          render: (el) => list(el.appendChild(document.createElement('div'))),
        });
      if (CP && CP.add && cfg.contentsRow !== false)
        CP.add({
          id: 'corrections',
          title: () => mt('Corrections'),
          count: () => api.count(),
          order: 60,
          onSelect: () => CP.show('corrections'),
        });
      let paper = null;
      if (cfg.print && cfg.print.part)
        cfg.print.part({
          id: 'corrections',
          label: () => mt('Corrections'),
          tip: () => mt('Prints what you corrected and flagged'),
          default: false,
          order: 60,
          when: () => listed().length > 0,
          elements: () => {
            if (!paper) {
              paper = document.createElement('section');
              paper.className = 'tc-paper tc-list';
              scope().after(paper);
            }
            paper.lang = mt.lang();
            paper.innerHTML = `<h2>${esc(mt('Corrections'))}</h2>${cards(listed())}`;
            return [paper];
          },
        });
      if (cfg.doc) {
        cfg.doc.part(part());
        if (cfg.doc.output) cfg.doc.output(output());
      }
      PC.onLang(() => {
        label();
        drawBar();
        if (pop.isOpen()) pop.close('lang');
        draw();
        lists.forEach(render);
      });
      PC.onClear(() => {
        items = {};
        if (open()) dlg.close();
        refresh();
      });

      const api = {
        flag: flag,
        flagAll: flagAll,
        edit: edit,
        details: details,
        remove: remove,
        go: go,
        mode: mode,
        modeNow: () => MODE,
        list: list,
        refresh: refresh,
        redraw: redraw,
        draw: () => lists.forEach(render),
        find: find,
        placeOf: (id) => (state[id] && state[id].el) || null,
        records: () => JSON.parse(JSON.stringify(Object.fromEntries(listed().map((x) => [x.id, x])))),
        stored: () => hadOne,
        items: () => listed().map((x) => Object.assign({}, x, { state: state[x.id].state })),
        count: () => listed().filter((x) => !declined(x) && !isLater(x)).length,
        later: () => listed().filter(isLater).length,
        payload: payload,
        markdown: markdown,
        part: part,
        output: output,
        barExtra: barExtra,
        // older records of a host, taken in once: {id: record without id}; those with a record here already are left out. True when they are kept
        take: (old) => {
          const all = units();
          for (const id of Object.keys(old)) {
            const y = Object.assign({}, old[id]);
            // only the sentences were kept: the text they stand in is the page's, where it is still the same
            if (y.parts && !isText(y.old)) {
              const bare = (s) => s.replace(/\s+/g, '');
              const el = all.find((u) => String(keyOf(u)) === y.key && (!y.lang || langOf(u) === y.lang));
              const here_ = !!el && bare(textOf(el)) === bare(y.parts.old.join(''));
              y.old = here_ ? textOf(el) : y.parts.old.join(' ');
              y.new = here_ ? joined(el, y.parts) : y.parts.new.map((n) => n.t).join(' ');
              if (here_) y.type = el.localName;
            }
            const x = sound(id, y);
            if (x && !(items[id] && items[id].updated)) items[id] = x; // what the reader did here stays
          }
          const ok = rec.save(true);
          refresh();
          return ok;
        },
        storageKey: KEY,
      };
      const kept = rec.load();
      const hadOne = !!kept;
      if (kept) items = kept.items;
      refresh();
      return api;
    }

    return { create: create, sound: sound, isLater: isLater, REASONS: REASONS, TEXT: TEXT, version: VERSION };
  })();
