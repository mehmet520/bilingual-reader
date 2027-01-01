// corrections-text.js - a text of the page read and written word by word (metin-duzeltme-modulu): what the reader corrects is a line of text,
// what stands on the page is text with bold words, links and formulas. read(el) gives the line, a formula as $TeX$; write(el, line) changes only
// the words that differ, in the text nodes where they stand, so that everything else of the paragraph stays as it is. One global:
// CorrectionText. Needs PageCore (text_patch.py does the same in a Markdown source)
var CorrectionText =
  window.CorrectionText ||
  (function () {
    'use strict';
    const PC = window.PageCore;
    const OWN = '.tc-mark, .pnt-layer';
    const BASE = 'script, style, noscript, template, textarea, input, select, svg, nav, dialog, [role=dialog]';
    const INLINE =
      'a, abbr, b, bdi, cite, code, del, dfn, em, i, ins, mark, q, s, small, span, strong, sub, sup, u, var';
    const WORD = /\s|[\p{L}\p{N}\p{M}_]+|[^\s\p{L}\p{N}\p{M}_]/gu;
    const WORD_TEX = /\$[^$\n]+\$|\s|[\p{L}\p{N}\p{M}_]+|[^\s\p{L}\p{N}\p{M}_]/gu;
    const TEX = /(\$[^$\n]+\$)/;
    const hasTex = () => !!document.querySelector('.katex');

    function texOf(k) {
      const a = k.querySelector('annotation[encoding="application/x-tex"]');
      return a ? a.textContent.trim().replace(/\s+/g, ' ') : '';
    }

    // {s: the line, map: for each of its characters the places it stands for: [[text node, from, to], …], or a formula's element}
    function read(el) {
      const skip = [OWN, el.matches('button') ? '' : 'button', PC.textRules().skip].filter(Boolean).join(', ');
      const literal = el.matches('pre');
      const out = [];
      const map = [];
      const formulas = new Set();
      let last = ' ';
      for (const t of PC.textNodes(el, { base: BASE, skip: skip })) {
        const k = t.parentElement.closest('.katex');
        const tex = k ? texOf(k) : '';
        if (tex) {
          if (formulas.has(k)) continue;
          formulas.add(k);
          for (const c of '$' + tex + '$') {
            out.push(c);
            map.push(k);
          }
          last = '$';
          continue;
        }
        const v = t.nodeValue;
        for (let i = 0; i < v.length; i++) {
          let c = v[i];
          if (!literal && /\s/.test(c)) {
            if (last === ' ') {
              // white space that is drawn as the space before it
              if (map.length && Array.isArray(map[map.length - 1])) map[map.length - 1].push([t, i, i + 1]);
              continue;
            }
            c = ' ';
          }
          out.push(c);
          map.push([[t, i, i + 1]]);
          last = c;
        }
      }
      if (!literal && last === ' ' && out.length) {
        out.pop();
        map.pop();
      }
      return { s: out.join(''), map: map };
    }

    // words, single signs and spaces; on a page with formulas $…$ is one word
    const tokens = (s) => s.match(hasTex() ? WORD_TEX : WORD) || [];

    // [[from, to, text], …] in a: what has to stand in the place of a[from, to) to get b; the longest common part stays
    function diff(a, b) {
      const x = tokens(a);
      const y = tokens(b);
      let p = 0;
      while (p < x.length && p < y.length && x[p] === y[p]) p++;
      let q = 0;
      while (q < x.length - p && q < y.length - p && x[x.length - 1 - q] === y[y.length - 1 - q]) q++;
      const n = x.length - p - q;
      const m = y.length - p - q;
      const same = (i, j) => x[p + i] === y[p + j];
      const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1)); // the longest common part from here on
      for (let i = n - 1; i >= 0; i--)
        for (let j = m - 1; j >= 0; j--)
          L[i][j] = same(i, j) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
      const at = [0];
      for (const w of x) at.push(at[at.length - 1] + w.length);
      const out = [];
      let i = 0;
      let j = 0;
      while (i < n || j < m) {
        if (i < n && j < m && same(i, j)) {
          i++;
          j++;
          continue;
        }
        const from = i;
        let put = '';
        while ((i < n || j < m) && !(i < n && j < m && same(i, j))) {
          if (i < n && (j >= m || L[i + 1][j] >= L[i][j + 1])) i++;
          else put += y[p + j++];
        }
        out.push([at[p + from], at[p + i], put]);
      }
      return out;
    }

    // the changes as they are written down, with the text around them; two with only a space between them are one
    function changes(a, b) {
      const out = [];
      for (const [from, to, put] of diff(a, b)) {
        const l = out[out.length - 1];
        if (l && !a.slice(l.to, from).trim()) Object.assign(l, { put: l.put + a.slice(l.to, from) + put, to: to });
        else out.push({ from: from, to: to, put: put });
      }
      return out.map((c) => ({
        at: c.from,
        exact: a.slice(c.from, c.to),
        replace: c.put,
        prefix: a.slice(Math.max(0, c.from - 32), c.from),
        suffix: a.slice(c.to, c.to + 32),
      }));
    }

    // new words as nodes: a new formula shows its TeX until the page is made again
    function nodes(t) {
      const f = document.createDocumentFragment();
      for (const p of hasTex() ? t.split(TEX) : [t]) {
        if (!p) continue;
        if (!hasTex() || !/^\$[^$\n]+\$$/.test(p)) {
          f.append(p);
          continue;
        }
        const s = document.createElement('code');
        s.className = 'tc-tex';
        s.textContent = p;
        f.append(s);
      }
      return f;
    }

    function putAt(node, at, t) {
      if (!hasTex() || !TEX.test(t)) node.insertData(at, t);
      else node.splitText(at).before(nodes(t));
    }

    // Before character i of the line, where nothing was taken out: beside the neighbour that is less deep in the marks, so that a word behind
    // a bold one is not bold
    function putBetween(el, map, i, t) {
      const depth = (n) => {
        let d = 0;
        for (let e = n.parentElement; e && e !== el; e = e.parentElement) d++;
        return d;
      };
      const prev = i > 0 ? map[i - 1] : null;
      const next = i < map.length ? map[i] : null;
      const a = Array.isArray(prev) ? prev[prev.length - 1] : null;
      const b = Array.isArray(next) ? next[0] : null;
      if (a && (!b || a[0] === b[0] || depth(a[0]) <= depth(b[0]))) putAt(a[0], a[2], t);
      else if (b) putAt(b[0], b[1], t);
      else if (prev) prev.after(nodes(t));
      else if (next) next.before(nodes(t));
      else el.append(nodes(t));
    }

    // Only the words that differ are changed, from the last to the first, so that the places of the ones before stay right; a mark that is
    // left without text goes
    function write(el, line) {
      const R = read(el);
      const touched = new Set();
      for (const [from, to, put] of diff(R.s, line).reverse()) {
        const places = R.map.slice(from, to);
        for (const m of places.slice().reverse())
          if (Array.isArray(m))
            for (const [node, a, b] of m.slice().reverse()) {
              node.deleteData(a, b - a);
              touched.add(node.parentElement);
            }
        if (put) {
          if (!places.length) putBetween(el, R.map, from, put);
          else if (Array.isArray(places[0])) putAt(places[0][0][0], places[0][0][1], put);
          else places[0].before(nodes(put));
        }
        for (const k of new Set(places.filter((m) => !Array.isArray(m)))) {
          touched.add(k.parentElement);
          k.remove();
        }
      }
      for (let e of touched)
        while (
          e &&
          e !== el &&
          el.contains(e) &&
          e.matches(INLINE) &&
          !e.textContent &&
          !e.querySelector('img, svg, button')
        ) {
          const up = e.parentElement;
          e.remove();
          e = up;
        }
    }

    const clean = (s) => String(s).replace(/\s+/g, ' ').trim();
    // The line in el as the sentences of list, each in an element of its own (class cls, data-s = its number); a bold part that reaches over an end
    // is cut in two. Nothing is done when the line is not these sentences
    function cut(el, list, cls) {
      const R = read(el);
      const at = [];
      let from = 0;
      for (const t of list) {
        const s = clean(t);
        const i = s ? R.s.indexOf(s, from) : -1;
        if (i < 0 || R.s.slice(from, i).trim()) return false;
        at.push([i, (from = i + s.length)]);
      }
      if (R.s.slice(from).trim()) return false;
      const empty = new Set(Array.from(el.querySelectorAll(INLINE)).filter((e) => !e.firstChild));
      const to = (m) =>
        Array.isArray(m) ? [m[0][0], m[0][1]] : [m.parentNode, Array.from(m.parentNode.childNodes).indexOf(m)];
      for (let n = at.length - 1; n >= 0; n--) {
        // up to the next sentence: the space before it belongs to this one; what follows the last word belongs to the last
        const r = document.createRange();
        r.setStart(...to(R.map[at[n][0]]));
        const next = el.querySelector(`:scope > [data-s="${n + 1}"]`);
        if (next) r.setEndBefore(next);
        else r.setEndAfter(el.lastChild);
        const s = document.createElement('span');
        s.className = cls;
        s.dataset.s = n;
        s.append(r.extractContents());
        r.insertNode(s);
      }
      for (const e of el.querySelectorAll(INLINE))
        if (!e.firstChild && !empty.has(e) && e.className !== cls) e.remove();
      return true;
    }

    return { BASE: BASE, read: read, cut: cut, text: (el) => read(el).s, write: write, diff: diff, changes: changes };
  })();
