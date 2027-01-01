// Reset All Settings… and Clear This File's Browser Data…: the keys that go, and everything read again in place. Each topic names its keys (RESETKEYS, the rest are
// rows of the settings module) and takes its part back (RESET, in the order of the files). Uses: storage.js, settings.js (SET calls resetRun).

// ÖNERİ-285: one Reset All Settings… (General) instead of a Restore Defaults per tab; ÖNERİ-280: it and Clear This File's Browser Data…
// apply in place: the keys are removed, every setting is read again (RESET) and applied like a change by hand
function lsKeys() {
  const r = [];
  try {
    for (let i = 0; i < localStorage.length; i++) r.push(localStorage.key(i));
  } catch (e) {}
  return r;
}
function lsDel(ks) {
  ks.forEach((k) => {
    try {
      localStorage.removeItem(k);
    } catch (e) {}
  });
}
// Reset All Settings… (Settings > General) and Clear This File's Browser Data… (⋯ More) are the settings module's: its dialog says what
// goes and what stays, it removes its rows' values (Clear: every key of this file, the FK prefix, and the modules' keys of this page),
// then this page removes its own keys (RESETKEYS) and reads every setting again, applied in place like a change by hand (RESET). The
// keys are removed again afterwards: applying a default stores it (the same value), the store stays as after a fresh start
function resetKeysAll(file) {
  return lsKeys().filter((k) => (file ? k.startsWith(FK('')) : RESETKEYS.some((x) => (x.test ? x.test(k) : x === k))));
}
function resetRun(file) {
  lsDel(resetKeysAll(file));
  RESET.forEach((f) => {
    try {
      f(file);
    } catch (e) {
      console.error(e);
    }
  });
  lsDel(resetKeysAll(file));
}
byId('resetfile').addEventListener('click', () => SET.confirmClearPage());
