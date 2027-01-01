// window.js - the window: its texts, its controls as HTML

var el = cfg.el,
  L = strings(cfg.lang || 'en'),
  key = cfg.storageKey || 'theme-editor.edits',
  id = cfg.themeId || DEFAULTS[cfg.dark ? 'dark' : 'light'];
// Save Permanently, only where the command works: {command: what runs apply_theme.py, file, note}, from the host or for the whole page (theme_head.py). Without it the
// main button is Done (cfg.onDone): the colours are kept as they are changed
var PERM = cfg.permanent || root.ThemeEditor.permanent || null;
var ENG = { profile: cfg.profile, extra: cfg.extra, extraInk: cfg.extraInk };
var E = create(cfg.preset, readStore(key)[id], ENG),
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
  '</button>' +
  (PERM
    ? '<button type="button" class="te-btn te-pri te-save" title="' + esc(L.saveTip) + '">' + L.save + '</button>'
    : cfg.onDone
      ? '<button type="button" class="te-btn te-pri te-done">' + L.done + '</button>'
      : '') +
  '</div>' +
  '<p class="te-hint te-stored" hidden>' +
  L.stored +
  '</p>' +
  (PERM ? '<div class="te-savebox" role="region" aria-label="' + esc(L.save) + '" hidden></div>' : '');
var q = function (s) {
    return el.querySelector(s);
  },
  qa = function (s) {
    return [].slice.call(el.querySelectorAll(s));
  };
var kept = true; // whether the last edit reached the storage (full or blocked: the line under the buttons says so)
// the edit as it is stored, undefined while the theme is the preset
function editOf(E) {
  var st = E.state();
  return Object.keys(E.changed()).length
    ? {
        seeds: st.seeds,
        locks: st.locks,
        gap: st.gap,
        semantic: st.semantic,
        boxTouched: st.boxTouched,
        t: E.tokens(),
      }
    : undefined;
}
function persist() {
  if (E.state().problem) return;
  var o = readStore(key),
    e = editOf(E);
  if (e) o[id] = e;
  else delete o[id];
  known = textOf(e);
  kept = writeStore(key, o);
}

// The same theme may be open in another tab. What the reader does here is one change of the theme as it is stored now, never the whole theme as this window had it:
// the window takes a new state as soon as it hears of it and looks again before each change
var known = textOf(readStore(key)[id]), // the stored edit this window shows
  acts = []; // {name, f(engine), from: the stored edit it was made on}: the changes made here, the newest last
function textOf(e) {
  return e ? JSON.stringify(e) : '';
}
function fresh() {
  var e = readStore(key)[id];
  if (textOf(e) === known) return false;
  known = textOf(e);
  E.load(e);
  return true;
}
function act(name, f) {
  fresh();
  var last = acts[acts.length - 1];
  // dragging in the colour picker is one change
  if (last && last.name === name) last.f = f;
  else acts.push({ name: name, f: f, from: known });
  if (acts.length > 40) acts.shift();
  f(E);
  paint();
}
// both tabs changed the theme in the same moment: the changes made here since then, once more, on the other tab's edit
function joined(mine, was, theirs) {
  var i = acts.length - 1;
  while (i >= 0 && acts[i].from !== textOf(was)) i--;
  while (i > 0 && acts[i - 1].from === textOf(was)) i--;
  if (i < 0) return mine;
  var X = create(cfg.preset, theirs, ENG);
  acts.slice(i).forEach(function (a) {
    a.f(X);
  });
  return X.state().problem ? mine : editOf(X);
}
function heard() {
  if (fresh()) paint(true);
}
var record = recordOf(key);
if (record) {
  record.join[id] = joined;
  record.heard.push(heard);
}
function deafen() {
  if (!record) return;
  if (record.join[id] === joined) delete record.join[id];
  record.heard = record.heard.filter(function (f) {
    return f !== heard;
  });
}
