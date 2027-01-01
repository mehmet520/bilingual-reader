// other-pages.js - another open page of this browser changed a value

// other pages of this browser: a changed setting of this tool follows at once; without an event (Safari, a page opened from a file) when the reader comes back
PC.onStored(function (e) {
  if (!e) return lookAgain();
  if (e.key !== null && String(e.key).indexOf(P) !== 0) return;
  var r0 = themeRow();
  if (r0 && e.key === themeKey(r0)) return themesChanged(r0);
  rows.forEach(function (r) {
    if (!stores(r)) return;
    var k = skey(r);
    if (e.key === null || e.key === k) changed(r, e.key === k ? safeParse(e.oldValue, r) : undefined, 'storage');
  });
});
function themesChanged(r) {
  applyTheme();
  paintN++;
  syncRow(r);
}
function lookAgain() {
  var r0 = themeRow();
  if (r0 && knownThemes !== undefined && store.get(themeKey(r0)) !== knownThemes) themesChanged(r0);
  rows.forEach(function (r) {
    if (!stores(r) || !(r.key in known)) return;
    var was = known[r.key];
    if (store.get(skey(r)) !== was) changed(r, safeParse(was, r), 'storage');
  });
}
function safeParse(s, r) {
  if (s == null) return clone(dflt(r));
  try {
    var v = fromStore(r, s);
    return valid(r, v) ? v : clone(dflt(r));
  } catch (er) {
    return clone(dflt(r));
  }
}
