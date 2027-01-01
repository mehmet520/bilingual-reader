// popover-place.js - where the box stands

// the place. a = {x (the pointer or the trigger's middle), line (the trigger's line: top, bottom, left, right), block (the trigger's
// sentence), right (what the box goes right of), ctx (an element of the page, for Floating UI's resize listeners)}; mode:
// - 'auto' (Bilingual Reader's word box, with its fixes): right under the sentence, above it without room, 8 px away, so the sentence
//   stays readable; a sentence taller than a third of the window: the trigger's line. The reference is a virtual element: the
//   sentence's top and bottom at the pointer's x, so the box is centred on the word, never over the line being read (size keeps it in
//   the room left on that side: the host scrolls its inside, --pc-avail-h);
// - 'below', 'above': at the trigger's line, the other side without room;
// - 'right': in the free space right of a.right (the text column, in a side-by-side layout the column of the trigger's language; a
//   sticky note's icons and its +) at the height of the trigger's line, never over the line; a narrower space narrows the box down to
//   200 px; without that space: 'auto' (the user's decision 28.12.2026);
// - 'room' (a sticky note's preview, Auto): the side of the trigger with the most room (autoPlacement over right, left, below, above;
//   not a.avoid, the side where the text of its line is, so the box never covers that line),
//   the box's width chosen for a shape about 3 : 2 (between 200 and 360 px) and narrowed by size to the room there.
// The box is measured at the window's top left corner first: a fixed box near the right edge is narrowed by the browser, and
// measured there it was placed by its old width on the first showing after the reader changed the position (the user's report,
// 28.12.2026). data-side and --ax give the notch. Returns a promise (Floating UI is asynchronous; it resolves before the next frame)
var FUI = function () {
  return typeof window !== 'undefined' && window.FloatingUIDOM && window.FloatingUIDOM.computePosition
    ? window.FloatingUIDOM
    : null;
};
var G = 8;
function lineOf(a) {
  if (!a) return null;
  var L = a.line || a.block;
  return L && L.top != null ? { top: L.top, bottom: L.bottom, left: L.left != null ? L.left : a.x || 0 } : null;
}
function vRect(l, t, r, b, ctx) {
  var R = { x: l, y: t, left: l, top: t, right: r, bottom: b, width: r - l, height: b - t };
  return {
    getBoundingClientRect: function () {
      return R;
    },
    contextElement: ctx || undefined,
  };
}
// a width the placing gives the box (w px); null: the host's own width and max-width back (never overwritten for good)
function sized(el, w) {
  if (w == null) {
    if (el._pcW) {
      el.style.width = el._pcW[0];
      el.style.maxWidth = el._pcW[1];
      el._pcW = null;
    }
    return;
  }
  if (!el._pcW) el._pcW = [el.style.width, el.style.maxWidth];
  el.style.maxWidth = 'none';
  el.style.width = w + 'px';
}
// the lower edge of the bars that stand at the window's top (a sticky or fixed toolbar, a second row under it): a box over the text keeps clear of them
function barBottom(el, always) {
  var y = 0,
    W = document.documentElement.clientWidth,
    H = innerHeight;
  for (var i = 0; i < 4; i++) {
    var hit = document.elementsFromPoint(W / 2, y + 1).filter(function (e) {
        return !el.contains(e) && !e.closest('.pc-pop,.pc-ns,dialog');
      })[0],
      b = null;
    for (var e = hit; e && e !== document.body && e !== document.documentElement; e = e.parentElement)
      if (/^(sticky|fixed)$/.test(getComputedStyle(e).position)) b = e;
    var r = b && b.getBoundingClientRect();
    if (!r || r.top > y + 2 || r.width < W * 0.4 || r.bottom <= y) break;
    y = r.bottom;
  }
  return !always && H - y < 300 ? 0 : Math.max(0, y); // a low window: the box needs the room
}
// a phone's sheet (o.sheet): the tool's CSS puts it at the bottom; it never lies over the word it was opened from (a.word: the word's rectangle, else its line).
// It stays at the bottom while it fits under the word, else it stands at the top, under the page's bars; where it fits on neither side it takes the one with more
// room, no higher than that, and scrolls. side: the side it has already (it does not change while the box is open and the window's width stays) -> the side
function placeSheet(el, a, side) {
  el.removeAttribute('data-sheet');
  el.style.removeProperty('--pc-sheet-h');
  var K = a && (a.word || a.line || a.block);
  if (!K || K.top == null) return null;
  var r = el.getBoundingClientRect(),
    top = barBottom(el, true) + G,
    up = K.top - G - top,
    down = r.bottom - G - K.bottom;
  if (!side) side = r.height <= down ? 'bottom' : r.height <= up ? 'top' : up > down ? 'top' : 'bottom';
  el.style.setProperty('--pc-sheet-h', Math.max(80, Math.floor(side === 'top' ? up : down)) + 'px');
  el.style.setProperty('--pc-sheet-top', Math.round(top) + 'px');
  el.dataset.sheet = side;
  return side;
}
function placePop(el, a, mode, live) {
  var F = FUI(),
    H = innerHeight,
    W = document.documentElement.clientWidth || innerWidth,
    L = a.line || { top: a.y || 0, bottom: a.y || 0 };
  if (L.left === undefined) L = { top: L.top, bottom: L.bottom, left: a.x || 0, right: a.x || 0 };
  var x = a.x != null ? a.x : (L.left + L.right) / 2,
    ctx = a.ctx;
  el.style.left = '0px';
  el.style.top = '0px';
  sized(el, null);
  el.style.removeProperty('--pc-avail-h');
  el.style.removeProperty('--pc-avail-w');
  var pw = el.offsetWidth,
    ph = el.offsetHeight,
    ref,
    place,
    mw = [],
    PAD = { top: barBottom(el) + G, right: G, bottom: G, left: G };
  if (mode === 'right') {
    // the free space narrows the box down to 200 px (a narrow margin still takes it, a little taller); narrower: Auto
    // the free space ends at a.right.limit (the next column in a side-by-side layout: never over the other language), else the window
    var R = a.right || L,
      room = Math.min(W, R.limit || W) - G - (R.right + G);
    if (pw > room && room >= 200) {
      sized(el, Math.floor(room));
      pw = el.offsetWidth;
    }
    if (R.right + G + pw <= Math.min(W, R.limit || W) - G) {
      ref = vRect(R.left, L.top, R.right, L.bottom, ctx);
      place = 'right-start';
    } else {
      sized(el, null);
      mode = a.fallback || 'auto';
    }
  }
  if (mode === 'room') {
    // a shape about 3 : 2: the content's area at 280 px decides the width (a short note stays small, a long one gets wider)
    sized(el, 280);
    var area = 280 * el.offsetHeight;
    sized(el, Math.round(Math.max(200, Math.min(360, Math.sqrt(area * 1.5)))));
    ref = vRect(L.left, L.top, L.right, L.bottom, ctx);
    place = 'right-start';
  }
  if (!ref) {
    var U = a.block || L,
      whole = mode === 'auto' && U.height <= H / 3,
      top = whole ? U.top : L.top,
      bot = whole ? U.bottom : L.bottom;
    ref = vRect(x, top, x, bot, ctx);
    place = mode === 'above' ? 'top' : 'bottom';
  }
  var unit = function (q) {
    el.dataset.side = q[0] === 'r' ? 'right' : q[0] === 'l' ? 'left' : q[0] === 't' ? 'above' : 'below';
  };
  if (!F) {
    // without Floating UI (page-core.js put on a page without head()): under the line, inside the window
    var tp = L.bottom + G + ph <= H - G ? L.bottom + G : Math.max(PAD.top, L.top - G - ph);
    el.style.left = Math.max(G, Math.min(W - pw - G, x - pw / 2)) + 'px';
    el.style.top = tp + 'px';
    unit(tp >= L.bottom ? 'b' : 't');
    return Promise.resolve();
  }
  var sizeMw = F.size({
    padding: PAD,
    apply: function (s) {
      el.style.setProperty('--pc-avail-h', Math.max(80, Math.floor(s.availableHeight)) + 'px');
      el.style.setProperty('--pc-avail-w', Math.max(160, Math.floor(s.availableWidth)) + 'px');
      if (mode === 'room' && el.offsetWidth > s.availableWidth) sized(el, Math.max(160, Math.floor(s.availableWidth)));
    },
  });
  // a.avoid ('left' or 'right'): the side where the text of the trigger's line is (a sticky note's icon right of the text: not left)
  if (mode === 'room')
    mw = [
      F.offset(G),
      F.autoPlacement({
        padding: PAD,
        allowedPlacements: ['right-start', 'left-start', 'bottom-start', 'top-start'].filter(function (q) {
          return !a.avoid || q.indexOf(a.avoid) !== 0;
        }),
      }),
      F.shift({ padding: PAD }),
      sizeMw,
    ];
  else if (place === 'right-start') mw = [F.offset(G), F.shift({ padding: PAD }), sizeMw];
  else
    mw = [
      F.offset(G),
      F.flip({ padding: PAD, crossAxis: false, fallbackPlacements: [place === 'top' ? 'bottom' : 'top'] }),
      F.shift({ padding: PAD }),
      sizeMw,
    ];
  return F.computePosition(ref, el, { strategy: 'fixed', placement: place, middleware: mw }).then(function (res) {
    if (live && !live()) return res;
    el.style.left = Math.round(res.x) + 'px';
    el.style.top = Math.round(res.y) + 'px';
    unit(res.placement);
    var s = el.dataset.side;
    if (s === 'below' || s === 'above')
      el.style.setProperty('--ax', Math.max(14, Math.min(el.offsetWidth - 14, x - res.x)) + 'px');
    else el.style.removeProperty('--ax');
    return res;
  });
}
