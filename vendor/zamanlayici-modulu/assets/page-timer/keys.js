// keys.js - the named keys

var std = !!cfg.standaloneKeys;
PC.keys.add(
  'z',
  function () {
    toggle();
  },
  {
    id: 'timer',
    owner: OWNER,
    standalone: std,
    label: function () {
      return mt('Show or hide the timer');
    },
  }
);
PC.keys.add(
  'Z',
  function () {
    startPause('key');
  },
  {
    id: 'timer.startPause',
    owner: OWNER,
    standalone: std,
    label: function () {
      return mt('Start or pause the timer');
    },
  }
);
PC.keys.add(
  '+',
  function () {
    add(60);
  },
  {
    id: 'timer.addMinute',
    owner: OWNER,
    standalone: std,
    scope: function () {
      return panel;
    },
    label: function () {
      return mt('Add a minute (in the timer)');
    },
  }
);
PC.keys.add(
  '=',
  function () {
    add(60);
  },
  {
    id: 'timer.addMinuteEquals',
    owner: OWNER,
    standalone: std,
    scope: function () {
      return panel;
    },
  }
);
PC.keys.add(
  'l',
  function () {
    lap();
  },
  {
    id: 'timer.lap',
    owner: OWNER,
    standalone: std,
    scope: function () {
      return panel;
    },
    label: function () {
      return mt('Lap or next task (in the timer)');
    },
  }
);
