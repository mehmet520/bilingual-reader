// themes.js - the theme shown: light, dark or as the device; the presets

function presets() {
  if (PRESETS === null) {
    var s = document.getElementById('te-themes');
    PRESETS = s && window.ThemeEditor ? window.ThemeEditor.parseThemes(s.textContent) : false;
  }
  return PRESETS;
}
function themeRow() {
  for (var i = 0; i < rows.length; i++) if (rows[i].type === 'theme') return rows[i];
  return null;
}
function themeKey(r) {
  return r.editKey || P + '.themes';
}
function darkNow(v) {
  return v.mode === 'dark' || (v.mode === 'system' && !!(mq && mq.matches));
}
// the device turns dark or light. For the paper the browser says "light" too, after 'beforeprint', where the print module has set its light theme: that one stays (the reader's own
// Dark came back over it and was printed). Without a print module System goes light with the device. After printing the theme is the reader's again
function followDevice(r) {
  var printing = false,
    go = function () {
      applyTheme();
      if (built) syncRow(r);
    };
  mq.addEventListener('change', function () {
    if (!printing || (get(r.key).mode === 'system' && root.getAttribute('data-appearance') !== 'light')) go();
  });
  addEventListener('beforeprint', function () {
    printing = true;
  });
  addEventListener('afterprint', function () {
    printing = false;
    setTimeout(go, 0);
  }); // after the print module has put its own back
}
function applyTheme() {
  var r = themeRow();
  if (!r) return;
  var v = get(r.key),
    dk = darkNow(v),
    id = dk ? v.dark : v.light;
  knownThemes = store.get(themeKey(r));
  setTheme(id, dk, r.attr, themeKey(r));
  if (!presets()) root.style.colorScheme = dk ? 'dark' : 'light';
}
