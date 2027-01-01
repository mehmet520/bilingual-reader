// The top bar's own part: the file name in at most two lines, and the page laid out again when the window changes. That it moves away while reading, the progress
// line and the place kept are the reading view module's (reading-view.js). Uses: two-languages.js.

// The file name is not shortened: first one line at the interface size (--ui-fs, 13 px), if it does not fit two lines 13 -> 12 px
// (9 pt), if it still does not fit as many lines as needed at 12 px; with several lines the bar's top/bottom padding shrinks.
function fitTitle() {
  const t = document.querySelector('header strong'),
    h = t.closest('header');
  const lines = () => Math.round(t.getBoundingClientRect().height / (parseFloat(getComputedStyle(t).fontSize) * 1.2));
  const fits = (px, n) => {
    t.style.fontSize = px + 'px';
    t.style.whiteSpace = n === 1 ? 'nowrap' : 'normal';
    return n === 1 ? t.scrollWidth <= t.clientWidth : lines() <= n;
  };
  const f = parseFloat(getComputedStyle(root).getPropertyValue('--ui-fs')) || 13;
  let ok = fits(f, 1);
  if (!ok) ok = [f, 12].some((px) => fits(px, 2));
  if (!ok) fits(12, 99);
  h.classList.toggle('multi', t.style.whiteSpace !== 'nowrap' && lines() > 1);
}
fitTitle();
// another width: the title and the two columns are laid out again, the line being read stays (PC.places.keep)
let resizing = false;
addEventListener('resize', () => {
  if (resizing) return;
  resizing = true;
  requestAnimationFrame(() => {
    resizing = false;
    PC.places.keep(() => {
      fitTitle();
      layoutBody();
      document.querySelectorAll('article').forEach(sideOf);
    });
  });
});
// a button of the bar that was clicked gives the focus up: Space and Enter belong to the page again
document.querySelector('header').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b && e.detail) b.blur();
});
