// change.js - the sentence being read stays where it is, and shows itself

function change(fn, o) {
  o = o || {};
  var places = PC.places || {},
    // the sentence read aloud goes before the reading line. The width has changed already: the place is the one of before, as the core kept it
    said = cfg.reading && cfg.reading(),
    now =
      (said && {
        el: said.nodeType ? said : said.startContainer.parentElement,
        range: said.nodeType ? inside(said) : said,
      }) ||
      (o.resized && places.last && places.last()) ||
      (places.atLine ? places.atLine() : null),
    w = now && (locate(now.range) || locate(now.el)),
    off = w && now.range ? lettersBefore(w, now.range) : -1,
    goal = null,
    leaves = false; // the language being read leaves the screen: its sentence in the new main language comes to its height
  if (w && o.to) leaves = !shows(w.g, w.v, o.to);
  var at = leaves && w.from >= 0 ? sentenceRange(w.u, w.from) : said ? now.range : now;
  var target = function () {
    goal = !w ? null : w.v !== w.g.main && w.v !== w.g.second ? partner(w, w.g.main) : w;
    if (!goal) return null;
    if (goal.near && goal.from < 0) goal = { u: goal.near[0], from: goal.near[1] };
    if (goal === w && off >= 0) return lettersFrom(w, off);
    return (goal.from >= 0 && sentenceRange(goal.u, goal.from)) || (away(goal.u) ? goal.u.spans[0] : goal.u.el);
  };
  // a page at its beginning stays there
  if (places.keep && at && scrollY > 1) places.keep(fn, { at: at, to: target });
  else {
    fn();
    target();
  }
  if (o.flash !== false && cfg.flash !== false && goal) flash(goal, w.g);
}
function inside(e) {
  var r = document.createRange();
  r.selectNodeContents(e);
  return r;
}
function shows(g, l, x) {
  var m = pick(g, x.main);
  return l === m || (!!x.second && l === pick(g, x.second, m));
}
// the letter of a sentence that stands at the reading line: its number in the sentence, and its place again after the change
function placeOf(w) {
  var r = w.from >= 0 ? sentenceRange(w.u, w.from) : document.createRange();
  if (w.from < 0) r.selectNodeContents(w.u.el);
  return r;
}
function lettersBefore(w, range) {
  var q = placeOf(w),
    r = document.createRange();
  if (!q) return -1;
  r.setStart(q.startContainer, q.startOffset);
  r.setEnd(range.startContainer, range.startOffset);
  return r.toString().length;
}
function lettersFrom(w, off) {
  var q = placeOf(w),
    r = document.createRange(),
    n,
    t;
  if (!q) return null;
  var walk = document.createTreeWalker(q.commonAncestorContainer, NodeFilter.SHOW_TEXT);
  if (q.commonAncestorContainer.nodeType === 3) return part(q.startContainer, q.startOffset + off);
  while ((t = walk.nextNode())) {
    if (!q.intersectsNode(t)) continue;
    n = t === q.startContainer ? q.startOffset : 0;
    if (off < t.length - n) return part(t, n + off);
    off -= t.length - n;
  }
  return q;
  function part(t, i) {
    r.setStart(t, Math.min(i, t.length));
    r.setEnd(t, Math.min(t.length, i + 12));
    return r.collapsed ? q : r;
  }
}
// what belongs together on the screen: the sentence and its counterpart where sentences are elements, else the paragraphs
function matesOf(w, g) {
  var p = pairsOf(g, g.main, g.second).filter(function (q) {
      return q.a.indexOf(w.u) >= 0 || q.b.indexOf(w.u) >= 0;
    })[0],
    here = w.from >= 0 && w.u.spans && spanAt(w.u, w.from),
    s =
      here &&
      p &&
      g.second &&
      sentenceElements(p).filter(function (q) {
        return q[0].concat(q[1]).indexOf(here) >= 0;
      })[0];
  return (s ? s[0].concat(s[1]) : here ? [here] : p ? p.a.concat(p.b).map(elOf) : [w.u.el]).filter(function (e) {
    return e.getClientRects().length;
  });
}
var flashing = [];
function unflash(e) {
  e.classList.remove('tl-flash');
  bare(e, 'class');
}
function flash(x, g) {
  flashing.forEach(unflash);
  flashing = matesOf(x, g);
  void document.body.offsetWidth; // the same paragraph again: its animation begins anew
  var mine = flashing;
  mine.forEach(function (e) {
    e.classList.add('tl-flash');
  });
  // a page that stops every animation (Reduce Motion) gives no end of this one
  setTimeout(function () {
    if (flashing === mine) mine.forEach(unflash);
  }, 1700);
}
// once it is over the mark goes: left behind, it would run again whenever a hidden text is shown
['animationend', 'animationcancel'].forEach(function (t) {
  document.addEventListener(t, function (e) {
    if (/^tl-(?:flash|still)$/.test(e.animationName)) unflash(e.target);
  });
});
