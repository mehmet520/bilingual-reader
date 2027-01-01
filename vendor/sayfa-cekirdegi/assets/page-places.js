// page-places.js - a place in the page's text that can be kept and found again (sayfa-cekirdegi skill): where a note stands, which sentence
// was corrected, where the reader stopped. The place is plain JSON: the host's key of the text, else the nearest id; how far into that text;
// the words themselves; and, when asked for, the text around them (the W3C Web Annotation selectors: quote = exact, before = prefix, after =
// suffix, offset = position). A page that was made again is a little different: the place is looked for by its key, then by its id, then by
// its words in the whole text, then by the text around it, and the answer says whether it is certain. Nothing here measures the layout, so
// a place in a hidden part is found too. Adds make, find, nameOf, index, span and rangeAt to PageCore.places (page-reading-line.js adds
// its own). API: the skill's README.md
(function () {
  'use strict';
  const PC = window.PageCore;
  const places = (PC.places = PC.places || {});
  if (places.make) return; // a second copy of the core on the page
  const BLOCK = 'p, li, h1, h2, h3, h4, h5, h6, dd, dt, td, th, blockquote, figcaption, pre';
  const AROUND = 60; // characters of text kept on each side
  const WS = /\s/;

  const clean = (s) => String(s).replace(/\s+/g, ' ').trim();
  const elementOf = (n) => (n && n.nodeType !== 1 ? n.parentElement : n);

  function scopeOf(o) {
    const s = typeof o.scope === 'string' ? document.querySelector(o.scope) : o.scope;
    return s || document.querySelector('main') || document.body;
  }

  // The text of a part of the page with the way back: {s: the text, white space as one space; map: [text node, offset] of each character}.
  // A formula stands in it once, by its drawn letters. x: an element, or a list of text nodes; o: skip, base (PageCore.textNodes)
  function index(x, o) {
    const nodes = Array.isArray(x) ? x : PC.textNodes(x, { skip: (o && o.skip) || '', base: o && o.base });
    const out = [];
    const map = [];
    let last = ' ';
    for (const t of nodes) {
      const v = t.nodeValue;
      for (let i = 0; i < v.length; i++) {
        let c = v[i];
        if (WS.test(c)) {
          if (last === ' ') continue;
          c = ' ';
        }
        out.push(c);
        map.push([t, i]);
        last = c;
      }
    }
    return { s: out.join(''), map: map };
  }

  function rangeAt(I, i, length) {
    const r = document.createRange();
    const a = I.map[i];
    const z = I.map[i + length - 1];
    r.setStart(a[0], a[1]);
    r.setEnd(z[0], z[1] + 1);
    return r;
  }

  // [first, end) of a Range in an index, without the white space at its ends; a collapsed Range: [i, i), i the next character.
  // The characters stand in document order: two binary searches
  function span(I, range) {
    const bound = (past) => {
      let a = 0;
      let z = I.map.length;
      while (a < z) {
        const m = (a + z) >> 1;
        const at = I.map[m];
        let side = 1;
        try {
          side = range.comparePoint(at[0], past ? at[1] + 1 : at[1]); // -1 before the range, 0 in it, 1 behind it
        } catch (e) {
          side = 1;
        }
        if (past ? side > 0 : side >= 0) z = m;
        else a = m + 1;
      }
      return a;
    };
    let i = bound(false);
    let j = range.collapsed ? i : Math.max(i, bound(true));
    while (i < j && I.s[i] === ' ') i++;
    while (j > i && I.s[j - 1] === ' ') j--;
    return [i, j];
  }

  function contentsOf(el) {
    const r = document.createRange();
    r.selectNodeContents(el);
    return r;
  }

  function all(s, q) {
    const out = [];
    for (let i = q ? s.indexOf(q) : -1; i >= 0; i = s.indexOf(q, i + 1)) out.push(i);
    return out;
  }

  // The nearest element at or above el, inside the scope, the host has a key for
  function keyed(el, root, o) {
    for (let e = o.keyOf ? el : null; e && root.contains(e); e = e.parentElement) {
      const key = o.keyOf(e);
      if (key != null && key !== '') return { el: e, key: String(key) };
    }
    return null;
  }

  function byKey(key, root, o) {
    if (o.byKey) {
      const el = o.byKey(key);
      return el && root.contains(el) ? el : null;
    }
    if (!o.keyOf) return null;
    for (const e of root.querySelectorAll('*')) {
      const k = o.keyOf(e);
      if (k != null && String(k) === key) return e;
    }
    return null;
  }

  function anchorOf(el, root) {
    const a = el && el.closest('[id]');
    return a && a !== root && root.contains(a) ? a : null;
  }

  function blockOf(el, root, o) {
    const b = el && el.closest(o.blocks || BLOCK);
    return b && root.contains(b) ? b : null;
  }

  // the first words of a text, at most max characters, cut at a word
  const head = (t, max) => (t.length > max ? t.slice(0, max).replace(/\s\S*$/, '') : t);

  // make(x, o) -> the place as JSON, or null without text. x: a Range (collapsed: the text from there on), or an element (its first words).
  // o: scope (default main), keyOf(el) -> the host's key of a text or null (asked from x upwards), skip and base (what is no text), blocks
  // (the paragraphs), around: true: with the text before and after it (reads the whole scope)
  function make(x, o) {
    o = o || {};
    const root = scopeOf(o);
    const given = typeof x.cloneRange === 'function' ? x : null;
    const range = given && !given.collapsed ? PC.wholeFormulas(given) : given;
    let el = x;
    if (range) {
      const c = range.startContainer;
      el = elementOf((c.nodeType === 1 && c.childNodes[range.startOffset]) || c);
    }
    if (!el || !root.contains(el)) return null;
    const key = keyed(el, root, o);
    const anchor = anchorOf(el, root);
    const block = blockOf(el, root, o);
    const home = (key && key.el) || anchor || block || el;
    const I = index(home, o);
    let whole = null; // the whole scope's index, read only when something needs it
    const scopeIndex = () => whole || (whole = index(root, o));
    let i;
    let words;
    if (range && !range.collapsed) {
      let j;
      [i, j] = span(I, range);
      if (home.contains(range.endContainer)) words = I.s.slice(i, j);
      else {
        const s = span(scopeIndex(), range); // it goes on behind its first text
        words = whole.s.slice(s[0], s[1]);
      }
      words = words.slice(0, 400).trim();
    } else {
      // from the caret, or from the element's beginning, to the end of its block
      i = range ? span(I, range)[0] : span(I, contentsOf(el))[0];
      const end = range ? block || home : el;
      const stop = end.contains(home) ? I.s.length : span(I, contentsOf(end))[1];
      if (I.s[i] === ' ') i++;
      words = head(I.s.slice(i, stop).trim(), 80);
    }
    if (!words) return null;
    const place = { quote: words, offset: i };
    if (key) place.key = key.key;
    if (anchor) place.anchor = anchor.id;
    if (range && !range.collapsed) {
      const shown = PC.readText(range, { flat: true, skip: o.skip || '' }).slice(0, 400);
      // beside a formula: the words as they read, and by the letters drawn on the page
      if (shown && shown !== words) Object.assign(place, { quote: shown, find: words });
    }
    if (o.around) {
      const W = scopeIndex();
      const at = positionOf(W, I.map[i]);
      place.before = W.s.slice(Math.max(0, at - AROUND), at);
      place.after = W.s.slice(at + words.length, at + words.length + AROUND);
    }
    return place;
  }

  // where a character of one index stands in another that holds it too
  function positionOf(I, at) {
    const r = document.createRange();
    r.setStart(at[0], at[1]);
    r.collapse(true);
    return span(I, r)[0];
  }

  function alikeEnd(a, b) {
    let n = 0;
    while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
    return n;
  }
  function alikeStart(a, b) {
    let n = 0;
    while (n < a.length && n < b.length && a[n] === b[n]) n++;
    return n;
  }

  // The occurrence of q in a text that is the place: {i, sure}, or null. Of several the one whose surroundings agree most, without surroundings
  // the one nearest the offset (null: unknown). Certain: the only one in the whole text, or in the text with the place's key; or the one
  // whose surroundings agree clearly better than every other one's; or, in the text with its key, the one exactly at the offset
  const CLEAR = 12; // characters
  function pick(I, q, place, offset, whole, how) {
    const at = all(I.s, q);
    if (!at.length) return null;
    const far = (i) => (offset == null ? 0 : Math.abs(i - offset));
    at.sort((x, y) => far(x) - far(y));
    if (at.length === 1 && how === 'key') return { i: at[0], sure: true };
    const W = whole();
    const everywhere = all(W.s, q);
    const sure = how === 'key' && far(at[0]) === 0;
    if (everywhere.length < 2) return { i: at[0], sure: true };
    if (!place.before && !place.after) return { i: at[0], sure: sure };
    const score = (w) =>
      alikeEnd(W.s.slice(Math.max(0, w - AROUND), w), place.before || '') +
      alikeStart(W.s.slice(w + q.length, w + q.length + AROUND), place.after || '');
    const scores = new Map(everywhere.map((w) => [w, score(w)]));
    const inWhole = (i) => (I === W ? i : positionOf(W, I.map[i]));
    const best = at.map((i) => [scores.get(inWhole(i)) || 0, i, inWhole(i)]).sort((x, y) => y[0] - x[0])[0];
    const next = Math.max(...everywhere.filter((w) => w !== best[2]).map((w) => scores.get(w)));
    return { i: best[1], sure: best[0] - next >= CLEAR || (sure && best[1] === at[0]) };
  }

  // The words are gone (the sentence was changed): what stands now between the text that was before and the text that was after them
  function between(I, place, q) {
    const before = (place.before || '').slice(-24);
    const after = (place.after || '').slice(0, 24);
    if (before.trim().length < 12 || after.trim().length < 12) return null;
    const found = [];
    for (const a of all(I.s, before)) {
      const i = a + before.length;
      const j = I.s.indexOf(after, i);
      if (j > i && j - i <= q.length * 2 + 80) found.push([i, j]);
    }
    if (found.length !== 1) return null;
    let [i, j] = found[0];
    while (i < j && I.s[i] === ' ') i++;
    while (j > i && I.s[j - 1] === ' ') j--;
    return i < j ? [i, j] : null;
  }

  // find(place, o) -> {el: the block, range, sure, how: 'key' | 'anchor' | 'text' | 'around' | 'near'} or null. o as in make, and byKey(key) ->
  // the element (default: the first one keyOf gives this key); near: true: when its words are gone, the text with its key or id is the
  // answer. sure: false: the words stand in several places, or are not there any more: good enough to scroll to, not to write into
  function find(place, o) {
    o = o || {};
    const q = clean((place && (place.find || place.quote)) || '');
    if (!q) return null;
    const root = scopeOf(o);
    const result = (I, i, length, sure, how) => {
      const range = rangeAt(I, i, length);
      const el = elementOf(range.startContainer);
      return { el: blockOf(el, root, o) || el, range: range, sure: sure, how: how };
    };
    const homes = [];
    const k = place.key == null ? null : byKey(String(place.key), root, o);
    if (k) homes.push([k, 'key']);
    const a = place.anchor ? document.getElementById(place.anchor) : null;
    if (a && a !== k && root.contains(a)) homes.push([a, 'anchor']);
    let W = null;
    const whole = () => W || (W = index(root, o));
    for (const [el, how] of homes) {
      const H = index(el, o);
      // the offset counts from the text with the key, when the place has one
      const offset = how === 'key' || place.key == null ? +place.offset || 0 : null;
      const hit = pick(H, q, place, offset, whole, how);
      if (hit) return result(H, hit.i, q.length, hit.sure, how);
    }
    const I = whole();
    const hit = pick(I, q, place, null, whole, 'text');
    if (hit) return result(I, hit.i, q.length, hit.sure, 'text');
    const gap = between(I, place, q);
    if (gap) return result(I, gap[0], gap[1] - gap[0], false, 'around');
    if (o.near && homes.length) {
      const H = index(homes[0][0], o);
      if (H.map.length) return result(H, Math.min(+place.offset || 0, H.map.length - 1), 1, false, 'near');
    }
    return null;
  }

  // The headings above a place, as its name: "2. Widerstand › Teil 2.1". o: scope, headings (default h2, h3, h4)
  function nameOf(x, o) {
    o = o || {};
    const node = typeof x.cloneRange === 'function' ? x.startContainer : x;
    const path = [];
    for (const h of scopeOf(o).querySelectorAll(o.headings || 'h2, h3, h4')) {
      if (!h.contains(node) && !(h.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      const level = +h.tagName[1];
      while (path.length && path[path.length - 1][0] >= level) path.pop();
      path.push([level, PC.readText(h, { flat: true }).slice(0, 60)]);
    }
    return path.map((p) => p[1]).join(' › ');
  }

  Object.assign(places, { make: make, find: find, nameOf: nameOf, index: index, span: span, rangeAt: rangeAt });
})();
