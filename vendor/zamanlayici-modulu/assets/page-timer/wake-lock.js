// wake-lock.js - the screen stays on

var wl = null,
  wlAsk = false;
function wantWake() {
  var s = status();
  return !!opt('wake') && (s === 'running' || s === 'ended') && !document.hidden;
}
function wake() {
  if (!navigator.wakeLock) return;
  if (wantWake() && !wl && !wlAsk) {
    wlAsk = true;
    navigator.wakeLock
      .request('screen')
      .then(function (l) {
        wlAsk = false;
        wl = l;
        l.addEventListener('release', function () {
          if (wl === l) wl = null;
        });
        if (!wantWake()) wake();
      })
      .catch(function () {
        wlAsk = false;
      });
  } else if (!wantWake() && wl) {
    var l = wl;
    wl = null;
    l.release().catch(function () {});
  }
}
