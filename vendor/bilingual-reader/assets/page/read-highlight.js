// Read aloud, what shows the sentence being read: the highlight as one shape over its lines (hlDraw, polyOf), its counterpart in the other language (mates,
// matchDraw) and the page that follows it until the reader scrolls (ttsFollow, userScrolled, refocus). Uses: read-aloud.js (TS), reading-place.js, colors.js's --sp… values.

// Highlight: the sentence being read; with two languages visible its counterpart (same paragraph, same sentence group data-g; the paragraph if the sentences did not match)
function mates(el) {
  const a = el.closest('article');
  if (!a) return [];
  const vis = (e) => e !== el && !e.closest('.v:not(.on):not(.side)');
  if (el.classList.contains('s')) {
    const b = el.parentElement,
      P = b.dataset.p,
      G = el.dataset.g;
    if (P == null || G == null || !b.classList.contains('sm')) return [];
    const q = '[data-p="' + P + '"]>.s[data-g="' + G + '"]',
      v = el.closest('.v');
    return [
      ...a.querySelectorAll(
        '.v.on ' + q + ',.v.side ' + q + ',.v.on .ilc[data-ilp="' + P + '"]>.s[data-g="' + G + '"]'
      ),
    ].filter((e) => vis(e) && (e.closest('.v') !== v || e.closest('.ilc')));
  }
  const P = el.dataset.p;
  if (P == null) return [];
  return [
    ...a.querySelectorAll('.v.on [data-p="' + P + '"],.v.side [data-p="' + P + '"],.v.on .ilc[data-ilp="' + P + '"]'),
  ].filter(vis);
}
// With Follow off it is stored whether the new sentence is on screen: when the user brings it onto the screen Follow turns on; when this was
// measured only at the moment of scrolling, bringing the sentence back with the scroll bar after it left the screen did not turn Follow on
// Sentence highlight as boxes: an inline highlight in a multi-sentence paragraph was indented and left gaps between lines.
// Drawn like a text selection: the first line from the sentence start to the line end, middle lines full width, the last line from the line start
// to the sentence end; the height is the line height (padding: span.speaking). The boxes go into the paragraph (.hlhost: its own stacking context) under the text and over the paragraph's colour: opaque, the same on every
// sentence colour (a semi-transparent box over the text mixed with the colour: yellow on pink turned brown).
let hlBox = [],
  hlN = 0;
// One outline for a sentence over several lines (11.12.2026: the frame was drawn line by line in one column and as one shape
// under the paragraph). The line boxes of the sentence (first line from the sentence start, middle lines across the column, last
// line to the sentence end) are joined into one polygon, as a text selection; lines that touch share their border.
// Where the frame goes (measured: a frame drawn outside the line boxes lay on the first letters of every line and on the last
// letter of the sentence before): its top and bottom edges lie inside the sentence's own line boxes (the line spacing above and
// below its letters), never on the lines above or below; at the sentence start and end inside a line it stands in the middle of
// the space between the two sentences; at the column edge it lies just outside the column. The fill is the same shape without
// the frame width. w: frame width (0 = the fill).
function inkOf(x) {
  const t0 = document.createTreeWalker(x, NodeFilter.SHOW_TEXT);
  let f = null,
    l = null,
    t;
  const rg = document.createRange();
  while ((t = t0.nextNode())) {
    if (t.parentElement.closest('.ilc') !== x.closest('.ilc')) continue;
    const v = t.nodeValue,
      a = v.search(/\S/);
    if (a < 0) continue;
    const b = v.length - v.match(/\s*$/)[0].length;
    if (!f) {
      rg.setStart(t, a);
      rg.setEnd(t, a + 1);
      f = rg.getClientRects()[0] || null;
    }
    rg.setStart(t, b - 1);
    rg.setEnd(t, b);
    l = rg.getClientRects()[0] || l;
  }
  return f && l ? { f, l } : null;
}
function polyOf(e, w) {
  const p = e.closest('.ilc:not(.s),[data-p]');
  if (!p) return null;
  w = w || 0;
  const o = w / 2;
  const P = p.getBoundingClientRect(),
    cs = getComputedStyle(p),
    rtl = cs.direction === 'rtl',
    m = rtl ? -1 : 1,
    L = [];
  const pl = P.left + p.clientLeft + parseFloat(cs.paddingLeft),
    pr = P.right - p.clientLeft - parseFloat(cs.paddingRight);
  for (const r of e.getClientRects()) {
    if (!r.width) continue;
    const l = L.find((x) => Math.abs(x.top - r.top) < 4);
    if (l) {
      l.left = Math.min(l.left, r.left);
      l.right = Math.max(l.right, r.right);
      l.bottom = Math.max(l.bottom, r.bottom);
    } else L.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
  }
  if (!L.length) return null;
  L.sort((a, b) => a.top - b.top);
  const n = L.length,
    ink = inkOf(e);
  // in the reading direction: s = start side, z = end side (x mirrored for right-to-left text)
  const cS = m > 0 ? pl : -pr,
    cZ = m > 0 ? pr : -pl,
    X = (v) => m * v,
    sameLine = (a, b) => a && b && Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) < 4;
  const sib = (d) => {
    let x = e;
    while ((x = d < 0 ? x.previousElementSibling : x.nextElementSibling)) if (x.matches('span.s:not(.ilc)')) return x;
    return null;
  };
  const pv = sib(-1),
    nx = sib(1),
    pi = pv && inkOf(pv),
    ni = nx && inkOf(nx);
  const own0 = ink ? X(m > 0 ? ink.f.left : ink.f.right) : X(m > 0 ? L[0].left : L[0].right),
    own1 = ink ? X(m > 0 ? ink.l.right : ink.l.left) : X(m > 0 ? L[n - 1].right : L[n - 1].left);
  const start =
    pi && ink && sameLine(pi.l, ink.f) ? (X(m > 0 ? pi.l.right : pi.l.left) + own0) / 2 : Math.min(own0, cS) - o;
  const end = ni && ink && sameLine(ni.f, ink.l) ? (own1 + X(m > 0 ? ni.f.left : ni.f.right)) / 2 : own1 + o;
  const ox = P.left + p.clientLeft,
    oy = P.top + p.clientTop;
  const R = L.map((r, i) => ({
    s: i === 0 ? start : cS - o,
    z: i === n - 1 ? end : cZ + o,
    t: r.top - oy,
    b: r.bottom - oy,
  }));
  // lines next to each other share the border in the middle of their gap; a larger gap starts a separate shape
  const G = [[R[0]]];
  for (let i = 1; i < n; i++) {
    const u = R[i - 1],
      v = R[i];
    if (Math.abs(u.b - v.t) < 8) {
      const y = (u.b + v.t) / 2;
      u.b = y;
      v.t = y;
      G[G.length - 1].push(v);
    } else G.push([v]);
  }
  const f = (x, y) => (m * x - ox + (m > 0 ? 0 : 0)).toFixed(1) + ' ' + y.toFixed(1);
  let d = '';
  for (const g of G) {
    const k = g.length,
      pts = [
        [g[0].s, g[0].t + o],
        [g[0].z, g[0].t + o],
      ];
    for (let i = 0; i < k; i++) {
      if (i < k - 1) {
        const y = g[i].b,
          yy = g[i + 1].z < g[i].z ? y - o : g[i + 1].z > g[i].z ? y + o : y;
        pts.push([g[i].z, yy], [g[i + 1].z, yy]);
      } else pts.push([g[i].z, g[i].b - o]);
    }
    pts.push([g[k - 1].s, g[k - 1].b - o]);
    for (let i = k - 1; i > 0; i--) {
      const y = g[i].t,
        yy = g[i - 1].s > g[i].s ? y + o : g[i - 1].s < g[i].s ? y - o : y;
      pts.push([g[i].s, yy], [g[i - 1].s, yy]);
    }
    d += 'M' + pts.map((q) => f(q[0], q[1])).join('L') + 'Z';
  }
  const u = R.map((r) => 'M' + f(r.s, r.b - o) + 'L' + f(r.z, r.b - o)).join('');
  return { p, d, u };
}
const SVGNS = 'http://www.w3.org/2000/svg';
function hlSvg(p, cls, z, inner) {
  const s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('class', cls);
  s.setAttribute('aria-hidden', 'true');
  s.style.cssText =
    'position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none;z-index:' + z;
  s.innerHTML = inner;
  p.classList.add('hlhost');
  p.appendChild(s);
  hlBox.push(s);
  return s;
}
// the frame: the shape's line, width w, solid / dashed / dotted; its lines are horizontal and vertical only, so they are drawn on
// whole pixels (crispEdges): a 1 px line at a fractional x (a sentence starting mid-line) is otherwise two pale half-lines
function frameSvg(p, d, cls, w, st, u) {
  const da =
    st === 'dashed'
      ? ' stroke-dasharray="' + 3 * w + ' ' + 2 * w + '"'
      : st === 'dotted'
        ? ' stroke-dasharray="' + w + ' ' + w + '"'
        : '';
  return hlSvg(
    p,
    cls,
    2,
    '<path class="hfr" d="' +
      d +
      '" stroke-width="' +
      w +
      '" shape-rendering="crispEdges"' +
      da +
      '/>' +
      (u ? '<path class="hsw" d="' + u + '" pathLength="100"/>' : '')
  );
}
function hlDraw() {
  hlBox.forEach((b) => {
    b.parentElement && b.parentElement.classList.remove('hlhost');
    b.remove();
  });
  hlBox = [];
  for (const e of hlEls) {
    if (e.tagName !== 'SPAN' || !e.isConnected) continue;
    const q = polyOf(e, 0);
    if (!q) continue;
    const two = e === speakingEl ? '' : '2',
      cs = getComputedStyle(q.p);
    hlSvg(
      q.p,
      'hlb' + (two ? ' hlb2' : ''),
      -1,
      '<path class="hbg" d="' + q.d + '"/><path class="hfl" d="' + q.d + '"/>'
    );
    const w = parseFloat(cs.getPropertyValue('--spw')) || 2,
      st = (cs.getPropertyValue('--sps') || 'solid').trim();
    const q2 = polyOf(e, w);
    if (st !== 'none') frameSvg(q.p, q2.d, 'hlf' + (two ? ' hlf2' : ''), w, st, two ? '' : q2.u);
    else if (!two) hlSvg(q.p, 'hlu', 2, '<path class="hsw" d="' + q2.u + '" pathLength="100"/>');
    e.classList.add('boxed');
  }
  matchDraw();
}
// The matching sentence of the other language (a click with Differentiate without color and Colours on): a 1.5 px frame in the
// text colour (>= 7:1), the same one shape over several lines; a block (paragraph) keeps its CSS outline
function matchDraw() {
  document.querySelectorAll('svg.mtf').forEach((s) => {
    s.parentElement && s.parentElement.classList.remove('hlhost');
    s.remove();
  });
  document.querySelectorAll('span.match').forEach((e) => {
    const q = polyOf(e, 1.5);
    if (!q) return;
    const s = frameSvg(q.p, q.d, 'mtf', 1.5, 'solid');
    hlBox.splice(hlBox.indexOf(s), 1);
    e.classList.add('mboxed');
  });
}
addEventListener('resize', () =>
  requestAnimationFrame(() => {
    if (hlBox.length) hlDraw();
  })
);
function ttsHi(x) {
  hlEls.forEach((e) => e.classList.remove('speaking', 'speaking2', 'boxed'));
  hlEls = [];
  speakingEl = (x && x.el) || null;
  if (!speakingEl) {
    hlDraw();
    return;
  }
  readingInto(speakingEl);
  speakingEl.classList.add('speaking');
  hlEls = [speakingEl, ...mates(speakingEl)];
  hlEls.slice(1).forEach((e) => e.classList.add('speaking2'));
  hlDraw();
  if (TS.follow) ttsFollow(speakingEl);
  else TS.wasVis = onScreen(speakingEl);
}
// Follow: if the sentence being read is not visible between the top bar and the player it is brought to the reading line; scrolling by hand stops Follow (Follow turns it back on)
const playerH = () => (document.body.classList.contains('player') ? byId('player').offsetHeight : 0);
// A hidden (zero size) element is not followed: a sentence hidden by a language change scrolled the page up at every sentence
function ttsFollow(el) {
  const r = el.getBoundingClientRect();
  if (!r.height) return;
  const hb = Math.max(0, document.querySelector('header').getBoundingClientRect().bottom),
    top = hb + 8,
    bot = innerHeight - playerH() - 8;
  if (r.height < bot - top ? r.top >= top && r.bottom <= bot : r.bottom > top + 40 && r.top < bot - 40) return;
  PC.places.ownScroll(500);
  window.scrollBy(0, r.top - (hb + (bot - hb) / 3));
}
function onScreen(el) {
  if (!el || !el.isConnected) return false;
  const r = el.getBoundingClientRect(),
    hb = Math.max(0, document.querySelector('header').getBoundingClientRect().bottom);
  return r.height > 0 && r.bottom > hb && r.top < innerHeight - playerH();
}

// Follow: on when playing starts; it turns off when the user scrolls (wheel, touch, keyboard, scroll bar)
// and the page does not scroll when the sentence being read changes. It turns on again: (a) the button/key of the language already shown in the column while playing
// (refocus), (b) when the user scrolls the sentence being read onto the screen. The program's own scrolling (PC.places.ownScroll) does not count as user scrolling.
function userScrolled() {
  if (TS.st === 'idle' || !speakingEl) return;
  const v = onScreen(speakingEl);
  if (TS.follow) {
    TS.follow = false;
    TS.wasVis = v;
    ui();
  } else {
    if (v && !TS.wasVis) {
      TS.follow = true;
      ui();
    }
    TS.wasVis = v;
  }
}
// Scrolling/touching in the player, the menu (⚙), the top bar and the contents panel is not scrolling the page: scrolling down to Colours in the menu
// turned Follow off (iPad)
const UI_SEL = '#player,.spm-panel,.cpm-panel,.ptm-panel,header,select,input';
const manualScroll = (e) => {
  if (e.target?.closest?.(UI_SEL)) return;
  TS.uT = Date.now();
  userScrolled();
};
['pointerdown', 'touchstart', 'keydown'].forEach((t) =>
  addEventListener(
    t,
    (e) => {
      if (!e.target?.closest?.(UI_SEL)) TS.uT = Date.now();
    },
    { capture: true, passive: true }
  )
);
// Scroll bar and continued touch: user scrolling if there was user input in the last 1.5 s and the program is not scrolling
addEventListener(
  'scroll',
  () => {
    if (!PC.places.ownScroll() && Date.now() - (TS.uT || 0) < 1500) userScrolled();
  },
  { passive: true }
);
// The button/key of the language already shown in the column while playing: go to the paragraph being read, flash in both columns, Follow on. Does nothing when nothing is being read.
function refocus() {
  if (TS.st !== 'play' || !speakingEl) return;
  const ic = speakingEl.closest('.ilc'),
    b = ic || speakingEl.closest('[data-p]');
  if (!b) return;
  const a = b.closest('article'),
    p = ic ? ic.dataset.ilp : b.dataset.p,
    hb = Math.max(0, document.querySelector('header').getBoundingClientRect().bottom);
  PC.places.ownScroll(500);
  window.scrollBy(0, b.getBoundingClientRect().top - (hb + (innerHeight - hb) / 3));
  TS.follow = true;
  TS.wasVis = true;
  flashPair(a, p);
  ui();
}
addEventListener(
  'wheel',
  (e) => {
    if (!e.ctrlKey) manualScroll(e);
  },
  { passive: true }
);
addEventListener('touchmove', manualScroll, { passive: true });
