// page-timer.js - the timer of a single-file HTML page (zamanlayici-modulu skill): Countdown (the host's presets, or hours and minutes),
// Stopwatch (laps, labelled by the steps of a plan: planned against actual), Pomodoro (focus, short and long break, rounds) and Exam (a
// countdown of a plan's tasks: each task's planned time, Next Task). Start · Pause / Resume · Reset; +1 min and +5 min while it runs and in
// overtime; "Ends at 11:15". At the end, together: a notice that stays (+5 min, Reset), the toolbar chip red with "+" overtime, a chime
// scheduled at Start on an AudioContext opened by that click (so Safari and iOS play it), the tab title "⏰ Time's up" and the screen
// reader's announcement (the notice's live region); one quiet notice before the end of a long countdown. The state is timestamps (start,
// time gathered before it), kept in localStorage: it runs on in a hidden tab, after a reload and in a second tab of the page (the storage
// event; only one tab rings). The end is one setTimeout (not a chain of ticks, which Chrome throttles to once a minute in a hidden tab);
// the second-by-second display runs only while the page is visible, and a page that comes back catches up at once ("Time was up at
// 11:15"). Not printed. Texts, notices, light dismiss, one panel at a time, the named keys and the 'clear' event are the page core's
// (sayfa-cekirdegi); the settings rows the settings module's (ayarlar-modulu), when the host has it. One global: PageTimer. No network.
// API: the skill's README.md. Rules: arayuz-tasarimi skill, references/ui-template.md §1, §10.2, §10.8, §10.10, §10.13, §10.16.
var PageTimer = (function () {
  'use strict';
  var VERSION = '1.5.0';
  // @part page-timer/module.js             the page core, the four kinds, small helpers
  // @part page-timer/time-text.js          seconds and times of day as text

  function create(cfg) {
    // @part page-timer/setup.js              what the host gives, the events it hears
    // @part page-timer/settings.js           the rows in Settings, the storage key
    // @part page-timer/record.js             the timer as it is kept in the browser
    // @part page-timer/status.js             how far it is
    // @part page-timer/chime.js              the sound at the end
    // @part page-timer/one-tab-rings.js      only one tab rings
    // @part page-timer/next-event.js         the next thing that is due
    // @part page-timer/time-is-up.js         the notice and the tab's title at the end
    // @part page-timer/wake-lock.js          the screen stays on
    // @part page-timer/commands.js           start, pause, reset, laps, phases
    // @part page-timer/panel.js              the chip and the panel: what they are made of
    // @part page-timer/draw.js               the chip and the panel: what they show now
    // @part page-timer/say-status.js         the chip's name, the lines of the panel
    // @part page-timer/open-panel.js         open, close, clicks and keys in the panel
    // @part page-timer/tick.js               the display, second by second
    // @part page-timer/other-tab.js          another tab changed the timer
    // @part page-timer/clear-data.js         Clear This File's Browser Data…
    // @part page-timer/menu-and-language.js  the entry in ⋯, a new display language
    // @part page-timer/api.js                T
    function boot() {
      build();
      if (st.start && counts()) {
        claimIfAlone();
        arm();
      }
      check();
    }
    if (document.body) boot();
    else document.addEventListener('DOMContentLoaded', boot);
    return api;
  }
  return { create: create, TEXT: TEXT, version: VERSION };
})();
window.PageTimer = PageTimer;
// @part page-timer/declaration.js  what the page set-up (sayfa-kurulumu-modulu) has to know
