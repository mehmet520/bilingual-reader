// declaration.js - what the page set-up (sayfa-kurulumu-modulu) has to know; without it nothing of this runs

PageCore.module({
  id: 'contents',
  owner: 'icindekiler-modulu',
  texts: ContentsPanel.TEXT,
  uses: ['settings', 'find'],
  make(page, options) {
    const CP = ContentsPanel.create({
      ...page.base,
      button: page.bar.button({ side: 'left' }),
      keyC: page.mode === 'paper' ? false : undefined,
      count: (id) => (page.get('find') ? page.get('find').count(id) : 0),
      countLabel: { en: '{n} found', tr: '{n} bulundu', de: '{n} gefunden' },
      // a part that is hidden is opened first; the panel then scrolls to it itself
      onNavigate: (id) => {
        page.reveal(id, { scroll: false });
        return false;
      },
      ...options,
    });
    page.on('text', CP.refresh);
    return CP;
  },
  provides: {
    views: (CP) => ({ add: CP.addView, show: CP.show }),
  },
  keyGroup: 'reading',
  how: [
    '☰ opens the contents; 📌 Keep Sidebar Open holds them beside the text. ↩ Back returns to where you were before a link.',
  ],
});
