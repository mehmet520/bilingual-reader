// declaration.js - what the page set-up (sayfa-kurulumu-modulu) has to know; without it nothing of this runs

PageCore.module({
  id: 'settings',
  owner: 'ayarlar-modulu',
  texts: SettingsPanel.TEXT,
  early: true, // made in <head>: the theme and the text size stand before the page is drawn
  make(page, options) {
    const paper = page.mode === 'paper'; // every setting has its default, the language is the page's
    const SP = SettingsPanel.create({
      ...page.base,
      button: page.bar.button({ order: 30 }),
      displayLanguage: !paper,
      themes: !paper,
      shortcuts: paper ? false : undefined,
      look: page.look,
      // the text has another size or font now: who measured it looks again
      onLook: () => page.tell('text'),
      showShortcuts: () => keys.show(),
      onReset: () => page.tell('reset'),
      ...options,
    });
    const keys = page.view({
      id: 'keys',
      title: () => SP.text('Keyboard Shortcuts'),
      render: (el) => SP.shortcutsList(el, page.keyList),
      menu: { place: 'help', order: 10, key: 'shortcutList' },
    });
    page.menu.add({
      id: 'clear',
      place: 'data',
      label: () => SP.text("Clear This File's Browser Data…"),
      run: SP.confirmClearPage,
    });
    return SP;
  },
  provides: { settings: (SP) => SP },
  keyGroup: 'page',
  how: [
    {
      en: 'Settings are kept in this browser; a note under a group says what is kept for this page only.',
      tr: 'Ayarlar bu tarayıcıda saklanır; yalnız bu sayfa için saklananı grubun altındaki not söyler.',
      de: 'Einstellungen bleiben in diesem Browser; was nur für diese Seite gilt, sagt eine Notiz unter der Gruppe.',
    },
  ],
});
