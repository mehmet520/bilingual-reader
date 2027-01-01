// tick.js - the display, second by second

// the second-by-second display: aligned to the next whole second, only while the page is visible and something shows it
function tick() {
  if (tickT) {
    clearTimeout(tickT);
    tickT = 0;
  }
  if (!built || document.hidden || !started() || (!isOpen() && chip.hidden)) {
    draw();
    return;
  }
  draw();
  if (!st.start) return;
  // the next whole second of what is shown: the time left rounds up, overtime and a stopwatch round down
  var e = elapsed(),
    r = st.dur * 1000 - e,
    d = counts() ? (r > 0 ? r % 1000 || 1000 : 1000 - (-r % 1000)) : 1000 - (e % 1000);
  tickT = setTimeout(
    function () {
      tickT = 0;
      tick();
    },
    Math.max(20, Math.round(d) + 5)
  );
}
document.addEventListener('visibilitychange', function () {
  if (document.hidden) {
    tick();
    wake();
    return;
  }
  // the page is shown again: drawn at once; an end that came while it was hidden (or a throttled timer) is caught up now
  check();
});
