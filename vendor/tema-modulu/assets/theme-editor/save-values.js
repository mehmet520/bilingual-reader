// save-values.js - what Save Permanently writes: the values of every profile, the command for a terminal

// the file holds the tokens of every profile: the other profiles are derived from the same page and text (both fixed), as the
// presets were, so that every tool's pairs still pass after the save
function saveValues() {
  var t = E.tokens(),
    o = {};
  Object.keys(SPEC.profiles).forEach(function (pn) {
    if (pn === E.profile) return;
    var E2 = create(cfg.preset, null, { profile: pn, extra: cfg.extra });
    E2.set('text', t.ink);
    E2.lock('text', true);
    if (t.paper !== E2.preset.paper) E2.set('page', t.paper);
    var c2 = E2.changed();
    Object.keys(c2).forEach(function (k) {
      o[k] = c2[k];
    });
  });
  var c = E.changed();
  Object.keys(c).forEach(function (k) {
    o[k] = c[k];
  });
  // a token both profiles derive must pass the pairs of both: where the merged value fails one, the nearest tone that passes all
  var all = Object.assign({}, E.preset, o),
    cons = {};
  Object.keys(SPEC.profiles).forEach(function (pn) {
    pairsOf(SPEC.profiles[pn]).forEach(function (q) {
      (cons[q[0]] = cons[q[0]] || []).push(q);
    });
  });
  Object.keys(o).forEach(function (n) {
    if (n === 'ink' || !cons[n]) return;
    var cs = cons[n]
      .filter(function (q) {
        return all[q[1]];
      })
      .map(function (q) {
        return [all[q[1]], T[q[2]]];
      });
    if (
      cs.some(function (c) {
        return ratio(all[n], c[0]) < c[1];
      })
    ) {
      all[n] = fit(all[n], cs).hex;
      o[n] = all[n];
    }
  });
  Object.keys(o).forEach(function (k) {
    if (FILE.indexOf(k) < 0 || o[k] === E.preset[k]) delete o[k];
  });
  return o;
}
// a path for the shell: in single quotes, a leading ~/ as "$HOME" (a quoted ~ is not expanded)
function qp(f) {
  var q = function (x) {
    return "'" + String(x).replace(/'/g, "'\\''") + "'";
  };
  return /^~\//.test(f) ? '"$HOME"' + q(f.slice(1)) : q(f);
}
// the command changes the file shown in the window: the host's themesFile goes into it (Codex 38)
function sq(x) {
  return /^~?[\w@%+=:,.\/-]+$/.test(String(x)) ? String(x) : qp(x);
} // a safe word as it is, else quoted
function command() {
  return (
    'python3 ' +
    sq(script) +
    ' --theme ' +
    sq(id) +
    ' --values ' +
    b64(JSON.stringify(saveValues())) +
    (cfg.themesFile ? ' --file ' + qp(cfg.themesFile) : '')
  );
} // every part quoted (a path with spaces; Gemini 38)
