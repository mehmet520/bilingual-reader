// declaration.js - what the page set-up (sayfa-kurulumu-modulu) has to know; without it nothing of this runs

PageCore.module({
  id: 'reading',
  owner: 'okuma-duzeni-modulu',
  texts: ReadingView.TEXT,
  uses: ['settings'],
  make(page, options) {
    if (page.mode === 'paper') return null; // every section prints, which of them the print module says
    const RV = ReadingView.create({
      ...page.base,
      // the elements the tool names (its option sections); without them the page has one section and neither views nor links
      sections: () =>
        page
          .sectionList()
          .filter((x) => x.whole)
          .map((x) => ({ id: x.id, el: x.el })),
      busy: page.bar.inUse,
      start: false,
      ...options,
    });
    // a section Single Page hides is a hidden place like any other: Find looks in it, the contents and a note's link open it
    page.reveal.add('.rv-off', (section) => RV.show(section, { scroll: false }));
    page.on('text', RV.refresh);
    RV.on('marks', () => page.tell('marks'));
    RV.on('section', () => page.tell('section'));
    // the place read last, once every module has laid its part of the page out
    if (options.start !== false) page.on('ready', RV.start);
    return RV;
  },
  provides: {
    reading: (RV) => ({
      current: () => RV.current(),
      isRead: RV.isRead,
      single: () => RV.view() === 'single',
    }),
  },
  keyGroup: 'reading',
  how: [
    {
      text: 'Single Page in Settings > Appearance shows one section at a time; the links at its end, {key:next} and {key:previous} go to the next and the previous one.',
      when: (RV) => RV.sections().length > 1,
    },
    'The page opens where you stopped reading; Mark as Read at the end of a section puts ✓ into the contents.',
  ],
});
