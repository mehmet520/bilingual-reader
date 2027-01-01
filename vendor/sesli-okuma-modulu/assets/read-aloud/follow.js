// follow.js - the page follows the reading

// Following: a sentence out of sight comes to the reading line. The reader's own scrolling stops it, and brings it back once the sentence is in sight again
let quiet = 0,
  touched = 0;
function follow(x) {
  const r = rectOf(x),
    t = topEdge() + 8,
    z = bottomEdge() - 8;
  if (!r || (r.height < z - t ? r.top >= t && r.bottom <= z : r.bottom > t + 40 && r.top < z - 40)) return;
  quiet = Date.now() + 900;
  emit('scroll', { ms: 900 }); // before its own scrolling: a tool whose bar hides on scrolling holds it
  PC.places.ownScroll(900);
  window.scrollBy({ top: r.top - (t + (z - t) / 3), behavior: calm() ? 'auto' : 'smooth' });
}
const PANEL =
  '.ra-bar, .ra-speed, .spm-panel, .cpm-panel, .ptm-panel, [role=dialog], [role=menu], dialog, header, select, input, textarea';
const outside = (e) => !(e.target && e.target.closest && e.target.closest(PANEL));
function scrolled() {
  const x = cur();
  if (S.st === 'idle' || !x || !x.range) return;
  const v = visible(x),
    f = S.follow;
  if (f) S.follow = false;
  else if (v && !S.was) S.follow = true;
  S.was = v;
  if (f !== S.follow) ui();
}
['pointerdown', 'touchstart', 'keydown'].forEach((t) =>
  addEventListener(
    t,
    (e) => {
      if (outside(e)) touched = Date.now();
    },
    { capture: true, passive: true }
  )
);
['wheel', 'touchmove'].forEach((t) =>
  addEventListener(
    t,
    (e) => {
      if (e.ctrlKey || !outside(e)) return;
      touched = Date.now();
      scrolled();
    },
    { passive: true }
  )
);
addEventListener(
  'scroll',
  () => {
    if (Date.now() >= quiet && Date.now() - touched < 1500) scrolled();
  },
  { passive: true }
);
