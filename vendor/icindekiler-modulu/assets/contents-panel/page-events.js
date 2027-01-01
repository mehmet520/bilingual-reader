// page-events.js - scrolling, the window's size, the page's headings

var raf = 0;
addEventListener(
  'scroll',
  function () {
    if (!state || raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      mark(false);
      place();
    });
  },
  { passive: true }
);
var lastN = null;
function fit() {
  // after a resize, and by the host when the text needs more or less room than before (a second column came or went)
  if (!el) return;
  var n = isNarrow(),
    cross = lastN !== null && lastN !== n;
  lastN = n;
  if (cross) {
    // a narrow window has no kept panel; back to wide, the remembered choice comes back
    if (n && state === 'kept') setState('');
    else if (!n && !state && keepPref() && openPref()) setState('kept', false);
    else if (state) render();
  }
  if (state) {
    place();
    modal(state === 'peek' && innerWidth < PHONE);
  }
}
addEventListener('resize', fit);
if (SP && SP.on)
  SP.on('contentsKeep', function (v) {
    if (!selfSet) {
      if (v && !state && !isNarrow()) {
        openSet(true);
        setState('kept', false);
      } else if (!v && state === 'kept') setState('');
    }
  });
PC.onLang(function () {
  relabel();
});
function relabel() {
  if (state) render();
  label();
  splitLabel();
  if (chip) chipLabel();
} // every text the module has on the page
