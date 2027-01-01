// page-reading-line.js - PageCore.places.line / atLine / keep: the line the reader is at, and keeping it where it is on the screen while
// the page changes around it (text size, font, layout, language, one section or all, the window's width). The reading line lies a third
// down the free part of the window, under the tool's bar; a tool that reads aloud names the sentence being read instead (reading()).
// A part of the page core (README.md, "The place being read"); page-places.js adds make() and find() (a place as a record) to the same object.
(function (PC) {
  'use strict';
  var P = PC && (PC.places = PC.places || {});
  if (!P || P.keep) return; // a second copy on the page: the first stays
  var C = {
    bar: 'header',
    scope: 'main',
    blocks: 'h1,h2,h3,h4,h5,h6,p,li,dt,dd,pre,blockquote,figure,table,summary',
    accept: null,
    reading: null,
  };
  var depth = 0; // keep() inside keep(): only the outermost one scrolls
  var innerTo = null;
  var last = null; // the place at the reading line when the page last stood still
  var width = 0; // the width of the text then
  var watched = null;
  var idle = 0;
  var ownUntil = 0;

  function one(x) {
    return typeof x === 'string' ? document.querySelector(x) : x;
  }
  function scopeEl() {
    return one(C.scope) || document.body;
  }
  function barBottom() {
    var b = one(C.bar);
    var r = b && b.getClientRects().length ? b.getBoundingClientRect() : null;
    return r && r.top < innerHeight / 2 ? Math.max(0, r.bottom) : 0;
  }
  function lineY() {
    var top = barBottom();
    return top + (innerHeight - top) / 3;
  }
  function accepted(el) {
    return el && (!C.accept || C.accept(el) !== false);
  }
  function drawn(el) {
    var r = el.getClientRects();
    for (var i = 0; i < r.length; i++) if (r[i].height) return seen(el);
    return false;
  }
  // Chrome gives what stands in a closed <details> a box, too, and hidden text has one everywhere: the reader sees neither
  function seen(el) {
    return !el.checkVisibility || el.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true });
  }

  // the block at a height of the window: what lies there, else the first one below; at the empty end of a page the last one
  function blockAt(y) {
    var S = scopeEl();
    var r = S.getBoundingClientRect();
    var L, i, b, e;
    if (y > r.top && y < r.bottom && y < innerHeight) {
      for (i = 0; i < 6; i++) {
        e = document.elementFromPoint(Math.max(1, r.left) + 24 + (i * (r.width - 48)) / 6, y);
        b = e && e.closest && e.closest(C.blocks);
        if (b && S.contains(b) && accepted(b)) return b;
      }
    }
    L = S.querySelectorAll(C.blocks);
    e = null;
    for (i = 0; i < L.length; i++) {
      if (!drawn(L[i]) || !accepted(L[i])) continue;
      if (L[i].getBoundingClientRect().bottom > y) return L[i];
      e = L[i];
    }
    return e;
  }

  // the first letters of the line of text a block shows at a height (between two lines: of the next one; under
  // the last one, in the block's own space: of that), or null when it has none
  function lettersAt(b, y) {
    var range = document.createRange();
    var nodes = PC.textNodes(b, {});
    var t, n, lo, hi, m, box, i, j;
    var low = -Infinity;
    function bottom(k) {
      // a letter without a box (collapsed white space) counts as the next one
      for (; k < n; k++) {
        range.setStart(t, k);
        range.setEnd(t, k + 1);
        box = range.getClientRects();
        box = box[box.length - 1];
        if (box && box.height) return box.bottom;
      }
      return Infinity;
    }
    for (i = 0; i < nodes.length; i++) {
      t = nodes[i];
      if (!/\S/.test(t.nodeValue)) continue;
      range.selectNodeContents(t);
      box = [].filter.call(range.getClientRects(), (r) => r.height).map((r) => r.bottom);
      if (!box.length || !seen(t.parentElement)) continue;
      low = Math.max(low, ...box);
      if (!box.some((z) => z > y + 0.5)) continue;
      n = t.nodeValue.length;
      lo = 0;
      hi = n - 1;
      while (lo < hi) {
        m = (lo + hi) >> 1;
        if (bottom(m) > y + 0.5) hi = m;
        else lo = m + 1;
      }
      while (lo < n - 1 && /\s/.test(t.nodeValue[lo])) lo++;
      for (j = Math.min(n, lo + 40); j < n && /\S/.test(t.nodeValue[j]);) j++;
      range = document.createRange();
      range.setStart(t, lo);
      range.setEnd(t, j);
      return range;
    }
    return low > -Infinity && low <= y + 0.5 ? lettersAt(b, low - 2) : null;
  }

  // the upper edge in the window of the first line of an element or a Range, null while it is not drawn
  function topOf(x) {
    var r, i;
    if (!x) return null;
    if (x.nodeType === 1 ? !x.isConnected : !x.startContainer || !x.startContainer.isConnected) return null;
    if (x.nodeType === 1 && /^(block|list-item|table|grid|flex|flow-root)$/.test(getComputedStyle(x).display)) {
      r = x.getBoundingClientRect();
      return r.height ? r.top : null;
    }
    r = x.getClientRects();
    // letters at the beginning of a line have an empty box at the end of the line above, too
    for (i = 0; i < r.length; i++) if (r[i].height && r[i].width) return r[i].top;
    for (i = 0; i < r.length; i++) if (r[i].height) return r[i].top;
    return null;
  }

  // a change may take the paragraph out of the page and put it back, or wrap its sentences: a Range does not live through that. So its letters
  // are also known by their number in the block; they are looked for there, the nearest ones with the same words
  // without what the tool says is no part of the text (PC.textRules: lines of the other language put between the sentences)
  function letters(el) {
    var skip = PC.textRules().skip;
    return PC.textNodes(el, skip && !el.closest(skip) ? { skip: skip } : {});
  }
  function number(at) {
    var n = 0;
    if (!at || !at.range || at.text) return at;
    letters(at.el).some(function (t) {
      if (t === at.range.startContainer) return true;
      n += t.nodeValue.length;
      return false;
    });
    at.n = n + at.range.startOffset;
    at.text = String(at.range).slice(0, 24);
    return at;
  }
  function lettersAgain(at) {
    var nodes, s, i, best, r;
    if (!at.text || !at.el.isConnected) return null;
    if (at.range && at.range.startContainer.isConnected && String(at.range).slice(0, 24) === at.text) return at.range;
    nodes = letters(at.el);
    s = nodes.map((t) => t.nodeValue).join('');
    for (i = s.indexOf(at.text), best = -1; i >= 0; i = s.indexOf(at.text, i + 1))
      if (best < 0 || Math.abs(i - at.n) < Math.abs(best - at.n)) best = i;
    if (best < 0) return null;
    for (i = 0; best >= nodes[i].nodeValue.length; i++) best -= nodes[i].nodeValue.length;
    r = document.createRange();
    r.setStart(nodes[i], best);
    r.setEnd(nodes[i], Math.min(nodes[i].nodeValue.length, best + at.text.length));
    return r;
  }

  // atLine() -> {el, range, y, line, ratio}: the block at the reading line, the first letters of its line there (null at a picture or a
  // formula drawn as one), that line's upper edge in the window, the line's own height, and where in the block it lies (0 to 1)
  function atLine() {
    var said = C.reading && whole(C.reading());
    if (said && said.y < innerHeight && said.y > -innerHeight / 3) return said;
    var y = lineY();
    var b = blockAt(y);
    var r, g, top;
    if (!b) return null;
    r = b.getBoundingClientRect();
    g = lettersAt(b, y);
    top = topOf(g);
    if (top === null) g = null;
    return {
      el: b,
      range: g,
      y: top === null ? r.top : top,
      line: y,
      ratio: r.height ? Math.max(0, Math.min(1, (y - r.top) / r.height)) : 0,
    };
  }
  // what a caller names as the place (an element, a Range, what atLine() gave) in the form of atLine()
  function whole(x) {
    var y, el;
    if (!x) return null;
    if (x.el) return x;
    y = topOf(x);
    if (y === null) return null;
    el = x.nodeType === 1 ? x : x.startContainer.nodeType === 1 ? x.startContainer : x.startContainer.parentElement;
    return { el: el.closest(C.blocks) || el, range: x, y: y, line: y, ratio: 0 };
  }

  function scrollWith(dy) {
    if (Math.abs(dy) < 0.5) return;
    ownUntil = Date.now() + 200;
    scrollBy({ top: dy, behavior: 'instant' });
  }
  // brings a place back to its height: what to() gives, else the same letters, else the same part of the same block
  function settle(at, to) {
    var x = to ? to(at) : null;
    var part = x && x.el && !x.range && x.ratio != null;
    var y = x && !part ? topOf(x.el ? x.range || x.el : x) : null;
    var r;
    if (part && drawn(x.el)) {
      r = x.el.getBoundingClientRect();
      y = r.top + x.ratio * r.height - (at.line - at.y);
    }
    if (y === null) y = topOf(at.text ? lettersAgain(at) : at.range);
    if (y === null && at.el.isConnected && drawn(at.el)) {
      r = at.el.getBoundingClientRect();
      y = r.top + at.ratio * r.height - (at.line - at.y);
    }
    if (y !== null) scrollWith(y - at.y);
  }

  function textWidth() {
    return Math.round(scopeEl().getBoundingClientRect().width);
  }
  function remember() {
    clearTimeout(idle);
    width = textWidth();
    last = scrollY > 1 ? number(atLine()) : null; // a page at its beginning stays at its beginning
  }
  function soon() {
    clearTimeout(idle);
    idle = setTimeout(remember, 120);
  }
  // the text got another width (the window, a panel beside it, a turned phone): the line of before comes back. Called before the browser
  // draws the new layout, so nothing jumps; a change of the content alone is only remembered
  function watch() {
    var S = scopeEl();
    if (watched === S || typeof ResizeObserver === 'undefined') return;
    if (watched) return;
    watched = S;
    new ResizeObserver(function () {
      if (depth) return;
      if (textWidth() !== width && last) {
        settle(last, null);
        width = textWidth();
      }
      soon();
    }).observe(S);
    addEventListener('scroll', soon, { passive: true });
    remember();
  }

  // keep(change, {at, to}) -> what change() gives. at: an element, a Range or what atLine() gave; to(at): asked after the change for what
  // stands at that height now (the same sentence in the other language): an element, a Range, or {el, ratio}, the same part of that block
  function keep(change, o) {
    var at, out, to;
    o = o || {};
    if (depth) {
      if (o.to && !innerTo) innerTo = o.to;
      return change();
    }
    at = whole(o.at);
    // the width has changed already (a resize listener that changes the layout): the place is the one from before it
    if (!at && last && watched && textWidth() !== width) at = last;
    if (!at && (scrollY > 1 || (C.reading && C.reading()))) at = atLine();
    number(at);
    depth++;
    innerTo = null;
    try {
      out = change();
    } finally {
      depth--;
      to = o.to || innerTo;
      if (at) settle(at, to);
      if (watched) remember();
    }
    return out;
  }

  P.line = function (o) {
    Object.keys(o || {}).forEach(function (k) {
      if (k in C) C[k] = o[k];
    });
    if (document.body && one(C.scope)) watch();
    return P;
  };
  P.atLine = atLine;
  P.keep = keep;
  // the place when the page last stood still (null at its beginning), for a change of the layout that comes with another width
  P.last = function () {
    return last;
  };
  P.lineY = lineY;
  P.barBottom = barBottom;
  P.topOf = topOf;
  // the page is moving by the core's or a module's own doing, not by the reader's (the reading module's bar asks)
  P.ownScroll = function (ms) {
    if (ms) ownUntil = Math.max(ownUntil, Date.now() + ms);
    return Date.now() < ownUntil;
  };
})(window.PageCore);
