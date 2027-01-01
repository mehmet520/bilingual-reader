// window.js - the window: its texts, its controls as HTML

var el = cfg.el,
  L = strings(cfg.lang || 'en'),
  key = cfg.storageKey || 'theme-editor.edits',
  id = cfg.themeId || DEFAULTS[cfg.dark ? 'dark' : 'light'];
var file = cfg.themesFile || '~/.agent-skills/tema-modulu/assets/themes.css';
var script = cfg.script || '~/.agent-skills/tema-modulu/scripts/apply_theme.py';
var E = create(cfg.preset, readStore(key)[id], { profile: cfg.profile, extra: cfg.extra, extraInk: cfg.extraInk }),
  uid = 'te' + Math.random().toString(36).slice(2, 7);
var RD = E.profile === 'reader',
  LY = LAYERS.filter(function (k) {
    return k !== 'box' || E.spec.box.length;
  });
var L0 = L;
L = Object.assign({}, L0, { layers: Object.assign({}, L0.layers) });
if (RD) {
  L.cCard = L0.cPanel;
  L.card = L0.panel;
  L.cardSub = L0.panelSub;
  L.gap = L0.gapPanel;
  L.gapTip = L0.gapPanelTip;
  L.gapLocked = L0.gapLockedPanel;
  L.layers.card = L0.panel;
}
// tokens of the theme file: only these go into the Save Permanently command (a tool's own colours stay in the browser edit)
var FILE = cfg.fileTokens || Object.keys(cfg.preset);
var nf = function (r, d) {
  return (Math.floor(r * Math.pow(10, d || 1)) / Math.pow(10, d || 1)).toLocaleString(cfg.lang || 'en', {
    minimumFractionDigits: d || 1,
    maximumFractionDigits: d || 1,
  });
};
var names = function (k) {
  if (RD && k === 'card') k = 'panel';
  return ['tr', 'en', 'de']
    .map(function (l) {
      return tx(KEYS[k], l);
    })
    .join(' · ');
};
el.classList.add('te');
el.innerHTML =
  '<div class="te-rows">' +
  LY.map(function (k) {
    return (
      '<div class="te-row"><label for="' +
      uid +
      '-c-' +
      k +
      '" title="' +
      esc(names(k)) +
      '">' +
      L[k] +
      '<span class="te-sub">' +
      L[k + 'Sub'] +
      '</span></label>' +
      '<input type="color" id="' +
      uid +
      '-c-' +
      k +
      '" data-k="' +
      k +
      '"><input class="te-hex" id="' +
      uid +
      '-h-' +
      k +
      '" data-k="' +
      k +
      '" aria-label="' +
      esc(L[k] + ' (' + L.hex + ')') +
      '" spellcheck="false" maxlength="7">' +
      '<button type="button" class="te-lock" data-k="' +
      k +
      '" aria-pressed="false" aria-label="' +
      esc(L[k] + ': ' + L.lock) +
      '"></button></div>'
    );
  }).join('') +
  '</div>' +
  (E.spec.semantic.length
    ? '<div class="te-opt" title="' +
      esc(L.semTip) +
      '"><span id="' +
      uid +
      '-sem-l">' +
      L.sem +
      '</span><span class="te-seg" role="radiogroup" aria-labelledby="' +
      uid +
      '-sem-l">' +
      '<button type="button" role="radio" data-sem="keep">' +
      L.keep +
      '</button><button type="button" role="radio" data-sem="follow">' +
      L.follow +
      '</button></span></div>'
    : '') +
  '<div class="te-opt te-gap" title="' +
  esc(L.gapTip) +
  '"><label for="' +
  uid +
  '-gap">' +
  L.gap +
  '</label><span class="te-gapctl"><input type="range" id="' +
  uid +
  '-gap" min="0" max="15" step="0.5"><output class="te-gapv" for="' +
  uid +
  '-gap"></output></span>' +
  '<p class="te-hint te-gaphint" hidden>' +
  L.gapLocked +
  '</p></div>' +
  '<h3 class="te-h">' +
  L.cTitle +
  '</h3><ul class="te-cr" aria-live="polite"></ul><div class="te-note"></div>' +
  '<div class="te-foot"><button type="button" class="te-btn te-reset" title="' +
  esc(L.resetTip) +
  '">' +
  L.reset +
  '</button><button type="button" class="te-btn te-pri te-save" title="' +
  esc(L.saveTip) +
  '">' +
  L.save +
  '</button></div>' +
  '<p class="te-hint te-stored" hidden>' +
  L.stored +
  '</p><div class="te-savebox" role="region" aria-label="' +
  esc(L.save) +
  '" hidden></div>';
var q = function (s) {
    return el.querySelector(s);
  },
  qa = function (s) {
    return [].slice.call(el.querySelectorAll(s));
  };
var kept = true; // whether the last edit reached the storage (full or blocked: the line under the buttons says so)
function persist() {
  var o = readStore(key),
    st = E.state(),
    ch = E.changed();
  if (st.problem) return;
  if (Object.keys(ch).length)
    o[id] = {
      seeds: st.seeds,
      locks: st.locks,
      gap: st.gap,
      semantic: st.semantic,
      boxTouched: st.boxTouched,
      t: E.tokens(),
    };
  else delete o[id];
  kept = writeStore(key, o);
}
