// declaration.js - what the page set-up (sayfa-kurulumu-modulu) has to know; without it nothing of this runs

PageCore.module({
  id: 'find',
  owner: 'bul-modulu',
  texts: PageFind.TEXT,
  uses: ['settings', 'contents'],
  // on paper there is nothing to look for
  make: (page, options) =>
    page.mode === 'paper'
      ? null
      : PageFind.create({
          ...page.base,
          button: page.bar.button({ order: 20 }),
          container: page.bar.selector,
          contents: () => page.get('contents'),
          revealable: page.reveal.places,
          reveal: (el) => page.reveal(el, { scroll: false }),
          ...options,
        }),
  keyGroup: 'reading',
  how: [
    'Find also finds words in closed parts and opens them; a letter without a mark finds the marked ones too (uber: über).',
  ],
});
