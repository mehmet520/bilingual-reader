// menu-and-language.js - the entry in ⋯, a new display language

if (typeof cfg.menuItem === 'function')
  cfg.menuItem({
    id: 'timer',
    label: function () {
      return mt('Timer');
    },
    title: function () {
      return PC.fill(
        mt(
          'Counts down, measures time or runs Pomodoro rounds; the time stays in the toolbar while it runs ({key:timer})'
        )
      );
    },
    run: function () {
      open();
    },
  });
PC.onLang(function () {
  texts();
  if (TITLE) title(true);
  if (endNote && status() === 'ended') showEnd(endWall(), true);
});
