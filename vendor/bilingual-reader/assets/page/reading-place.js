// The place being read: the text block at the reading line (topAnchor), a change of the layout that keeps it there (keep, langKeep) and the short flash that
// shows it (flashPair). quiet(): the page scrolls itself. Uses: read-aloud.js's TS (the sentence being read goes first). Used by every file that changes the layout.

// When the language changes the paragraph at the top of the screen stays in place: find it first, change, then scroll to the same paragraph.
// Reading line: the first third of the area below the top bar (above the middle of the screen, where the eye usually is).
// The first visible text block (paragraph, heading, list line, code) that crosses the line or lies below it counts.
const BLOCKS = 'main h1,main h2,article h3,article h4,article h5,article h6,article p,article li,article pre';
function topAnchor() {
  const hb = document.querySelector('header').getBoundingClientRect().bottom;
  const y = hb + (innerHeight - hb) / 3;
  for (const el of document.querySelectorAll(BLOCKS)) {
    if (el.closest('.v:not(.on),.hidden')) continue;
    const r = el.getBoundingClientRect();
    if (!r.height || r.bottom <= y) continue;
    if (el.tagName === 'P' && el.closest('li')) continue;
    const il = el.classList.contains('ilc');
    const p = il ? el.dataset.ilp : el.closest('.v [data-p]')?.dataset.p;
    const a = el.closest('article') || nextArticle(el);
    return { a, p: p ?? null, il, el, top: r.top, line: y, ratio: r.top < y ? (y - r.top) / r.height : 0 };
  }
  return null;
}
function nextArticle(el) {
  let n = el;
  while (n && !(n.tagName === 'ARTICLE' && !n.classList.contains('hidden') && !n.classList.contains('sp-off')))
    n = n.nextElementSibling || n.parentElement?.nextElementSibling;
  return n || null;
}

// Scrolling done by the page itself (language, text size, window size) does not hide the top bar: the user should see the result
let quietUntil = 0;
function quiet() {
  quietUntil = Date.now() + 500;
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
    if (e) {
      const r = e.getBoundingClientRect();
      an = { a: T.a, p: T.p, il: false, el: e, top: r.top, line: r.top, ratio: 0 };
    }
  }
  keep(an || null, change, true);
  if (T && T.p != null) flashPair(T.a, T.p);
}
function keep(anchor, change, noFlash) {
  quiet();
  change();
  if (!anchor) return;
  let t = anchor.el;
  if (anchor.p !== null && anchor.a) {
    t =
      (anchor.il && anchor.a.querySelector('.v.on .ilc[data-ilp="' + anchor.p + '"]')) ||
      anchor.a.querySelector('.v.on [data-p="' + anchor.p + '"]') ||
      anchor.a;
  }
  // If the block overflows the top of the screen keep the ratio of the line being read (the block height changes between languages)
  const r = t.getBoundingClientRect();
  window.scrollBy(0, anchor.ratio ? r.top - (anchor.line - anchor.ratio * r.height) : r.top - anchor.top);
  if (anchor.p !== null && !noFlash) flashPair(anchor.a, anchor.p);
}

// When the window size changes the block being read stays in place: the block found at the last scroll (lastAn) is brought back
let lastAn = null,
  resizing = false;
