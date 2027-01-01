// one-tab-rings.js - only one tab rings

var heard = false,
  others = PC.tabs('timer:' + K, function (d) {
    d = d || {};
    if (d.q === 'ringer?' && ringer()) others.say({ a: TAB });
    if (d.a) heard = true;
    if (d.gone && st.ringer === d.gone)
      setTimeout(function () {
        if (st.ringer === d.gone) claim(true);
      }, Math.random() * 120);
  });
// force: the tab named as the ringer did not answer (closed without pagehide); else only while no tab is named
function claim(force) {
  if (!st.start || ringer() || (st.ringer && !force)) return;
  st.ringer = TAB;
  saveQuiet();
  planChime();
}
function claimIfAlone() {
  if (!st.start || ringer()) return;
  if (!st.ringer) {
    claim(true);
    return;
  }
  heard = false;
  others.say({ q: 'ringer?' });
  setTimeout(function () {
    if (!heard) claim(true);
  }, 300);
}
// the other tabs hear it (one of them takes over), and the record says it when nothing else wrote it since
// (another tab, a reset elsewhere): the release never overwrites a newer state. Both, because a page that goes away may lose one
// of them (measured: the storage path alone failed in 2 of 5 test runs)
addEventListener('pagehide', function () {
  if (!ringer() || !st.start) return;
  others.say({ gone: TAB });
  var cur = null;
  try {
    cur = localStorage.getItem(K);
  } catch (e) {}
  if (cur === lastRaw) {
    st.ringer = null;
    save();
  }
});
