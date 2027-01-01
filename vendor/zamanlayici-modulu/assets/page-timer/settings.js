// settings.js - the rows in Settings, the storage key

function opt(k) {
  if (SP && SP.get && SP.storageKey && SP.storageKey(ROW[k])) {
    var v = SP.get(ROW[k]);
    if (v != null) return k === 'warn' ? +v : v;
  }
  return DEF[k];
}
if (SP && SP.row) {
  var g = 'timer:settings',
    tabId = cfg.settingsTab || 'general';
  SP.group({
    id: g,
    tab: tabId,
    title: function () {
      return mt('Timer');
    },
    note: false,
  });
  SP.row({
    key: ROW.warn,
    group: g,
    type: 'segmented',
    default: String(DEF.warn),
    label: function () {
      return mt('Notice before the end');
    },
    tip: function () {
      return mt(
        'Shows one quiet notice, without a sound, this long before a countdown of {n} minutes or more ends, so you can plan the time that is left',
        { n: warnFrom }
      );
    },
    options: function () {
      return [
        ['0', mt('Off')],
        ['5', mt('{n} min', { n: 5 })],
        ['10', mt('{n} min', { n: 10 })],
        ['15', mt('{n} min', { n: 15 })],
      ];
    },
  });
  SP.row({
    key: ROW.sound,
    group: g,
    type: 'switch',
    default: !!DEF.sound,
    label: function () {
      return mt('Sound at the end');
    },
    tip: function () {
      return mt('Plays a chime when the time is up; the notice and the red time in the toolbar come either way');
    },
  });
  SP.row({
    key: ROW.volume,
    group: g,
    type: 'range',
    min: 10,
    max: 100,
    step: 10,
    default: DEF.volume,
    unit: '%',
    label: function () {
      return mt('Volume');
    },
    tip: function () {
      return mt('Sets how loud the chime is, next to the volume of this computer');
    },
    showIf: function (get) {
      return get(ROW.sound) !== false;
    },
  });
  SP.row({
    key: 'timerTry',
    group: g,
    type: 'button',
    button: function () {
      return mt('Play Sound');
    },
    label: function () {
      return mt('Try the sound');
    },
    tip: function () {
      return mt('Plays the chime once at the volume set above');
    },
    showIf: function (get) {
      return get(ROW.sound) !== false;
    },
    onClick: function () {
      var c = audio();
      if (c) chime(c, c.currentTime + 0.05, []);
    },
  });
  if (modes.indexOf('pomo') >= 0) {
    [
      ['focus', 'Pomodoro: focus', 180],
      ['short', 'Pomodoro: short break', 60],
      ['long', 'Pomodoro: long break', 60],
    ].forEach(function (x) {
      SP.row({
        key: ROW[x[0]],
        group: g,
        type: 'number',
        min: 1,
        max: x[2],
        step: 1,
        default: DEF[x[0]],
        unit: function () {
          return mt('min');
        },
        label: function () {
          return mt(x[1]);
        },
        tip: function () {
          return mt('Sets the length of this part of a Pomodoro round; a round that runs keeps its length');
        },
      });
    });
    SP.row({
      key: ROW.rounds,
      group: g,
      type: 'number',
      min: 1,
      max: 12,
      step: 1,
      default: DEF.rounds,
      unit: function () {
        return mt('rounds');
      },
      label: function () {
        return mt('Pomodoro: long break after');
      },
      tip: function () {
        return mt('Sets after how many focus rounds the long break comes instead of the short one');
      },
    });
  }
  if (typeof navigator !== 'undefined' && 'wakeLock' in navigator)
    SP.row({
      key: ROW.wake,
      group: g,
      type: 'switch',
      default: !!DEF.wake,
      label: function () {
        return mt('Keep the screen on while the timer runs');
      },
      tip: function () {
        return mt(
          'Keeps a phone or tablet from dimming and locking while the timer runs and this page is in front; uses more battery'
        );
      },
    });
  if (SP.on) {
    SP.on(ROW.warn, function () {
      if (st.start && st.warned && warnAt() > elapsed()) st.warned = false;
      schedule();
    });
    SP.on(ROW.sound, function () {
      schedule();
    });
    SP.on(ROW.volume, function () {
      schedule();
    });
    SP.on(ROW.wake, function () {
      wake();
    });
    ['focus', 'short', 'long', 'rounds'].forEach(function (k) {
      SP.on(ROW[k], function () {
        if (!started()) {
          if (st.mode === 'pomo') st.dur = phaseMin(st.phase) * 60;
          draw(true);
        }
      });
    });
  }
}
if (SP && SP.on)
  SP.on(cfg.marks || 'marks', function () {
    draw(true);
  });
// the storage key: one per page, under the settings module's page prefix (<key>@<page>.timer) so Clear This File's Browser Data…
// removes it; the host may give its own (storageKey)
var P =
  cfg.key ||
  (SP && SP.storageKey && SP.storageKey(ROW.sound) ? SP.storageKey(ROW.sound).replace(/\.timerSound$/, '') : 'timer');
var K = cfg.storageKey || P + '@' + PAGE + '.timer';
