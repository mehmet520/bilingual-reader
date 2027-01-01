// declaration.js - what the page set-up (sayfa-kurulumu-modulu) has to know; without it nothing of this runs

PageCore.module({
  id: 'print',
  owner: 'yazdirma-modulu',
  texts: PagePrint.TEXT,
  uses: ['settings', 'reading'],
  make(page, options) {
    const PR = PagePrint.create({
      ...page.base,
      keyP: page.mode !== 'paper',
      // the hidden places of the tool and of the modules; they may be named after this module was made
      expand: page.reveal.places,
      // the normal text size, as the window says; the module puts the page's own back
      before: () => page.base.settings && page.base.settings.printLook(),
      range: {
        sections: () =>
          page.sectionList().map((x) => ({
            id: x.id,
            label: x.label,
            parent: x.parent,
            ...(x.whole ? { elements: x.el } : { from: x.heading }),
          })),
        // one section at a time on the screen: that one, until the reader chooses
        default: () => (page.service('reading') && page.service('reading').single() ? 'this' : 'all'),
        current: () => page.sectionAt(page.here()),
      },
      ...options,
    });
    page.menu.add({
      id: 'print',
      place: 'document',
      label: PR.label,
      title: () =>
        PR.text('Chooses what goes into print, then opens the browser’s print window ({k})', {
          k: PageCore.combo('mod', 'P'),
        }),
      shortcut: PageCore.combo('mod', 'P'),
      run: PR.open,
    });
    return PR;
  },
  provides: {
    print: (PR) => ({ part: PR.part, slot: PR.slot }),
  },
  keyGroup: 'reading',
  how: [
    'Print… opens what is closed on the page and prints in the light theme; before that you choose the sections and the parts.',
  ],
});
