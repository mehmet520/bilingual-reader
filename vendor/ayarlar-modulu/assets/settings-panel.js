// settings-panel.js - the settings window of a single-file page (ayarlar-modulu skill). The host declares tabs,
// groups and rows (switch, select, segmented, number, range, colour, text, button, custom element, theme); the module draws the
// ⚙ Settings panel (tabs, grouped boxes, scope notes, ⓘ box, Reset All Settings…, bottom sheet on a phone), keeps the values in
// localStorage (for every page or for this page, per row) and tells the host of every change. The notices, the single-key shortcut
// registry, the dialogs, light dismiss and the display language are the page core's (sayfa-cekirdegi, PageCore): this module owns
// their setting rows (Notices, Single-key shortcuts, Display language) and hands their values to the core. One global: SettingsPanel;
// needs PageCore (its head() brings it). No network. API and embedding: the skill's README.md; the rules:
// arayuz-tasarimi skill, references/ui-template.md (§3 Settings, §4 Reset, §10.8 ⓘ box, §10.10 notices, §10.13 keyboard).
var SettingsPanel = (function () {
  'use strict';
  var VERSION = '2.15.0';
  // @part settings-panel/module.js         what the module shares: the page core, the texts, the theme set's names, the order of the tabs, icons, small helpers
  // @part settings-panel/paint-theme.js    a theme on the page: its attribute, light or dark, the reader's edit of it; also before the first paint

  function create(cfg) {
    // @part settings-panel/setup.js          one panel: the page's keys and its store
    // @part settings-panel/state.js          what the topics share: the registered rows, the panel's elements, what is open; the device
    // @part settings-panel/texts.js          the module's texts and the host's, in the display language
    // @part settings-panel/values.js         the value of a row: read, checked, stored, told to the host
    // @part settings-panel/register.js       tabs, groups and rows as the host and the modules give them
    // @part settings-panel/own-rows.js       the module's own rows: single-key shortcuts, notices, display language, themes
    // @part settings-panel/look.js            the look of the text: size, font, spacing of the lines, width of the column, Arabic script
    // @part settings-panel/themes.js         the theme shown: light, dark or as the device; the presets
    // @part settings-panel/controls.js       the control of each type of row, and the names of the tabs
    // @part settings-panel/draw.js           rows, groups and the panel as HTML
    // @part settings-panel/sync.js           a control follows its value; rows that others hide; explanations on a touch screen
    // @part settings-panel/tabs.js           tabs, the ⓘ box, where the panel stands
    // @part settings-panel/open.js           open, close
    // @part settings-panel/theme-editor.js   ✎: the theme editor in the panel
    // @part settings-panel/input.js          what the reader does in the panel
    // @part settings-panel/dismiss.js        a press outside and Esc
    // @part settings-panel/other-pages.js    another open page of this browser changed a value
    // @part settings-panel/clear-page.js     Clear This File's Browser Data…: what it removes and what it names
    // @part settings-panel/shortcut-list.js  the list of the keyboard shortcuts
    // @part settings-panel/migrate.js        values kept under an older key
    // @part settings-panel/reset.js          Reset All Settings…
    // @part settings-panel/language.js       the display language changes
    // @part settings-panel/notices-keys.js   notices and single keys, handed to the page core
    // @part settings-panel/button.js         the ⚙ button, the panel's element, the start
    // @part settings-panel/api.js            what the host may ask for (README.md)
    return api;
  }

  return {
    create: create,
    paintTheme: paintTheme,
    TEXT: TEXT,
    THEMES: THEMES,
    panels: panels,
    noticeMs: noticeMs,
    icon: icon,
    version: VERSION,
  };
})();
// @part settings-panel/declaration.js  what the page set-up (sayfa-kurulumu-modulu) has to know
