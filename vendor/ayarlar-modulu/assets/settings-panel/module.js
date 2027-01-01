// module.js - what the module shares: the page core, the texts, the theme set's names, the order of the tabs, icons, small helpers

var PC = window.PageCore;
var TEXT = []; // [[en, tr, de]] (settings-panel-text.json, pushed by head() or the host)
// the shared theme set (tema-modulu): the ids of each appearance, in the set's order
var THEMES = window.PageCore.THEMES; // the theme set's ids: the core's one list (ÖNERİ-523)
var THEME_NAMES = {
  original: 'Original',
  ivory: 'Ivory',
  paper: 'Paper',
  sepia: 'Sepia',
  parchment: 'Parchment',
  green: 'Green',
  fresh: 'Fresh',
  blue: 'Blue',
  night: 'Night',
  quiet: 'Quiet',
  gray: 'Gray',
  slate: 'Slate',
  calm: 'Calm',
  focus: 'Focus',
  ocean: 'Ocean',
  forest: 'Forest',
};
// the common tabs keep their place and name in every tool (ui-template.md §3): General, Appearance, the tool's tabs, Languages, Advanced
var STD = { general: 0, appearance: 1, languages: 3, advanced: 4 };
var STD_LABEL = { general: 'General', appearance: 'Appearance', languages: 'Languages', advanced: 'Advanced' };
var ICONS = {
  close: '<path d="M4 4l8 8M12 4l-8 8"/>',
  minus: '<path d="M3.5 8h9"/>',
  plus: '<path d="M3.5 8h9M8 3.5v9"/>',
  info: '<circle cx="8" cy="8" r="6.5"/><path d="M8 7.2v4.2"/><path d="M8 4.6v.2" stroke-width="2"/>',
  reset: '<path d="M3.6 8.6A4.5 4.5 0 1 0 5 4.6"/><path d="M4.6 1.9v2.9h2.9"/>',
  pencil: '<path d="M10.4 2.6l3 3-7.9 7.9H2.5v-3z"/><path d="M8.9 4.1l3 3"/>',
  gear: '<circle cx="8" cy="8" r="2.1"/><path d="M8 1.6v1.8M8 12.6v1.8M1.6 8h1.8M12.6 8h1.8M3.5 3.5l1.3 1.3M11.2 11.2l1.3 1.3M3.5 12.5l1.3-1.3M11.2 4.8l1.3-1.3"/><circle cx="8" cy="8" r="4.4"/>',
};
function icon(n) {
  return (
    '<svg class="spm-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor"' +
    ' stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
    (ICONS[n] || '') +
    '</svg>'
  );
}
var N = 0;
// one panel at a time (ui-template.md §10.9): the page core's register (SettingsPanel.panels stays as its other name)
var panels = PC.panels;

// ---- small helpers
var esc = PC.esc,
  norm = PC.norm; // the page core's (no copies; Gemini 34)
function browserLang() {
  return norm(navigator.language || 'en');
}
function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}
function clone(v) {
  return v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
}
var noticeMs = PC.noticeMs;
