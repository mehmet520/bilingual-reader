// declaration.js - what the page set-up (sayfa-kurulumu-modulu) has to know; without it nothing of this runs

PageCore.module({
  id: 'contents',
  owner: 'icindekiler-modulu',
  texts: ContentsPanel.TEXT,
  uses: ['settings', 'find', 'reading'],
  make(page, options) {
    // ✓ at the sections the reader has marked; a row is a heading, a section the element around it
    const isRead = (id) => {
      const s = page.service('reading') && page.sectionList().find((x) => x.whole && x.heading.id === id);
      return !!s && page.service('reading').isRead(s.id);
    };
    const CP = ContentsPanel.create({
      ...page.base,
      button: page.bar.button({ side: 'left' }),
      keyC: page.mode === 'paper' ? false : undefined,
      count: (id) => (page.get('find') ? page.get('find').count(id) : 0),
      read: isRead,
      countLabel: { en: '{n} found', tr: '{n} bulundu', de: '{n} gefunden' },
      // a part that is hidden is opened first; the panel then scrolls to it itself
      onNavigate: (id) => {
        page.reveal(id, { scroll: false });
        return false;
      },
      ...options,
    });
    page.on('text', CP.refresh);
    page.on('marks', CP.refresh);
    page.on('section', CP.marks);
    return CP;
  },
  provides: {
    views: (CP) => ({ add: CP.addView, show: CP.show, over: () => CP.state() === 'peek' }),
  },
  keyGroup: 'reading',
  how: [
    '☰ opens the contents; 📌 Keep Sidebar Open holds them beside the text. ↩ Back returns to where you were before a link.',
  ],
});
