// clear-data.js - Clear This File's Browser Data…

function clearAll() {
  if (backNote) backNote.close('replaced');
  closeEnd();
  title(false);
  unchime();
  var m = st.mode;
  st = fresh(m);
  endShown = null;
  lastRaw = null;
  schedule();
  draw(true);
}
PC.onClear(function (info) {
  if (info && info.keys && info.keys.indexOf(K) < 0) return;
  clearAll();
  emit('clear');
});
if (SP && SP.pageData)
  SP.pageData({
    keys: [K],
    label: function () {
      var s = status();
      return s === 'running'
        ? mt('A running timer')
        : s === 'paused'
          ? mt('A paused timer')
          : s === 'ended'
            ? mt('A timer whose time is up')
            : mt("The timer's last duration");
    },
  });
