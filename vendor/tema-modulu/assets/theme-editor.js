/* Theme editor module (tema-modulu skill). Dependency-free, no network; inlined into single-file pages.
   Four layers - page, card, box, text - each with a colour and a lock. The colour the reader just changed and every locked colour stay
   fixed; the unlocked ones are derived so that the theme stays harmonious and every pair keeps its contrast target (WCAG 2): text 7.2:1,
   lines and borders 3:1, focus ring 4.5:1. Derivation: OKLCH, hue and chroma of each token kept, only its lightness searched for the
   value nearest to its original relation that meets its targets (the idea of Adobe Leonardo: contrast ratio -> tone). When no text
   colour can reach the target the editor says so, stores nothing and offers the nearest valid tone.
   Presets never change here: edits live in the browser (localStorage). Where the page offers it (permanent), "Save Permanently" hands a
   Terminal command to scripts/apply_theme.py, which writes the values into themes.css. README.md: embedding and API. */
(function (root) {
  'use strict';
  // @part theme-editor/spec.js         the roles and pairs of every profile (strict JSON, read by scripts/apply_theme.py too), the targets, the default themes
  // @part theme-editor/color.js        colour maths: WCAG 2 contrast, OKLab and OKLCH, the nearest tone that meets its targets. Pure
  // @part theme-editor/pairs.js        which colour stands on which, and the contrast of a whole theme. Pure
  // @part theme-editor/engine.js       one theme: four layers with a colour and a lock; what is unlocked is derived. Pure
  // @part theme-editor/tile.js         a theme as a small tile, and the themes read from a style sheet
  // @part theme-editor/texts.js        the interface texts and the names the window has for them
  // @part theme-editor/store.js        the reader's edits in the browser

  // cfg: {el, preset, themeId, lang, storageKey, onChange(tokens|null), onDone() (makes the button Done; the host closes the editor),
  // permanent: {command, file, note} (Save Permanently: window.js; default ThemeEditor.permanent, which theme_head.py sets)}
  function mount(cfg) {
    // @part theme-editor/window.js       the window: its texts, its controls as HTML
    // @part theme-editor/paint.js        the window shows the theme as it stands
    // @part theme-editor/save-values.js  what Save Permanently writes: the values of every profile, the command for a terminal
    // @part theme-editor/save-box.js     the box with that command
    // @part theme-editor/input.js        what the reader does in the window
    return {
      engine: E,
      tokens: E.tokens,
      command: command,
      destroy: function () {
        HS.forEach(function (h) {
          el.removeEventListener(h[0], h[1]);
        });
        HS = [];
        deafen();
        pend = null;
        el.innerHTML = '';
        el.classList.remove('te');
      },
    };
  }

  root.ThemeEditor = {
    DEFAULTS: DEFAULTS,
    SPEC: SPEC,
    PAIRS: PAIRS,
    pairsOf: pairsOf,
    create: create,
    mount: mount,
    swatch: swatch,
    parseThemes: parseThemes,
    measure: measure,
    stored: stored,
    applyStored: applyStored,
    contrast: ratio,
    oklch: lch,
    fit: fit,
    VERSION: '1.8.1',
    version: '1.8.1',
  };
})(typeof window !== 'undefined' ? window : this);
// @part theme-editor/declaration.js  what the page set-up (sayfa-kurulumu-modulu) has to know
