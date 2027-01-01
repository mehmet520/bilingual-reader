// read-aloud-frame.js - the sentence being read as one shape over its lines, with a frame (sesli-okuma-modulu, mark: 'frame'): the first line from the sentence's
// start, full lines between, the last line to its end, as a text selection. Two drawings (fill under the text, frame over it) stand in the paragraph while its
// sentence is read, hidden from a screen reader, and go with it; the text itself stays as it is. Its look: --ra-fill, --ra-frame, --ra-frame-width, --ra-frame-style
// (solid, dashed, dotted, none), --ra-pair, and how it appears: the class ra-an-fade, -pulse, -sweep, -wipe, -glow or -none on <body> (read-aloud.css).
var ReadAloudFrame = (function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  // the lines of a range: its boxes put together where they overlap by more than half (a formula's parts stand higher and lower than the line)
  function linesOf(range) {
    const L = [];
    for (const r of range.getClientRects()) {
      if (!r.width || !r.height) continue;
      const l = L.find(
        (x) => Math.min(x.bottom, r.bottom) - Math.max(x.top, r.top) > Math.min(x.bottom - x.top, r.height) / 2
      );
      if (!l) {
        L.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
        continue;
      }
      l.left = Math.min(l.left, r.left);
      l.right = Math.max(l.right, r.right);
      l.top = Math.min(l.top, r.top);
      l.bottom = Math.max(l.bottom, r.bottom);
    }
    return L.sort((a, b) => a.top - b.top);
  }
  // the range without the spaces at its ends: the space between two sentences belongs to neither
  function tight(range) {
    const top = range.commonAncestorContainer,
      N = [];
    if (top.nodeType === 3) N.push(top);
    else
      for (let w = document.createTreeWalker(top, NodeFilter.SHOW_TEXT), n; (n = w.nextNode());)
        if (range.intersectsNode(n)) N.push(n);
    const part = (n) => [
        n === range.startContainer ? range.startOffset : 0,
        n === range.endContainer ? range.endOffset : n.nodeValue.length,
      ],
      inked = N.filter((n) => /\S/.test(n.nodeValue.slice(...part(n))));
    if (!inked.length) return range;
    const r = range.cloneRange(),
      a = inked[0],
      z = inked[inked.length - 1],
      [a0, a1] = part(a),
      [z0, z1] = part(z);
    r.setStart(a, a0 + a.nodeValue.slice(a0, a1).search(/\S/));
    r.setEnd(z, z0 + z.nodeValue.slice(z0, z1).trimEnd().length);
    return r;
  }
  const level = (a, b) => !!a && !!b && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4;
  // the outline in the block's own coordinates. w: the frame's width (0: the fill). Its top and bottom lie inside the lines' own room, never on the lines above and
  // below; inside a line it begins and ends in the middle of the space between two sentences; at the column's edge just outside the column
  function shape(b, range, before, after, w) {
    const L = linesOf(tight(range)),
      n = L.length,
      P = b.getBoundingClientRect(),
      cs = getComputedStyle(b),
      m = cs.direction === 'rtl' ? -1 : 1,
      o = w / 2;
    if (!n) return null;
    const px = (k) => parseFloat(cs[k]) || 0,
      pl = P.left + b.clientLeft + px('paddingLeft'),
      pr = P.right - b.clientLeft - px('paddingRight');
    const room = Math.max(0, (px('lineHeight') - (L[0].bottom - L[0].top)) / 2); // the line spacing above and below the letters
    L.forEach((l) => {
      l.top -= Math.min(room, 8);
      l.bottom += Math.min(room, 8);
    });
    const A = before ? linesOf(tight(before)).pop() : null,
      Z = after ? linesOf(tight(after))[0] : null,
      s = (l) => (m > 0 ? l.left : -l.right),
      z = (l) => (m > 0 ? l.right : -l.left),
      edgeS = m > 0 ? pl : -pr,
      edgeZ = m > 0 ? pr : -pl;
    const start = level(A, L[0]) ? (z(A) + s(L[0])) / 2 : Math.min(s(L[0]), edgeS) - o,
      end = level(Z, L[n - 1]) ? (z(L[n - 1]) + s(Z)) / 2 : z(L[n - 1]) + o;
    const ox = P.left + b.clientLeft,
      oy = P.top + b.clientTop,
      R = L.map((l, i) => ({
        s: i ? edgeS - o : start,
        z: i === n - 1 ? end : edgeZ + o,
        t: l.top - oy,
        b: l.bottom - oy,
      })),
      G = [[R[0]]];
    for (let i = 1; i < n; i++) {
      // lines next to each other share the border in the middle of their gap; a larger gap starts a shape of its own
      const u = R[i - 1],
        v = R[i];
      if (Math.abs(u.b - v.t) < 10) {
        u.b = v.t = (u.b + v.t) / 2;
        G[G.length - 1].push(v);
      } else G.push([v]);
    }
    const at = (x, y) => (m * x - ox).toFixed(1) + ' ' + y.toFixed(1);
    const d = G.map((g) => {
      const k = g.length,
        Q = [
          [g[0].s, g[0].t + o],
          [g[0].z, g[0].t + o],
        ];
      for (let i = 0; i < k - 1; i++) {
        const y = g[i].b + (g[i + 1].z < g[i].z ? -o : g[i + 1].z > g[i].z ? o : 0);
        Q.push([g[i].z, y], [g[i + 1].z, y]);
      }
      Q.push([g[k - 1].z, g[k - 1].b - o], [g[k - 1].s, g[k - 1].b - o]);
      for (let i = k - 1; i > 0; i--) {
        const y = g[i].t + (g[i - 1].s > g[i].s ? o : g[i - 1].s < g[i].s ? -o : 0);
        Q.push([g[i].s, y], [g[i - 1].s, y]);
      }
      return 'M' + Q.map((q) => at(q[0], q[1])).join('L') + 'Z';
    }).join('');
    return { d, under: R.map((r) => 'M' + at(r.s, r.b - o) + 'L' + at(r.z, r.b - o)).join('') };
  }
  // o: {cls: a class of its own (another look beside the reading's), width: its frame's width, style, fill: false (a frame only)}
  function create(o) {
    o = o || {};
    let drawn = [],
      now = [];
    const clear = () => {
      drawn.forEach((e) => {
        const b = e.parentElement;
        e.remove();
        if (b && !b.querySelector(':scope > svg.ra-shape')) b.classList.remove('ra-host');
      });
      drawn = [];
    };
    function put(b, cls, inner) {
      const e = document.createElementNS(NS, 'svg');
      e.setAttribute('class', 'ra-shape ' + cls + (o.cls ? ' ' + o.cls : ''));
      e.setAttribute('aria-hidden', 'true');
      e.innerHTML = inner;
      b.classList.add('ra-host');
      b.appendChild(e);
      drawn.push(e);
    }
    function draw(list) {
      // [{b: the block, range, before, after: the sentences beside it, pair: the other language's}]
      if (list) now = list;
      clear();
      now.forEach((x) => {
        const f =
          x.b && x.b.isConnected && x.range.getClientRects().length ? shape(x.b, x.range, x.before, x.after, 0) : null;
        if (!f) return;
        const cs = getComputedStyle(x.b),
          w = o.width || parseFloat(cs.getPropertyValue('--ra-frame-width')) || 2,
          st = (o.style || cs.getPropertyValue('--ra-frame-style') || 'solid').trim(),
          two = x.pair ? ' ra-two' : '';
        if (o.fill !== false)
          put(
            x.b,
            'ra-under' + two,
            '<path class="ra-ground" d="' + f.d + '"/><path class="ra-fillshape" d="' + f.d + '"/>'
          );
        const g = shape(x.b, x.range, x.before, x.after, w),
          dash = st === 'dashed' ? 3 * w + ' ' + 2 * w : st === 'dotted' ? w + ' ' + w : '';
        put(
          x.b,
          'ra-over' + two,
          (st === 'none'
            ? ''
            : '<path class="ra-line1" d="' +
              g.d +
              '" stroke-width="' +
              w +
              '" shape-rendering="crispEdges"' +
              (dash ? ' stroke-dasharray="' + dash + '"' : '') +
              '/>') +
            (x.pair || o.fill === false ? '' : '<path class="ra-sweep" pathLength="100" d="' + g.under + '"/>')
        );
      });
    }
    let t = 0;
    const later = () => {
      cancelAnimationFrame(t);
      t = requestAnimationFrame(() => {
        if (now.length) draw();
      });
    };
    addEventListener('resize', later);
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', later);
    return {
      draw,
      clear: () => {
        now = [];
        clear();
      },
      again: later,
    };
  }
  return { create, shape };
})();
window.ReadAloudFrame = ReadAloudFrame;
