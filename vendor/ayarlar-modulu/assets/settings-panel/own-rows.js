// own-rows.js - the module's own rows: single-key shortcuts, notices, display language, themes

// the module's own rows: Single-key shortcuts and Notices in General, Display language in Languages, themes in Appearance
// Single-key shortcuts: the switch of the page core's shortcut registry. The row comes with cfg.shortcuts, or by itself as soon as
// a module registers a single key (a key without a switch the reader can reach would break WCAG 2.1.4, Codex 29); shortcuts:
// false keeps it out (and then no single key runs)
function keysRow() {
  if (cfg.shortcuts === false) {
    PC.keys.setEnabled(false);
    return;
  } // no switch the reader could reach: no single key runs (Gemini 26)
  if (byKey.keys) return;
  row({
    key: 'keys',
    type: 'switch',
    group: 'general:module',
    default: true,
    label: function () {
      return mt('Single-key shortcuts');
    },
    tip: function () {
      return mt("Lets you run the page's commands with one key, without ⌘ or Ctrl");
    },
    hint: function () {
      return mt('Turn off if you use voice control or a screen reader: a single letter could set off a command.');
    },
  });
  PC.keys.setEnabled(get('keys') !== false);
  on('keys', function (v) {
    PC.keys.setEnabled(v !== false);
  });
  if (cfg.shortcutsList !== false)
    PC.keys.add(
      '?',
      function () {
        showShortcuts();
      },
      {
        id: 'shortcutList',
        label: function () {
          return mt('Keyboard Shortcuts');
        },
        owner: 'ayarlar-modulu',
      }
    );
}
if (cfg.shortcuts) keysRow();
PC.keys.onChange(function () {
  if (PC.keys.count()) keysRow();
});
if (PC.keys.count()) keysRow();
if (cfg.notices !== false)
  row({
    key: 'notices',
    type: 'segmented',
    group: 'general:module',
    default: 'standard',
    wrap: true,
    label: function () {
      return mt('Notices');
    },
    tip: function () {
      return mt(
        "Decides how long the short notices at the bottom stay, so that you have time to read them; the standard time grows with the notice's length, up to 10 seconds; a longer notice stays until you close it."
      );
    },
    options: function () {
      return [
        ['standard', mt('Standard')],
        ['longer', mt('Longer')],
        ['closed', mt('Until Closed')],
      ];
    },
  });
var gm = find(groups, 'general:module');
if (gm) gm.pos = 1;
if (byKey.notices) {
  PC.setNoticeMode(get('notices'));
  on('notices', function (v) {
    PC.setNoticeMode(v);
  });
}
if (cfg.displayLanguage) {
  group({ id: 'languages:module', tab: 'languages', pos: -1 });
  row({
    key: 'uiLang',
    type: 'select',
    group: 'languages:module',
    default: LANGDEF,
    label: function () {
      return mt('Display language');
    },
    tip: function () {
      return mt('Sets the language of menus, buttons and messages');
    },
    options: function () {
      return [
        ['auto', mt('Browser Language')],
        ['page', mt('Page Language')],
        ['en', 'English'],
        ['de', 'Deutsch'],
        ['tr', 'Türkçe'],
      ];
    },
  });
}
if (cfg.themes) {
  var TC = typeof cfg.themes === 'object' ? cfg.themes : {};
  group({ id: 'appearance:module', tab: 'appearance', pos: -1 });
  row({
    key: 'theme',
    type: 'theme',
    group: 'appearance:module',
    editor: TC.editor !== false,
    attr: TC.attr,
    editKey: TC.editKey,
    editorOptions: TC.editorOptions,
    swatch: TC.swatch,
    default: { mode: TC.mode || 'system', light: TC.light || 'ivory', dark: TC.dark || 'night' },
  });
}
