// sentences.js - the sentences of a paragraph as elements

var skip = [SUB, cfg.skip].filter(Boolean).join(', ');
// uncut: paragraphs that stay whole (a verse with one recording): a selector, or a function of the element
function prose(u) {
  var no = cfg.uncut;
  if (no && (typeof no === 'function' ? no(u.el) : u.el.matches(no))) return false;
  return PROSE.test(u.el.tagName) && !u.el.querySelector('table, pre, figure, details');
}
// the sentences of a unit as the core cuts them: [text]. Their places (StaticRanges: thousands of living ones slow every change of the page down) hold
// while the texts are laid out (turn), else they are asked again
var turn = 0;
function places(u) {
  if (!u.spots || u.turn !== turn) {
    u.spots = prose(u) ? cutText(u, u.el) : [];
    u.turn = turn;
  }
  return u.spots;
}
// what the core says; a paragraph of lines (a poem, a prayer: <br>) has its lines instead, and one whose sentences the page wrote as elements (Edit Text) those
function cutText(u, el) {
  var own = el === u.el ? givenOf(u) : null;
  if (own)
    return own.map(function (e) {
      return {
        text: flat(PC.plainText(e)),
        range: new StaticRange({
          startContainer: e,
          startOffset: 0,
          endContainer: e,
          endOffset: e.childNodes.length,
        }),
      };
    });
  var S = PC.sentences.of(el, { lang: u.lang, skip: skip, still: true }),
    breaks = slice(u.el.querySelectorAll(':scope > br, :scope > .tl-s > br')),
    out = [],
    line = -1;
  if (!breaks.length) return S;
  S.forEach(function (x) {
    var n = x.range.startContainer,
      k;
    if (n.nodeType === 1) n = n.childNodes[x.range.startOffset] || n;
    k = breaks.filter(function (b) {
      return b.compareDocumentPosition(n) & 4;
    }).length;
    if (k !== line) out.push({ text: x.text, range: x.range });
    else {
      var last = out[out.length - 1];
      last.text += ' ' + x.text;
      last.range = new StaticRange({
        startContainer: last.range.startContainer,
        startOffset: last.range.startOffset,
        endContainer: x.range.endContainer,
        endOffset: x.range.endOffset,
      });
    }
    line = k;
  });
  return out;
}
function givenOf(u) {
  var k = cfg.sentenceClass,
    L = (k ? slice(u.el.children) : []).filter(function (e) {
      return e.tagName.toLowerCase() !== 'svg'; // what the page draws over the text
    }),
    all =
      L.length &&
      L.every(function (e) {
        return e.classList.contains(k) && !e.classList.contains('tl-s');
      });
  return all ? L : null;
}
function raw(u) {
  if (!u.raw)
    u.raw = places(u).map(function (s) {
      return s.text;
    });
  return u.raw;
}
// the sentences as elements. What an end falls into is cut in two (<b>A. B</b>); where that is not possible (a word with a meaning, a field) the two
// sentences stay one element. force: one sentence alone gets an element too
function wrap(u, force) {
  if (u.spans || !prose(u)) return u.spans || [];
  var own = givenOf(u);
  if (own && (own.length > 1 || force)) {
    raw(u);
    own.forEach(function (e, i) {
      e.classList.add('tl-s');
      SPAN.set(e, { u: u, raw: [i, i] });
    });
    u.given = true;
    u.cuts = [];
    u.el.classList.add('tl-has-s');
    return (u.spans = own);
  }
  var R = places(u),
    starts = new Map(),
    list = [],
    span = null;
  if (!R.length || (R.length < 2 && !force)) return [];
  u.cuts = [];
  for (var i = R.length - 1; i > 0; i--) {
    var n = cutAt(u, R[i].range);
    if (n && !starts.has(n)) starts.set(n, i);
  }
  slice(u.el.childNodes).forEach(function (n) {
    if (!span || starts.has(n)) {
      var from = span ? starts.get(n) : 0;
      if (span) SPAN.get(span).raw[1] = from - 1;
      span = document.createElement('span');
      span.className = ('tl-s ' + (cfg.sentenceClass || '')).trim();
      span.dataset.s = list.length;
      SPAN.set(span, { u: u, raw: [from, R.length - 1] });
      list.push(span);
      n.before(span);
    }
    span.appendChild(n);
  });
  u.el.classList.add('tl-has-s');
  raw(u);
  u.spots = null; // the text nodes were moved
  return (u.spans = list);
}
// the child of the unit that begins at the place, made by cutting what stands around it
function cutAt(u, range) {
  var n = range.startContainer,
    o = range.startOffset;
  if (n.nodeType === 1) n = n.childNodes[o];
  else if (o) n = n.splitText(o);
  while (n && n.parentNode !== u.el) {
    var p = n.parentNode;
    if (n.previousSibling) {
      if (!INLINE.test(p.tagName) || p.matches(WHOLE) || (cfg.whole && p.closest(cfg.whole))) return null;
      var c = p.cloneNode(false);
      c.removeAttribute('id');
      while (n) {
        var x = n.nextSibling;
        c.appendChild(n);
        n = x;
      }
      p.after(c);
      u.cuts.push([p, c]);
      n = c;
    } else n = p;
  }
  return n;
}
function unwrap(u) {
  if (u.spans) {
    u.spans.forEach(function (s) {
      if (u.given) s.classList.remove('tl-s');
      else if (s.parentNode) s.replaceWith.apply(s, slice(s.childNodes));
    });
    u.cuts.forEach(function (c) {
      if (!c[1].parentNode) return;
      c[0].append.apply(c[0], slice(c[1].childNodes));
      c[1].remove();
    });
    u.el.classList.remove('tl-has-s');
    bare(u.el, 'class');
    u.el.normalize();
  }
  u.spans = u.cuts = u.raw = u.spots = u.given = null;
}
// the element that holds sentence i of a unit
function spanAt(u, i) {
  return (u.spans || []).filter(function (x) {
    var w = SPAN.get(x).raw;
    return w[0] <= i && i <= w[1];
  })[0];
}
// the place of sentence i of a unit, as the page stands now
function sentenceRange(u, i) {
  var span = spanAt(u, i),
    from = span ? SPAN.get(span).raw[0] : 0,
    r = document.createRange(),
    s;
  if (!raw(u)[i] || (u.spans && !span)) return null;
  if (span && SPAN.get(span).raw[1] === from) {
    r.selectNodeContents(span);
    return r;
  }
  s = cutText(u, span || u.el)[i - from];
  if (!s) return null;
  r.setStart(s.range.startContainer, s.range.startOffset);
  r.setEnd(s.range.endContainer, s.range.endOffset);
  return r;
}
function sentenceRanges(u) {
  if (u.spans)
    return raw(u).map(function (s, i) {
      return sentenceRange(u, i);
    });
  turn++;
  return places(u).map(function (s) {
    var r = document.createRange();
    r.setStart(s.range.startContainer, s.range.startOffset);
    r.setEnd(s.range.endContainer, s.range.endOffset);
    return r;
  });
}
