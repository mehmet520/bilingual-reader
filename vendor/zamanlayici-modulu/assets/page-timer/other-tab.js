// other-tab.js - another tab changed the timer

function adopt(o, raw) {
  var was = chimeKey();
  st = o;
  lastRaw = raw || JSON.stringify(o);
  if (chimeKey() !== was) endShown = null;
  if (status() !== 'ended') {
    closeEnd();
    title(false);
    endShown = null;
  }
  if (!ringer()) unchime();
  schedule();
  draw(true);
  if (st.start && !st.ringer)
    setTimeout(function () {
      claim(false);
    }, Math.random() * 120);
}
PC.onStored(function (e) {
  if (e && e.key !== K && e.key !== null) return;
  var raw = null;
  try {
    raw = e ? (e.key === null ? null : e.newValue) : localStorage.getItem(K);
  } catch (x) {
    return;
  }
  if (raw === lastRaw) return;
  if (raw == null) return clearAll();
  var o = parse(raw);
  if (o) adopt(o, raw);
});
