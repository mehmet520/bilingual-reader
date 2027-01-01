// reset.js - Reset All Settings…

// Reset All Settings… (§4): every setting back to its default; what the reader made (rows with keep, theme edits, the host's
// own data) stays. A confirmation names what stays; the page is not reloaded.
function confirmReset() {
  dialog(
    mt('Reset all settings?'),
    '<p>' +
      esc(mt('Every setting on every tab goes back to its default. What you made yourself stays.')) +
      '</p>' +
      (cfg.resetNote ? '<p>' + esc(ht(cfg.resetNote)) + '</p>' : ''),
    [
      ['cancel', mt('Cancel')],
      ['reset', mt('Reset All Settings'), 'pc-danger'],
    ],
    function (v) {
      if (v === 'reset') reset();
      var rb = el && el.querySelector('.spm-reset');
      if (rb) rb.focus();
    }
  );
}
function reset() {
  var before = values();
  rows.forEach(function (r) {
    if (stores(r) && !r.keep) store.remove(skey(r));
  });
  tabs.forEach(function (t) {
    (t.resetKeys || []).forEach(function (k) {
      store.remove(k);
    });
  });
  (cfg.resetKeys || []).forEach(function (k) {
    store.remove(k);
  });
  applyTheme();
  tabs.forEach(function (t) {
    if (t.onReset)
      try {
        t.onReset(api);
      } catch (e) {
        console.error(e);
      }
  });
  if (cfg.onReset)
    try {
      cfg.onReset(api);
    } catch (e) {
      console.error(e);
    }
  if (built) render();
  rows.forEach(function (r) {
    if (stores(r) && !same(before[r.key], get(r.key))) emit(r.key, get(r.key), 'reset', before[r.key]);
  });
  notify(mt('All settings are back to their defaults.'));
  return api;
}
