// The place being read, in the words the page's files know: topAnchor and keep are a thin bridge to the page core (PC.places: the letters at the reading line
// stay where they are); here is what is this page's: the same paragraph in the other language, and the flash that shows it (flashPair, langKeep).
// Uses: read-aloud.js's TS (the sentence being read goes first). Used by every file that changes the layout.

PC.places.line({
  bar: 'header',
  scope: 'main',
  blocks: 'h1,h2,h3,h4,h5,h6,p,li,pre',
  // the other language's column does not count, a line of it under a paragraph (.ilc) does
  accept: (el) => !el.closest('.v:not(.on),.hidden'),
});
// {a: the text, p: its paragraph's number or null, il: a line of the second language, el, top, line, ratio, at: the core's place}
function topAnchor() {
  const at = PC.places.atLine();
  if (!at) return null;
  const el = at.el.closest('.ilc,.v [data-p]') || at.el,
    il = el.classList.contains('ilc'),
    p = il ? el.dataset.ilp : el.dataset.p;
  return {
    a: el.closest('article') || textOf(el),
    p: p ?? null,
    il,
    el,
    top: at.y,
    line: at.line,
    ratio: at.ratio,
    at,
  };
}
// The paragraph that stands for an anchor now: the same one, or its counterpart in the language shown
function anchorNow(x) {
  if (x.p === null || !x.a) return null;
  return (
    (x.il && x.a.querySelector('.v.on .ilc[data-ilp="' + x.p + '"]')) ||
    x.a.querySelector('.v.on [data-p="' + x.p + '"]')
  );
}
function keep(anchor, change, noFlash) {
  if (!anchor) return change();
  PC.places.keep(change, {
    at: anchor.at,
    to: () => {
      const el = anchorNow(anchor);
      return el && el !== anchor.el ? { el, ratio: anchor.ratio } : null;
    },
  });
  if (anchor.p !== null && !noFlash) flashPair(anchor.a, anchor.p);
}

// Flash on language change: the target is chosen in one function: while audio plays the paragraph being read,
// else the paragraph on the reading line. On a language change the target is not searched again but matched by data-p; exactly two elements flash (left and right
// paragraph with the same number; on a narrow screen the paragraph and the second-language line under it), the previous flash is cleared.
function flashTarget() {
  try {
    if (TS.st === 'play' && TS.follow && TS.src) {
      const x = ttsCur(),
        e = x && x.el;
      if (e && e.isConnected) {
        const ic = e.closest('.ilc'),
          b = ic || e.closest('[data-p]');
        if (b) return { a: b.closest('article'), p: ic ? ic.dataset.ilp : b.dataset.p, reading: true };
      }
    }
  } catch (e) {}
  const an = topAnchor();
  return an && an.a ? { a: an.a, p: an.p, an, reading: false } : null;
}
// When the flash ends the mark is removed: a leftover .flash replayed the animation in text that was hidden and shown again (Single page, search)
// and a paragraph not being read flashed
['animationend', 'animationcancel'].forEach((t) =>
  addEventListener(t, (e) => {
    if (e.animationName === 'flash') e.target.classList.remove('flash');
  })
);
function flashPair(a, p) {
  document.querySelectorAll('.flash').forEach((e) => e.classList.remove('flash'));
  if (!a || p == null) return;
  const L = a.querySelector(':scope>.v.on [data-p="' + p + '"]'),
    R =
      a.querySelector(':scope>.v.side [data-p="' + p + '"]') ||
      a.querySelector(':scope>.v.on .ilc[data-ilp="' + p + '"]:not(.s)');
  const E = [L, R].filter(Boolean);
  void document.body.offsetWidth;
  E.forEach((e) => e.classList.add('flash'));
}
// Language change: with Follow on the paragraph being read, with it off or nothing being read the paragraph on the reading line stays in place
// and flashes in both columns; the page is not taken to the paragraph being read (that only happens in refocus).
function langKeep(change) {
  const T = flashTarget();
  let an = T && T.an;
  if (T && T.reading) {
    const e =
      T.a.querySelector(':scope>.v.on [data-p="' + T.p + '"]') || T.a.querySelector('.ilc[data-ilp="' + T.p + '"]');
    if (e) an = { a: T.a, p: T.p, il: false, el: e, ratio: 0, at: e };
  }
  keep(an || null, change, true);
  if (T && T.p != null) flashPair(T.a, T.p);
}
