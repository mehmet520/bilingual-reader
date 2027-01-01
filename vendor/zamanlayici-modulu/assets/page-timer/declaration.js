// declaration.js - what the page set-up (sayfa-kurulumu-modulu) has to know; without it nothing of this runs

PageCore.module({
  id: 'timer',
  texts: PageTimer.TEXT,
  uses: ['settings'],
  // on paper no time runs
  make: (page, options) =>
    page.mode === 'paper'
      ? null
      : PageTimer.create({
          ...page.base,
          anchor: page.bar.selector,
          mountChip: (chip) => page.bar.add(chip, { order: 10 }),
          menuItem: (item) => page.menu.add({ place: 'tools', order: 10, ...item }),
          // opened from ⋯ while no time runs there is no chip to go back to
          returnFocus: page.menu.button,
          ...options,
        }),
  how: [
    'Timer in ⋯ counts down, measures time or runs Pomodoro rounds; while it runs, its time stands in the toolbar.',
  ],
});
