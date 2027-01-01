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
  var VERSION = '1.3.1';
  var PC = window.PageCore,
    TEXT = [],
    esc = PC.esc;
  var MODES = ['down', 'up', 'pomo', 'exam'];
  var MODE_NAME = { down: 'Countdown', up: 'Stopwatch', pomo: 'Pomodoro', exam: 'Exam' };
  var PHASE_NAME = { focus: 'Focus', short: 'Short Break', long: 'Long Break' };
  var OWNER = 'zamanlayici-modulu';
  var ICON = {
    watch: '<circle cx="8" cy="9.2" r="5.3"/><path d="M8 9.2V6.4M6.4 1.6h3.2M12.3 4.6l1.1-1.1"/>',
    pause: '<path d="M5.8 4v8M10.2 4v8"/>',
    close: '<path d="M4 4l8 8M12 4l-8 8"/>',
  };
  function svg(n) {
    return (
      '<svg class="pc-ic ptm-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
      ICON[n] +
      '</svg>'
    );
  }
  function two(n) {
    return (n < 10 ? '0' : '') + n;
  }
  // h:mm:ss of whole seconds (no sign)
  function hms(sec) {
    sec = Math.max(0, Math.floor(sec));
    return Math.floor(sec / 3600) + ':' + two(Math.floor((sec % 3600) / 60)) + ':' + two(sec % 60);
  }
  function hm(sec) {
    sec = Math.max(0, Math.floor(sec));
    return Math.floor(sec / 3600) + ':' + two(Math.floor((sec % 3600) / 60));
  }
  // a lap's length: m:ss under an hour, h:mm:ss above
  function ms2(sec) {
    sec = Math.max(0, Math.floor(sec));
    return sec >= 3600 ? hms(sec) : Math.floor(sec / 60) + ':' + two(sec % 60);
  }
  function clock(t) {
    try {
      return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date(t));
    } catch (e) {
      var d = new Date(t);
      return two(d.getHours()) + ':' + two(d.getMinutes());
    }
  }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  // a name the host gives: {en, tr, de}, or a text; one that came from a table of the page core's (T('Mock exam')) is kept in the three languages
  function names(x) {
    if (x == null || typeof x === 'object') return x || '';
    var o = {},
      s = String(x);
    ['en', 'tr', 'de'].forEach(function (l) {
      o[l] = PC.inLang(s, l);
    });
    return o.en == null || (o.en === o.tr && o.en === o.de) ? s : o;
  }
  function normPlan(p) {
    if (!p || !p.length) return null;
    var out = [];
    p.forEach(function (x) {
      var m = +(x && (x.min != null ? x.min : x.minutes));
      if (x && m > 0) out.push({ label: names(x.label), min: m });
    });
    return out.length ? out : null;
  }

  function create(cfg) {
    cfg = cfg || {};
    var SP = cfg.settings || null;
    var mt = PC.texts(TEXT, cfg),
      lang = mt.lang;
    var now =
      typeof cfg.now === 'function'
        ? cfg.now
        : function () {
            return Date.now();
          };
    var modes = (cfg.modes || MODES).filter(function (m) {
      return MODES.indexOf(m) >= 0;
    });
    if (!modes.length) modes = ['down'];
    var presets = (cfg.presets || [60, 45, 30, 20, 10, 5]).map(Number).filter(function (n) {
      return n > 0;
    });
    var defMin = cfg.defaultMin > 0 ? +cfg.defaultMin : presets[0] || 30;
    var warnFrom = cfg.warnFrom != null ? +cfg.warnFrom : 60; // minutes: the notice before the end only for countdowns this long
    // the exam's own length: the last one the host started (start({mode: 'exam', min})) or set while idle, else the host's examMinutes,
    // else its plan's sum, else the countdown's default; the panel's Start uses it too
    var examMin = cfg.examMinutes > 0 ? +cfg.examMinutes : 0,
      examMem = null;
    function examDefault(plan) {
      return examMem || (examMin ? examMin * 60 : plan ? total(plan) * 60 : defMin * 60);
    }
    var PAGE = cfg.page || PC.pagePath(),
      TAB = Math.random().toString(36).slice(2, 10),
      uid = 'ptm-' + TAB.slice(0, 5);
    var DEF = Object.assign(
      { warn: 5, sound: true, volume: 60, focus: 25, short: 5, long: 15, rounds: 4, wake: false },
      cfg.defaults || {}
    );
    var ROW = {
      warn: 'timerWarn',
      sound: 'timerSound',
      volume: 'timerVolume',
      focus: 'timerFocus',
      short: 'timerShort',
      long: 'timerLong',
      rounds: 'timerRounds',
      wake: 'timerWake',
    };
    var hooks = {},
      api;
    function name(x) {
      return typeof x === 'string' ? x : x ? x[lang()] || x.en || '' : '';
    }
    // every event says who started the timer (startedBy: 'host' | 'panel' | 'key') and the id and label given to start()
    function emit(n, d) {
      d = d || {};
      if (d.startedBy === undefined) d.startedBy = st.startedBy || null;
      if (d.id === undefined) d.id = st.startId || null;
      if (d.label === undefined) d.label = name(st.label);
      (hooks[n] || []).slice().forEach(function (f) {
        try {
          f(d || {}, api);
        } catch (e) {
          console.error(e);
        }
      });
      if (n !== 'change') emit('change', { why: n });
    }

    // ---- the settings (ayarlar-modulu): a Timer group in an existing tab (General unless the host names another)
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
      (SP && SP.storageKey && SP.storageKey(ROW.sound)
        ? SP.storageKey(ROW.sound).replace(/\.timerSound$/, '')
        : 'timer');
    var K = cfg.storageKey || P + '@' + PAGE + '.timer';

    // ---- the state: timestamps, so it runs on while the page is hidden, after a reload and in another tab
    // {v: 2, mode, dur (s, the countdown's length), start (ms: when the running part began; null when paused or idle), acc (ms before it),
    //  paused, startedAt (ms of the first Start), label, plan [{label, min}], laps [{t (ms elapsed), label}], phase, round,
    //  warned, taskNoted (the last task whose planned time was told), rang (the end was handled), ringer (the tab that plays the chime),
    //  setDur (the length set before Start: Reset goes back to it), fixedDur (the host gave the length), rev}
    function fresh(mode) {
      var m = modes.indexOf(mode) >= 0 ? mode : modes[0],
        plan = m === 'exam' ? normPlan(cfg.plan) : null; // the host's plan is the exam's; a stopwatch gets one only from start({plan})
      var s = {
        v: 2,
        mode: m,
        dur: defMin * 60,
        start: null,
        acc: 0,
        paused: false,
        startedAt: null,
        label: '',
        plan: plan,
        laps: [],
        phase: 'focus',
        round: 1,
        warned: false,
        taskNoted: -1,
        rang: false,
        ringer: null,
        setDur: null,
        fixedDur: false,
        examDur: examMem,
        startedBy: null,
        startId: null,
        rev: 0,
      };
      if (m === 'pomo') s.dur = phaseMin('focus') * 60;
      if (m === 'exam') {
        s.dur = examDefault(plan);
        s.fixedDur = !!(examMem || examMin);
      }
      return s;
    }
    function total(plan) {
      return (plan || []).reduce(function (a, x) {
        return a + x.min;
      }, 0);
    }
    function phaseMin(ph) {
      return Math.max(1, +opt(ph === 'short' ? 'short' : ph === 'long' ? 'long' : 'focus') || 25);
    }
    // the older form of the study page ({mode, dur, acc, start, paused, beeped}; timer.js): carried over once, the old key removed
    function fromV1(o) {
      var s = fresh(o.mode === 'up' ? 'up' : 'down');
      s.mode = o.mode === 'up' ? 'up' : 'down';
      s.dur = +o.dur > 0 ? +o.dur : s.dur;
      s.acc = +o.acc || 0;
      s.start = o.start ? +o.start : null;
      s.paused = !!o.paused;
      s.startedAt = s.start ? s.start - s.acc : s.paused ? now() - s.acc : null;
      s.rang = !!o.beeped;
      s.setDur = s.dur;
      s.warned =
        s.mode === 'down' && s.dur * 1000 - s.acc - (s.start ? now() - s.start : 0) <= (+opt('warn') || 0) * 60000;
      return s;
    }
    // a kept timer of a kind this page does not offer (cfg.modes; the page offered it before): the first kind on offer that counts down too, with the
    // length and what runs kept; idle without a counterpart: a new one. A running one without a counterpart goes on until Reset, and the
    // host's own start() may use any kind
    function offered(s) {
      var on = !!s.start || !!s.paused;
      if (modes.indexOf(s.mode) >= 0 || (on && s.startedBy === 'host')) return s;
      var m =
        s.mode === 'up'
          ? null
          : ['down', 'exam', 'pomo'].filter(function (x) {
              return modes.indexOf(x) >= 0;
            })[0];
      if (!m) return on ? s : fresh();
      var n = fresh(m),
        len = s.mode === 'pomo' ? null : s.setDur || s.dur;
      if (on)
        [
          'start',
          'acc',
          'paused',
          'startedAt',
          'label',
          'warned',
          'rang',
          'ringer',
          'startedBy',
          'startId',
          'dur',
        ].forEach(function (k) {
          n[k] = s[k];
        });
      else if (len && m !== 'pomo') n.dur = len;
      if (len && m !== 'pomo') n.setDur = len;
      if (m === 'exam') n.fixedDur = true;
      n.rev = s.rev;
      return n;
    }
    function parse(raw) {
      if (!raw) return null;
      var o;
      try {
        o = JSON.parse(raw);
      } catch (e) {
        return null;
      }
      if (!o || typeof o !== 'object' || !o.mode) return null;
      if (o.v !== 2) return offered(fromV1(o));
      var s = fresh(o.mode);
      Object.keys(s).forEach(function (k) {
        if (o[k] !== undefined) s[k] = o[k];
      });
      if (MODES.indexOf(s.mode) < 0) s.mode = modes[0];
      s.laps = Array.isArray(s.laps) ? s.laps : [];
      s.plan = normPlan(s.plan);
      return offered(s);
    }
    function load() {
      var raw = null;
      try {
        raw = localStorage.getItem(K);
      } catch (e) {}
      var s = parse(raw);
      lastRaw = raw;
      if (s && raw && JSON.parse(raw).v !== 2) {
        st = s;
        save();
      } // the older form under the same key: written in the new one
      if (!s) {
        [].concat(cfg.migrateFrom || []).some(function (old) {
          if (old === K) return false;
          // each state once; the older key stays: a page of that version in this browser goes on with it
          var f = PageCore.former(old, { by: K, page: true });
          var o = f && parse(f.text);
          if (!o) return false;
          st = o;
          if (save()) f.took(); // no room for the new form: read again at the next opening
          s = o;
          return true;
        });
      }
      return s || fresh(cfg.mode);
    }
    var st = fresh(cfg.mode),
      lastRaw = null;
    // lastRaw: the record as this copy of the page last wrote or read it. A write that fails (storage full or blocked) leaves it: the older record still
    // stored is not another tab's newer one, so the timer runs on in memory; said once
    var keptNote = false;
    function save() {
      st.rev = (st.rev || 0) + 1;
      var raw = JSON.stringify(st);
      try {
        localStorage.setItem(K, raw);
        lastRaw = raw;
        keptNote = false;
        PC.stored();
        return true;
      } catch (e) {}
      if (started() && !keptNote) {
        keptNote = true;
        PC.notify(
          mt(
            'The timer could not be kept in this browser (its storage is full or blocked). It runs on while this page stays open.'
          ),
          { stay: true, lang: lang() }
        );
      }
      return false;
    }
    // a write the page makes by itself (the end handled): another tab's newer state wins, nothing of the reader's is overwritten
    function saveQuiet() {
      var cur = null;
      try {
        cur = localStorage.getItem(K);
      } catch (e) {}
      if (cur && cur !== lastRaw) {
        var o = parse(cur);
        if (o && o.rev !== st.rev) {
          adopt(o, cur);
          return false;
        }
      }
      save();
      return true;
    }
    st = load();
    if (st.examDur > 0) examMem = st.examDur;

    function elapsed() {
      return st.acc + (st.start ? Math.max(0, now() - st.start) : 0);
    }
    function counts() {
      return st.mode !== 'up';
    }
    function started() {
      return !!st.start || !!st.paused;
    }
    function remain() {
      return st.dur * 1000 - elapsed();
    }
    function status() {
      if (!started()) return 'idle';
      if (counts() && remain() <= 0) return 'ended';
      return st.start ? 'running' : 'paused';
    }
    function endWall() {
      return now() + remain();
    }
    function ringer() {
      return st.ringer === TAB;
    }
    function warnLead() {
      return (st.mode === 'down' || st.mode === 'exam') && st.dur >= warnFrom * 60 ? (+opt('warn') || 0) * 60 : 0;
    }
    function warnAt() {
      var w = warnLead();
      return w && st.dur > w ? (st.dur - w) * 1000 : Infinity;
    }
    function cum(i) {
      var s = 0;
      for (var k = 0; k <= i && st.plan && k < st.plan.length; k++) s += st.plan[k].min * 60;
      return s * 1000;
    }
    function task() {
      return st.plan ? Math.min(st.laps.length, st.plan.length) : st.laps.length;
    }

    // ---- sound: a chime synthesised by Web Audio (offline, no file) on a context opened by the reader's click; the end's chime is
    // scheduled on its clock at Start (ctx.currentTime + the time left), so it plays without a timer of the page (Safari and iOS play
    // only from a context started by a click; a context made by a timer stays silent: WebKit 190410)
    var ctx = null,
      nodes = [],
      chimeFor = null;
    function audio() {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!ctx || ctx.state === 'closed')
        try {
          ctx = new AC();
        } catch (e) {
          ctx = null;
          return null;
        }
      if (ctx.state === 'suspended' && ctx.resume)
        try {
          ctx.resume();
        } catch (e) {}
      return ctx;
    }
    function chime(c, t, keep) {
      var vol = Math.max(0, Math.min(1, (+opt('volume') || 60) / 100)) * 0.3;
      [0, 1.1].forEach(function (rep) {
        [
          [1046.5, 0],
          [1318.5, 0.18],
          [1568, 0.36],
        ].forEach(function (n) {
          try {
            var o = c.createOscillator(),
              gn = c.createGain(),
              at = t + rep + n[1];
            o.type = 'sine';
            o.frequency.value = n[0];
            gn.gain.setValueAtTime(0.0001, at);
            gn.gain.exponentialRampToValueAtTime(vol, at + 0.015);
            gn.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
            o.connect(gn);
            gn.connect(c.destination);
            o.start(at);
            o.stop(at + 0.95);
            keep.push(o, gn);
          } catch (e) {}
        });
      });
    }
    function unchime() {
      nodes.forEach(function (n) {
        try {
          if (n.stop) n.stop(0);
        } catch (e) {}
        try {
          n.disconnect();
        } catch (e) {}
      });
      nodes = [];
      chimeFor = null;
    }
    function chimeKey() {
      return st.startedAt + ':' + st.dur + ':' + st.phase + ':' + st.round;
    }
    function planChime() {
      var want =
        ctx && ctx.state !== 'closed' && st.start && counts() && ringer() && opt('sound') !== false && remain() > 0;
      if (!want) {
        unchime();
        return;
      }
      var key = chimeKey() + ':' + Math.round(endWall() / 1000) + ':' + opt('volume');
      if (chimeFor === key) return;
      unchime();
      chimeFor = key;
      chime(ctx, ctx.currentTime + remain() / 1000, nodes);
    }
    // after a reload the context waits for the reader's next click or key on the page (a browser lets sound start only from one)
    function arm() {
      var f = function () {
        if (!st.start || !counts()) return;
        audio();
        if (!st.ringer) claim();
        planChime();
        if (ctx) {
          document.removeEventListener('pointerdown', f, true);
          document.removeEventListener('keydown', f, true);
        }
      };
      document.addEventListener('pointerdown', f, true);
      document.addEventListener('keydown', f, true);
    }

    // ---- only one tab rings: the tab of the last Start, Resume or added time; a tab that closes gives it up, another one takes it
    var heard = false,
      others = PC.tabs('timer:' + K, function (d) {
        d = d || {};
        if (d.q === 'ringer?' && ringer()) others.say({ a: TAB });
        if (d.a) heard = true;
        if (d.gone && st.ringer === d.gone)
          setTimeout(function () {
            if (st.ringer === d.gone) claim(true);
          }, Math.random() * 120);
      });
    // force: the tab named as the ringer did not answer (closed without pagehide); else only while no tab is named
    function claim(force) {
      if (!st.start || ringer() || (st.ringer && !force)) return;
      st.ringer = TAB;
      saveQuiet();
      planChime();
    }
    function claimIfAlone() {
      if (!st.start || ringer()) return;
      if (!st.ringer) {
        claim(true);
        return;
      }
      heard = false;
      others.say({ q: 'ringer?' });
      setTimeout(function () {
        if (!heard) claim(true);
      }, 300);
    }
    // the other tabs hear it (one of them takes over), and the record says it when nothing else wrote it since
    // (another tab, a reset elsewhere): the release never overwrites a newer state. Both, because a page that goes away may lose one
    // of them (measured: the storage path alone failed in 2 of 5 test runs)
    addEventListener('pagehide', function () {
      if (!ringer() || !st.start) return;
      others.say({ gone: TAB });
      var cur = null;
      try {
        cur = localStorage.getItem(K);
      } catch (e) {}
      if (cur === lastRaw) {
        st.ringer = null;
        save();
      }
    });

    // ---- the events: one setTimeout to the next one (the notice before the end, a task's planned end, the end), never a chain
    // Chrome throttles a hidden tab's timers to once a minute only when they are chained (a timer set inside a timer's callback, five
    // deep; Chrome 88): the callback hands over to a new task (MessageChannel), so every event timer starts a chain of its own
    var evT = 0,
      tickT = 0,
      endShown = null,
      endNote = null,
      mc = null;
    try {
      mc = new MessageChannel();
      mc.port1.onmessage = function () {
        check();
      };
    } catch (e) {
      mc = null;
    }
    function next() {
      if (!st.start && status() !== 'ended') return Infinity;
      var e = elapsed(),
        c = [];
      if (st.start && !st.warned && warnAt() < Infinity) c.push(warnAt());
      if (st.start && st.mode === 'exam' && st.plan && task() < st.plan.length - 1 && st.taskNoted < task())
        c.push(cum(task()));
      if (counts() && endShown !== chimeKey()) c.push(st.dur * 1000);
      return c.length ? Math.max(0, Math.min.apply(null, c) - e) : Infinity;
    }
    function schedule() {
      if (evT) {
        clearTimeout(evT);
        evT = 0;
      }
      var d = next();
      if (d < Infinity)
        evT = setTimeout(
          function () {
            evT = 0;
            if (mc) mc.port2.postMessage(0);
            else check();
          },
          Math.min(d + 25, 2147483000)
        );
      planChime();
      wake();
      tick();
    }
    function check() {
      var s = status(),
        e = elapsed();
      if (st.start && !st.warned && warnAt() <= e) {
        st.warned = true;
        if (s !== 'ended') {
          PC.notify(mt('{n} minutes left', { n: Math.round(warnLead() / 60) }), { lang: lang() });
          emit('warn', { left: Math.ceil(remain() / 1000) });
        }
        saveQuiet();
      }
      if (
        st.start &&
        st.mode === 'exam' &&
        st.plan &&
        st.taskNoted < task() &&
        task() < st.plan.length - 1 &&
        cum(task()) <= e
      ) {
        var i = task();
        st.taskNoted = i;
        if (s !== 'ended') {
          PC.notify(mt('{task}: the planned time is up. Next: {next}', { task: taskName(i), next: taskName(i + 1) }), {
            lang: lang(),
          });
          emit('task', { task: i });
        }
        saveQuiet();
      }
      if (s === 'ended') ended();
      schedule();
      draw(true);
    }
    function taskName(i) {
      return (st.plan && st.plan[i] && name(st.plan[i].label)) || mt('Task {n}', { n: i + 1 });
    }

    // the end: the notice that stays, the chip red with "+", the chime, the tab title, the announcement; every tab shows it, one rings
    function ended() {
      var key = chimeKey();
      if (endShown === key) return;
      endShown = key;
      var at = endWall(),
        late = -remain(),
        hidden = document.hidden;
      if (!st.rang) {
        st.rang = true;
        // the chime was scheduled at Start on the context's clock; without one (no context yet, the sound turned on later) it plays now,
        // unless the end is long past (a reload an hour later stays silent)
        if (ringer() && opt('sound') !== false && late < 60000 && !(chimeFor && ctx && ctx.state === 'running')) {
          var c = audio();
          if (c && c.state === 'running') chime(c, c.currentTime + 0.02, []);
        }
        // another tab that came to the same end first has written it: taken over, and shown here all the same
        if (!saveQuiet() && (status() !== 'ended' || chimeKey() !== key)) return;
      }
      chimeFor = null;
      nodes = []; // the chime that plays now is not stopped by what follows
      title(true);
      showEnd(at, late > 5000 || hidden);
      emit('end', { at: at, late: Math.max(0, late), mode: st.mode, phase: st.mode === 'pomo' ? st.phase : null });
    }
    function endText(at, past) {
      if (st.mode === 'pomo') {
        var nx = nextPhase();
        return mt(
          st.phase === 'focus'
            ? 'Focus done (round {r} of {n}). Next: {next}, {m} min'
            : '{phase} done. Next: {next}, {m} min',
          {
            r: st.round,
            n: +opt('rounds') || 4,
            next: mt(PHASE_NAME[nx.phase]),
            m: phaseMin(nx.phase),
            phase: mt(PHASE_NAME[st.phase]),
          }
        );
      }
      var lab = name(st.label) ? name(st.label) + ': ' : '';
      return lab + (past ? mt('Time was up at {t}', { t: clock(at) }) : mt("Time's up"));
    }
    function showEnd(at, past) {
      closeEnd();
      var isPomo = st.mode === 'pomo';
      var h = (endNote = PC.notify(endText(at, past), {
        stay: true,
        lang: lang(),
        action: isPomo
          ? {
              label: mt('Start {phase}', { phase: mt(PHASE_NAME[nextPhase().phase]) }),
              run: function () {
                gesture();
                goNext();
              },
            }
          : {
              label: mt('+{n} min', { n: 5 }),
              run: function () {
                gesture();
                add(300);
              },
            },
        onClose: function () {
          if (endNote === h) endNote = null;
        },
      }));
      // the second button (Reset): the core's notice has one action; the module puts Reset beside it and closes the notice the same way
      var x = h.el.querySelector('.pc-nx'),
        b = el('button', 'pc-na ptm-nreset');
      b.type = 'button';
      b.textContent = mt('Reset');
      b.title = mt('Stops the timer and sets it back to {t}', { t: hms(baseDur()) });
      b.addEventListener('click', function () {
        h.close('action');
        reset(null, 'notice');
      });
      if (x) x.parentNode.insertBefore(b, x);
    }
    function closeEnd() {
      if (endNote) {
        var h = endNote;
        endNote = null;
        h.close('replaced');
      }
    }
    // the tab title while the time is up (sekme şeridinde görünür); taken out for print, so the page's own title prints
    var TITLE = null;
    function title(on) {
      var pre = '⏰ ' + mt("Time's up") + ' · ';
      if (TITLE && document.title.indexOf(TITLE) === 0) document.title = document.title.slice(TITLE.length);
      TITLE = null;
      if (on) {
        TITLE = pre;
        document.title = pre + document.title;
      }
    }
    addEventListener('beforeprint', function () {
      if (TITLE && document.title.indexOf(TITLE) === 0) document.title = document.title.slice(TITLE.length);
    });
    addEventListener('afterprint', function () {
      if (TITLE && document.title.indexOf(TITLE) !== 0) document.title = TITLE + document.title;
    });

    // ---- Screen Wake Lock (opt-in): the screen stays on while the timer runs or its time is up and the page is in front
    var wl = null,
      wlAsk = false;
    function wantWake() {
      var s = status();
      return !!opt('wake') && (s === 'running' || s === 'ended') && !document.hidden;
    }
    function wake() {
      if (!navigator.wakeLock) return;
      if (wantWake() && !wl && !wlAsk) {
        wlAsk = true;
        navigator.wakeLock
          .request('screen')
          .then(function (l) {
            wlAsk = false;
            wl = l;
            l.addEventListener('release', function () {
              if (wl === l) wl = null;
            });
            if (!wantWake()) wake();
          })
          .catch(function () {
            wlAsk = false;
          });
      } else if (!wantWake() && wl) {
        var l = wl;
        wl = null;
        l.release().catch(function () {});
      }
    }

    // ---- commands
    function baseDur() {
      if (st.mode === 'pomo') return phaseMin(st.phase) * 60;
      return st.setDur || (st.mode === 'exam' && st.plan ? total(st.plan) * 60 : st.dur);
    }
    function gesture() {
      audio();
      st.ringer = TAB;
    }
    function begin() {
      st.start = now();
      st.acc = 0;
      st.paused = false;
      st.startedAt = st.start;
      st.rang = false;
      st.warned = false;
      st.taskNoted = -1;
      st.laps = [];
      st.ringer = TAB;
      endShown = null;
      if (st.mode === 'exam' && st.plan && !st.fixedDur) st.dur = total(st.plan) * 60;
      if (st.mode !== 'pomo') st.setDur = st.dur;
    }
    // start(): the reader's Start, or the host's start({mode, min, sec, label, plan, source}) (the mock exam's button); it returns
    // {startedAt} and emits 'start' with it, so the host writes its start field
    function start(o, by) {
      o = o || {};
      by = by || 'host';
      var before = started() && status() !== 'ended' ? JSON.parse(JSON.stringify(st)) : null,
        ran = before ? elapsed() : 0;
      if (o.mode || o.min || o.sec || o.plan || o.label != null) {
        var m = o.mode && MODES.indexOf(o.mode) >= 0 ? o.mode : st.mode;
        closeEnd();
        title(false);
        var plan = o.plan !== undefined ? normPlan(o.plan) : m === 'exam' ? normPlan(cfg.plan) : null;
        st = Object.assign(fresh(m), { mode: m, plan: plan, rev: st.rev });
        if (o.min || o.sec) {
          st.dur = Math.max(1, Math.round((+o.min || 0) * 60 + (+o.sec || 0)));
          st.fixedDur = m === 'exam';
          if (m === 'exam') examMem = st.examDur = st.dur;
        } else if (m === 'exam') {
          st.dur = examDefault(plan);
          st.fixedDur = !!(examMem || examMin);
        } else if (m === 'pomo') st.dur = phaseMin('focus') * 60;
        else st.dur = Math.max(1, st.dur);
        st.label = names(o.label);
      } else if (started()) return { startedAt: st.startedAt, before: null };
      st.startedBy = by;
      st.startId = o.id != null ? String(o.id) : null;
      audio();
      begin();
      save();
      schedule();
      draw(true);
      var d = {
        startedAt: st.startedAt,
        mode: st.mode,
        dur: st.dur,
        label: name(st.label),
        source: o.source || 'user',
        startedBy: by,
        id: st.startId,
      };
      if (backNote) backNote.close('replaced');
      emit('start', d);
      if (before && o.undo !== false)
        backNote = PC.notify(
          mt('The timer was started anew (the one before had run {t}).', { t: dur(Math.floor(ran / 1000)) }),
          {
            lang: lang(),
            undo: function () {
              restore(before);
            },
            onClose: function () {
              backNote = null;
            },
          }
        );
      return { startedAt: st.startedAt, before: before };
    }
    // restore(before): the timer a start() took the place of, as if it had never been stopped: a running one has counted on, a paused one stands where it stood.
    // The hosts hear 'reset' for the timer that goes and 'start' for the one that is back (both with by: 'restore')
    var backNote = null;
    function restore(before) {
      var o = parse(JSON.stringify(before || null));
      if (!o || (!o.start && !o.paused)) return api;
      if (backNote) backNote.close('replaced');
      if (started())
        emit('reset', {
          startedAt: st.startedAt,
          label: name(st.label),
          mode: st.mode,
          source: 'user',
          startedBy: st.startedBy || null,
          id: st.startId || null,
          by: 'restore',
        });
      closeEnd();
      title(false);
      unchime();
      o.rev = st.rev;
      st = o;
      if (st.examDur > 0) examMem = st.examDur;
      endShown = null;
      gesture();
      st.warned = st.warned || warnAt() <= elapsed(); // what came due meanwhile is not told late
      for (var i = Math.max(0, st.taskNoted); st.plan && i < st.plan.length - 1; i++)
        if (cum(i) <= elapsed()) st.taskNoted = i;
      save();
      emit('start', {
        startedAt: st.startedAt,
        mode: st.mode,
        dur: st.dur,
        label: name(st.label),
        source: 'user',
        startedBy: st.startedBy || null,
        id: st.startId || null,
        by: 'restore',
      });
      check();
      return api;
    }
    function pause() {
      if (!st.start || status() === 'ended') return api;
      st.acc = elapsed();
      st.start = null;
      st.paused = true;
      save();
      schedule();
      draw(true);
      emit('pause');
      return api;
    }
    function resume() {
      if (!st.paused || st.start) return api;
      gesture();
      st.start = now();
      st.paused = false;
      save();
      schedule();
      draw(true);
      emit('resume');
      return api;
    }
    // by: who resets ('host', 'panel', 'notice', 'key'); the event also says who had started it (startedBy, id, label): a host clears its own
    // start field only for a timer it started
    function reset(o, by) {
      o = o || {};
      var was = {
        startedAt: st.startedAt,
        label: name(st.label),
        mode: st.mode,
        source: o.source || 'user',
        startedBy: st.startedBy || null,
        id: st.startId || null,
        by: by || 'host',
      };
      closeEnd();
      title(false);
      unchime();
      var keep = { mode: st.mode, plan: st.plan, dur: st.mode !== 'pomo' ? st.setDur : null, fixed: st.fixedDur };
      st = Object.assign(fresh(keep.mode), { plan: keep.plan, rev: st.rev, fixedDur: keep.fixed });
      if (st.mode === 'exam' && st.plan && !keep.fixed) st.dur = total(st.plan) * 60;
      if (keep.dur) {
        st.dur = keep.dur;
        st.setDur = keep.dur;
      }
      endShown = null;
      save();
      schedule();
      draw(true);
      emit('reset', was);
      return api;
    }
    // +1 min, +5 min: while it runs or is paused the end moves; in overtime the countdown starts again with that much time from now
    function add(sec) {
      sec = +sec || 60;
      if (!counts()) return api;
      if (!started()) {
        st.dur = Math.min(24 * 3600 - 60, st.dur + sec);
        st.setDur = st.dur;
        save();
        draw(true);
        return api;
      }
      var s = status();
      if (s === 'ended') {
        st.dur = Math.ceil(elapsed() / 1000) + sec;
        st.rang = false;
        st.warned = true;
        endShown = null;
        closeEnd();
        title(false);
      } else st.dur += sec;
      if (st.mode === 'exam') st.fixedDur = true;
      gesture();
      save();
      schedule();
      draw(true);
      emit('add', { sec: sec });
      return api;
    }
    function lap() {
      if (!(st.mode === 'up' || st.mode === 'exam') || !started()) return api;
      if (st.plan && st.laps.length >= st.plan.length) return api;
      var i = st.laps.length,
        t = elapsed();
      st.laps.push({ t: t, label: st.plan ? st.plan[i].label : '' });
      if (st.mode === 'exam' && st.taskNoted < i) st.taskNoted = i; // its planned end is not told any more
      save();
      schedule();
      draw(true);
      emit('lap', { lap: i, t: t });
      return api;
    }
    function nextPhase() {
      var n = Math.max(1, +opt('rounds') || 4);
      if (st.phase === 'focus')
        return st.round >= n ? { phase: 'long', round: st.round } : { phase: 'short', round: st.round };
      return { phase: 'focus', round: st.phase === 'long' ? 1 : st.round + 1 };
    }
    function goNext() {
      if (st.mode !== 'pomo') return api;
      var nx = nextPhase();
      closeEnd();
      title(false);
      st.phase = nx.phase;
      st.round = nx.round;
      st.dur = phaseMin(nx.phase) * 60;
      var keepAt = st.startedAt;
      begin();
      st.startedAt = keepAt || st.start;
      save();
      schedule();
      draw(true);
      emit('phase', { phase: st.phase, round: st.round });
      return api;
    }
    // the host moves a running countdown: the reader changed its start time (the mock exam's start field)
    function setStart(ts) {
      ts = +ts;
      if (!ts || !started()) return api;
      var e = Math.max(0, now() - ts);
      if (st.start) {
        st.start = now() - e;
        st.acc = 0;
      } else st.acc = e;
      st.startedAt = ts;
      endShown = null;
      if (counts() && remain() > 0) {
        st.rang = false;
        closeEnd();
        title(false);
      }
      st.warned = warnAt() <= elapsed(); // a point already passed is not told any more; one still ahead is told then
      st.taskNoted = -1;
      for (var i = 0; st.plan && i < st.plan.length - 1; i++)
        if (cum(i) <= elapsed() || i < st.laps.length) st.taskNoted = i;
      save();
      emit('move', { startedAt: ts });
      check(); // an end it moved into the past is handled at once ("Time was up at …")
      return api;
    }
    // Start / Pause / Resume in one (the panel's first button and ⇧ Z)
    function startPause(by) {
      var s = status(),
        quiet = by !== 'key' || isOpen();
      if (s === 'idle') {
        start(null, by);
        if (!quiet)
          PC.notify(counts() ? mt('Timer started; ends at {t}', { t: clock(endWall()) }) : mt('Stopwatch started'), {
            lang: lang(),
          });
      } else if (s === 'running') {
        pause();
        if (!quiet) PC.notify(mt('Timer paused'), { lang: lang() });
      } else if (s === 'paused') {
        resume();
        if (!quiet)
          PC.notify(counts() ? mt('Timer resumed; ends at {t}', { t: clock(endWall()) }) : mt('Stopwatch resumed'), {
            lang: lang(),
          });
      } else if (st.mode === 'pomo') {
        gesture();
        goNext();
      } else open();
      return api;
    }
    function setMode(m) {
      if (started() || modes.indexOf(m) < 0 || m === st.mode) return api;
      var d = st.mode === 'down' ? st.setDur || st.dur : null;
      st = Object.assign(fresh(m), { rev: st.rev });
      if (m === 'down' && d) {
        st.dur = d;
        st.setDur = d;
      }
      save();
      draw(true);
      emit('mode', { mode: m });
      return api;
    }
    function setDur(sec) {
      if (started() || !counts()) return api;
      st.dur = Math.max(60, Math.min(24 * 3600 - 60, Math.round(sec)));
      st.setDur = st.dur;
      if (st.mode === 'exam') {
        examMem = st.examDur = st.dur;
        st.fixedDur = true;
      }
      save();
      draw(true);
      return api;
    }

    // ---- the chip (the host mounts it in its toolbar, left of Find) and the panel
    var chip = null,
      panel = null,
      built = false,
      $ = function (s) {
        return panel ? panel.querySelector(s) : null;
      };
    function build() {
      if (built || !document.body) return;
      built = true;
      chip = el('button', 'ptm-chip');
      chip.type = 'button';
      chip.hidden = true;
      chip.setAttribute('aria-haspopup', 'dialog');
      chip.setAttribute('aria-expanded', 'false');
      chip.setAttribute('aria-controls', uid + '-panel');
      chip.innerHTML = '<span class="ptm-ci"></span><span class="ptm-ct">0:00</span>';
      chip.addEventListener('click', function () {
        toggle();
      });
      if (typeof cfg.mountChip === 'function') cfg.mountChip(chip);
      else {
        var slot = typeof cfg.chip === 'string' ? document.querySelector(cfg.chip) : cfg.chip;
        if (slot) slot.appendChild(chip);
      }
      panel = el('div', 'ptm-panel');
      panel.id = uid + '-panel';
      panel.hidden = true;
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-labelledby', uid + '-h');
      document.body.appendChild(panel);
      panel.addEventListener('click', onClick);
      panel.addEventListener('keydown', onKey);
      panel.addEventListener('change', onInput);
      PC.panels.add(closeQuiet);
      PC.lightDismiss(panel, closeQuiet, {
        inside: function () {
          return [chip];
        },
        eat: true,
      });
      addEventListener('resize', function () {
        if (isOpen()) place();
      });
      skeleton();
      draw(true);
    }
    function skeleton() {
      var R = 52,
        C = 2 * Math.PI * R;
      panel.setAttribute('lang', lang());
      panel.innerHTML =
        '<div class="ptm-hd"><h2 id="' +
        uid +
        '-h">' +
        esc(mt('Timer')) +
        '</h2><button type="button" class="ptm-x" data-act="close"></button></div>' +
        '<div class="ptm-modes" role="radiogroup"></div>' +
        '<div class="ptm-dial"><svg class="ptm-ring" viewBox="0 0 120 120" aria-hidden="true" focusable="false"><circle class="ptm-rb" cx="60" cy="60" r="' +
        R +
        '"/>' +
        '<circle class="ptm-rf" cx="60" cy="60" r="' +
        R +
        '" stroke-dasharray="' +
        C.toFixed(2) +
        '" stroke-dashoffset="0" transform="rotate(-90 60 60)"/></svg>' +
        '<div class="ptm-dt"><div class="ptm-sub"></div><div class="ptm-big" role="timer" aria-live="off"></div></div></div><p class="ptm-st"></p>' +
        '<div class="ptm-set"><label class="ptm-val"><input type="number" class="ptm-h" min="0" max="23" inputmode="numeric"><span class="ptm-hu"></span></label>' +
        '<label class="ptm-val"><input type="number" class="ptm-m" min="0" max="59" inputmode="numeric"><span class="ptm-mu"></span></label></div>' +
        '<div class="ptm-pre"></div><p class="ptm-info"></p>' +
        '<div class="ptm-ctl"><button type="button" class="ptm-main" data-act="main"></button><button type="button" class="ptm-b" data-act="reset"></button></div>' +
        '<div class="ptm-ctl ptm-more"><button type="button" class="ptm-b" data-act="add1"></button><button type="button" class="ptm-b" data-act="add5"></button><button type="button" class="ptm-b" data-act="lap"></button></div>' +
        '<p class="ptm-task"></p><ol class="ptm-laps"></ol><p class="ptm-note"></p>';
      panel.dataset.c = C.toFixed(2);
      texts();
    }
    // the strings of the skeleton (and again when the display language changes)
    function texts() {
      if (!panel) return;
      panel.setAttribute('lang', lang());
      $('h2').textContent = mt('Timer');
      var x = $('.ptm-x');
      x.innerHTML = svg('close') + '<span>' + esc(mt('Close')) + '</span>';
      x.title = mt('Closes the timer; it keeps running');
      $('.ptm-modes').setAttribute('aria-label', mt('Kind of timer'));
      $('.ptm-modes').innerHTML = modes
        .map(function (m) {
          return (
            '<button type="button" role="radio" data-mode="' +
            m +
            '" title="' +
            esc(mt(MODE_TIP[m])) +
            '">' +
            esc(mt(MODE_NAME[m])) +
            '</button>'
          );
        })
        .join('');
      if (modes.length < 2) $('.ptm-modes').hidden = true;
      $('.ptm-h').setAttribute('aria-label', mt('Hours'));
      $('.ptm-m').setAttribute('aria-label', mt('Minutes'));
      $('.ptm-hu').textContent = mt('h');
      $('.ptm-mu').textContent = mt('min');
      $('.ptm-pre').setAttribute('role', 'group');
      $('.ptm-pre').setAttribute('aria-label', mt('Presets'));
      $('.ptm-pre').innerHTML =
        presets
          .map(function (p) {
            return (
              '<button type="button" class="ptm-p" data-pre="' +
              p +
              '" aria-label="' +
              esc(mt('{n} minutes', { n: p })) +
              '" title="' +
              esc(mt('Sets the countdown to {n} minutes', { n: p })) +
              '">' +
              p +
              '</button>'
            );
          })
          .join('') +
        '<span class="ptm-pu" aria-hidden="true">' +
        esc(mt('min')) +
        '</span>';
      $('[data-act="add1"]').textContent = mt('+{n} min', { n: 1 });
      $('[data-act="add5"]').textContent = mt('+{n} min', { n: 5 });
      $('[data-act="add1"]').title = PC.fill(mt('Adds a minute; the end moves with it ({key:timer.addMinute})'));
      $('[data-act="add5"]').title = mt('Adds five minutes; when the time is up, it starts again with five minutes');
      $('.ptm-note').textContent = mt('Keeps running in the background, also after a reload.');
      draw(true);
    }
    var MODE_TIP = {
      down: 'Counts down from a time you set',
      up: 'Measures how long something takes; Lap keeps a time without stopping',
      pomo: 'Focus and break rounds; their lengths are in Settings',
      exam: 'Counts down an exam and gives each task its planned time',
    };
    // the display: the whole panel when something changed (full), else only the time; the chip every time
    var lastKey = null;
    function draw(full) {
      if (!built) return;
      var s = status(),
        e = elapsed(),
        r = remain(),
        ov = s === 'ended',
        c = counts();
      var sec = c ? (ov ? Math.floor(-r / 1000) : Math.ceil(r / 1000)) : Math.floor(e / 1000);
      // the chip: h:mm while it runs (seconds only in the last minute), "+" overtime, ⏸ paused; fixed width, tabular numbers
      chip.hidden = s === 'idle';
      chip.classList.toggle('over', ov);
      chip.classList.toggle('paused', s === 'paused');
      chip.classList.toggle('run', s === 'running');
      var ct = sec < 60 ? mt('{n} s', { n: sec }) : c && !ov ? hm(Math.ceil(r / 60000) * 60) : hm(sec);
      chip.querySelector('.ptm-ct').textContent = (ov ? '+' : '') + ct;
      var ic = s === 'paused' ? 'pause' : 'watch';
      if (chip.dataset.ic !== ic) {
        chip.querySelector('.ptm-ci').innerHTML = svg(ic);
        chip.dataset.ic = ic;
      }
      var cl = chipLabel(s, sec);
      if (chip.getAttribute('aria-label') !== cl) chip.setAttribute('aria-label', cl);
      var tip =
        PC.fill(mt('Shows the timer ({key:timer})')) +
        (s === 'running' && c ? ' · ' + mt('Ends at {t}', { t: clock(endWall()) }) : '');
      if (chip.title !== tip) chip.title = tip;
      if (chip.hidden !== chipWas) {
        chipWas = chip.hidden;
        emit('chip', { shown: !chip.hidden });
      }
      // the panel
      var big = c ? (ov ? '+' : '') + hms(sec) : hms(sec);
      $('.ptm-big').textContent = big;
      $('.ptm-big').setAttribute('aria-label', c ? (ov ? mt('Overtime') : mt('Remaining time')) : mt('Elapsed time'));
      var ring = $('.ptm-ring');
      ring.classList.toggle('none', !c);
      ring.classList.toggle('over', ov);
      if (c) {
        var C = +panel.dataset.c,
          f = ov ? 1 : Math.min(1, Math.max(0, e / (st.dur * 1000)));
        $('.ptm-rf').setAttribute('stroke-dashoffset', (C * (1 - f)).toFixed(2));
        ring.classList.toggle('zero', f < 0.003);
      }
      $('.ptm-st').textContent = stText(s);
      panel.classList.toggle('over', ov);
      var mk = s + ':' + Math.floor(sec / 60);
      if (!full && lastKey === mk) return;
      lastKey = mk;
      panel.classList.toggle('ptm-marks', !!(SP && SP.get) && SP.get(cfg.marks || 'marks') === true); // Differentiate without color: the host's row
      $('.ptm-sub').textContent = subText();
      $('.ptm-modes')
        .querySelectorAll('[data-mode]')
        .forEach(function (b) {
          var on = b.dataset.mode === st.mode;
          b.setAttribute('aria-checked', on ? 'true' : 'false');
          b.tabIndex = on ? 0 : -1;
          b.disabled = started() && !on;
        });
      var idle = s === 'idle',
        setOk = idle && (st.mode === 'down' || (st.mode === 'exam' && !st.plan));
      $('.ptm-set').hidden = !setOk;
      $('.ptm-pre').hidden = !setOk || !presets.length;
      if (setOk && document.activeElement !== $('.ptm-h') && document.activeElement !== $('.ptm-m')) {
        $('.ptm-h').value = Math.floor(st.dur / 3600);
        $('.ptm-m').value = Math.floor((st.dur % 3600) / 60);
      }
      $('.ptm-pre')
        .querySelectorAll('[data-pre]')
        .forEach(function (b) {
          b.setAttribute('aria-pressed', +b.dataset.pre * 60 === st.dur ? 'true' : 'false');
        });
      var info = '';
      if (idle && st.mode === 'pomo')
        info = mt('{f} min focus · {s} min short break · {l} min long break after {n} rounds', {
          f: phaseMin('focus'),
          s: phaseMin('short'),
          l: phaseMin('long'),
          n: +opt('rounds') || 4,
        });
      else if (idle && st.mode === 'exam' && st.plan)
        info = mt('{n} tasks · {m} min', { n: st.plan.length, m: Math.round(st.dur / 60) });
      else if (idle && st.mode === 'up') info = mt('Counts up from 0:00:00.');
      $('.ptm-info').textContent = info;
      $('.ptm-info').hidden = !info;
      var mb = $('.ptm-main'),
        main =
          s === 'idle'
            ? mt('Start')
            : s === 'running'
              ? mt('Pause')
              : s === 'paused'
                ? mt('Resume')
                : st.mode === 'pomo'
                  ? mt('Start {phase}', { phase: mt(PHASE_NAME[nextPhase().phase]) })
                  : '';
      mb.hidden = !main;
      mb.textContent = main;
      mb.title = PC.fill(
        s === 'idle'
          ? mt('Starts the timer ({key:timer.startPause})')
          : s === 'running'
            ? mt('Stops the time for now; Resume goes on from here ({key:timer.startPause})')
            : s === 'paused'
              ? mt('Goes on from where it stopped ({key:timer.startPause})')
              : mt('Starts the next part of the Pomodoro round ({key:timer.startPause})')
      );
      var rb = $('[data-act="reset"]');
      rb.textContent = mt('Reset');
      rb.disabled = idle;
      rb.title =
        st.mode === 'up'
          ? mt('Stops the stopwatch and sets it back to 0:00:00')
          : mt('Stops the timer and sets it back to {t}', { t: hms(baseDur()) });
      var more = $('.ptm-more'),
        addOk = c && !idle;
      $('[data-act="add1"]').hidden = !addOk;
      $('[data-act="add5"]').hidden = !addOk;
      var lb = $('[data-act="lap"]'),
        lapOk = (st.mode === 'up' || st.mode === 'exam') && !idle;
      lb.hidden = !lapOk;
      lb.textContent = st.mode === 'exam' || st.plan ? mt('Next Task') : mt('Lap');
      lb.disabled = !!(st.plan && st.laps.length >= st.plan.length);
      lb.title = PC.fill(
        st.mode === 'exam' || st.plan
          ? mt('Marks the task as done and starts the next one; keeps its time against the plan ({key:timer.lap})')
          : mt('Keeps the time of this lap without stopping ({key:timer.lap})')
      );
      more.hidden = !addOk && !lapOk;
      var tk = $('.ptm-task'),
        tt = taskText(s);
      tk.textContent = tt;
      tk.hidden = !tt;
      lapsList();
      if (isOpen()) place();
    }
    var chipWas = null;
    function chipLabel(s, sec) {
      if (s === 'idle') return mt('Timer');
      var t = dur(sec);
      return s === 'ended'
        ? mt('Timer: time is up, {t} over', { t: t })
        : s === 'paused'
          ? counts()
            ? mt('Timer: paused, {t} left', { t: t })
            : mt('Stopwatch: paused at {t}', { t: t })
          : counts()
            ? mt('Timer: {t} left, running', { t: t })
            : mt('Stopwatch: {t}, running', { t: t });
    }
    function dur(sec) {
      var h = Math.floor(sec / 3600),
        m = Math.floor((sec % 3600) / 60);
      return h ? mt('{h} h {m} min', { h: h, m: m }) : m ? mt('{m} min', { m: m }) : mt('{n} s', { n: sec });
    }
    function stText(s) {
      if (s === 'idle') return '';
      if (s === 'paused') return mt('Paused');
      if (s === 'ended') return mt('Time was up at {t}', { t: clock(endWall()) });
      return counts()
        ? mt('Ends at {t}', { t: clock(endWall()) })
        : mt('Started at {t}', { t: clock(st.startedAt || now()) });
    }
    function subText() {
      if (st.mode === 'pomo')
        return mt(PHASE_NAME[st.phase]) + ' · ' + mt('Round {r} of {n}', { r: st.round, n: +opt('rounds') || 4 });
      return name(st.label);
    }
    function taskText(s) {
      if (!st.plan || s === 'idle' || !(st.mode === 'exam' || st.mode === 'up')) return '';
      var i = task();
      if (i >= st.plan.length) return mt('All tasks done');
      var t = mt('Task {i} of {n}: {name}', { i: i + 1, n: st.plan.length, name: taskName(i) });
      if (st.mode === 'exam' && st.startedAt) {
        var left = cum(i) - elapsed();
        t +=
          ' · ' +
          (left >= 0
            ? mt('planned until {t} ({m} min left)', { t: clock(now() + left), m: Math.ceil(left / 60000) })
            : mt('{m} min over its planned time', { m: Math.floor(-left / 60000) }));
      }
      return t;
    }
    function lapsList() {
      var ol = $('.ptm-laps'),
        L = st.laps;
      ol.hidden = !L.length;
      if (!L.length) {
        ol.innerHTML = '';
        return;
      }
      ol.setAttribute('aria-label', st.plan ? mt('Done tasks') : mt('Laps'));
      ol.innerHTML = L.map(function (x, i) {
        var prev = i ? L[i - 1].t : 0,
          split = Math.floor(x.t / 1000) - Math.floor(prev / 1000),
          done = name(x.label)
            ? mt('{task} done', { task: name(x.label) })
            : st.plan || st.mode === 'exam'
              ? mt('Task {n} done', { n: i + 1 })
              : mt('Lap {n}', { n: i + 1 });
        var plan = st.plan && st.plan[i] ? st.plan[i].min * 60 : null,
          diff = plan != null ? split - plan : null;
        return (
          '<li><span class="ptm-ln">' +
          esc(done) +
          '</span><span class="ptm-lt">' +
          esc(ms2(split)) +
          '</span>' +
          (plan != null
            ? '<span class="ptm-lp">' +
              esc(mt('plan {t}', { t: ms2(plan) })) +
              ' · ' +
              esc(diff <= 0 ? mt('{t} under', { t: ms2(-diff) }) : mt('{t} over', { t: ms2(diff) })) +
              '</span>'
            : '<span class="ptm-lp">' + esc(mt('total {t}', { t: hms(x.t / 1000) })) + '</span>') +
          '</li>'
        );
      })
        .reverse()
        .join('');
    }
    // the panel: under the chip at the right (desktop), a bottom sheet on a phone (CSS, < 600 px)
    function place() {
      if (!panel) return;
      var a = chip && !chip.hidden && chip.isConnected ? chip.getBoundingClientRect() : null;
      var hd = a
        ? null
        : (typeof cfg.anchor === 'string' ? document.querySelector(cfg.anchor) : cfg.anchor) ||
          document.querySelector('header');
      var top = a ? a.bottom + 6 : hd ? Math.max(0, hd.getBoundingClientRect().bottom) + 6 : 12;
      panel.style.top = Math.round(top) + 'px';
      panel.style.setProperty('--ptm-top', Math.round(top) + 'px');
      panel.style.right = a ? Math.max(8, Math.round(innerWidth - a.right)) + 'px' : '12px';
    }
    function isOpen() {
      return !!panel && !panel.hidden;
    }
    function open() {
      build();
      if (!panel) return api;
      if (isOpen()) {
        focusFirst();
        return api;
      }
      PC.panels.closeOthers(closeQuiet);
      panel.hidden = false;
      chip.setAttribute('aria-expanded', 'true');
      draw(true);
      place();
      focusFirst();
      tick();
      return api;
    }
    function focusFirst() {
      var f = [$('.ptm-main'), $('[data-act="reset"]'), $('.ptm-x')].filter(function (b) {
        return b && !b.hidden && !b.disabled;
      })[0];
      if (f) f.focus({ preventScroll: true });
    }
    function close(back) {
      if (!isOpen()) return api;
      var had = panel.contains(document.activeElement);
      panel.hidden = true;
      chip.setAttribute('aria-expanded', 'false');
      if (back !== false && had) {
        var t =
          !chip.hidden && chip.isConnected
            ? chip
            : typeof cfg.returnFocus === 'function'
              ? cfg.returnFocus()
              : cfg.returnFocus
                ? document.querySelector(cfg.returnFocus)
                : null;
        if (t && t.focus) t.focus({ preventScroll: true });
      }
      tick();
      return api;
    }
    function closeQuiet() {
      close(false);
    }
    function toggle() {
      return isOpen() ? close() : open();
    }
    function onClick(e) {
      var b = e.target.closest('button');
      if (!b || !panel.contains(b) || b.disabled) return;
      if (b.dataset.mode) {
        setMode(b.dataset.mode);
        return;
      }
      if (b.dataset.pre) {
        setDur(+b.dataset.pre * 60);
        return;
      }
      var a = b.dataset.act;
      if (a === 'close') close();
      else if (a === 'main') {
        var s = status();
        if (s === 'ended') {
          gesture();
          goNext();
        } else startPause('panel');
        keepFocus();
      } else if (a === 'reset') {
        reset(null, 'panel');
        keepFocus();
      } else if (a === 'add1') add(60);
      else if (a === 'add5') add(300);
      else if (a === 'lap') lap();
    }
    // after Start / Reset the button under the focus may hide: the focus goes to the panel's first button
    function keepFocus() {
      setTimeout(function () {
        var a = document.activeElement;
        if (isOpen() && (!a || a === document.body || a.hidden || a.disabled || !panel.contains(a))) focusFirst();
      }, 0);
    }
    function onInput(e) {
      if (!e.target.classList.contains('ptm-h') && !e.target.classList.contains('ptm-m')) return;
      var h = Math.max(0, Math.min(23, Math.floor(+$('.ptm-h').value || 0))),
        m = Math.max(0, Math.min(59, Math.floor(+$('.ptm-m').value || 0)));
      setDur((h * 60 + m) * 60 || 60);
    }
    function onKey(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
        return;
      }
      var r = e.target.closest && e.target.closest('[role="radio"]');
      if (r && /^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Home|End)$/.test(e.key)) {
        var bs = [].slice.call($('.ptm-modes').querySelectorAll('[data-mode]')).filter(function (b) {
            return !b.disabled;
          }),
          i = bs.indexOf(r);
        if (!bs.length || i < 0) return;
        i =
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? bs.length - 1
              : (i + (/Left|Up/.test(e.key) ? -1 : 1) + bs.length) % bs.length;
        e.preventDefault();
        setMode(bs[i].dataset.mode);
        var nb = $('[data-mode="' + bs[i].dataset.mode + '"]');
        if (nb) nb.focus();
      }
      if (e.key === 'Enter' && (e.target.classList.contains('ptm-h') || e.target.classList.contains('ptm-m'))) {
        e.preventDefault();
        onInput(e);
        startPause('panel');
        keepFocus();
      }
    }
    // the second-by-second display: aligned to the next whole second, only while the page is visible and something shows it
    function tick() {
      if (tickT) {
        clearTimeout(tickT);
        tickT = 0;
      }
      if (!built || document.hidden || !started() || (!isOpen() && chip.hidden)) {
        draw();
        return;
      }
      draw();
      if (!st.start) return;
      // the next whole second of what is shown: the time left rounds up, overtime and a stopwatch round down
      var e = elapsed(),
        r = st.dur * 1000 - e,
        d = counts() ? (r > 0 ? r % 1000 || 1000 : 1000 - (-r % 1000)) : 1000 - (e % 1000);
      tickT = setTimeout(
        function () {
          tickT = 0;
          tick();
        },
        Math.max(20, Math.round(d) + 5)
      );
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        tick();
        wake();
        return;
      }
      // the page is shown again: drawn at once; an end that came while it was hidden (or a throttled timer) is caught up now
      check();
    });

    // ---- another tab of this page changed the timer
    function adopt(o, raw) {
      var was = chimeKey();
      st = o;
      lastRaw = raw || JSON.stringify(o);
      if (chimeKey() !== was) endShown = null;
      if (status() !== 'ended') {
        closeEnd();
        title(false);
        endShown = null;
      }
      if (!ringer()) unchime();
      schedule();
      draw(true);
      if (st.start && !st.ringer)
        setTimeout(function () {
          claim(false);
        }, Math.random() * 120);
    }
    PC.onStored(function (e) {
      if (e && e.key !== K && e.key !== null) return;
      var raw = null;
      try {
        raw = e ? (e.key === null ? null : e.newValue) : localStorage.getItem(K);
      } catch (x) {
        return;
      }
      if (raw === lastRaw) return;
      if (raw == null) return clearAll();
      var o = parse(raw);
      if (o) adopt(o, raw);
    });

    // ---- Clear This File's Browser Data… (the page core's 'clear' event): the timer as on a new page, in memory too, without saving
    function clearAll() {
      if (backNote) backNote.close('replaced');
      closeEnd();
      title(false);
      unchime();
      var m = st.mode;
      st = fresh(m);
      endShown = null;
      lastRaw = null;
      schedule();
      draw(true);
    }
    PC.onClear(function (info) {
      if (info && info.keys && info.keys.indexOf(K) < 0) return;
      clearAll();
      emit('clear');
    });
    if (SP && SP.pageData)
      SP.pageData({
        keys: [K],
        label: function () {
          var s = status();
          return s === 'running'
            ? mt('A running timer')
            : s === 'paused'
              ? mt('A paused timer')
              : s === 'ended'
                ? mt('A timer whose time is up')
                : mt("The timer's last duration");
        },
      });

    // ---- the keys: named in the page core's registry; the panel's own keys only while the focus is inside it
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

    // ---- ⋯ More: the host's menu gets the entry (no ellipsis: it opens without asking anything first)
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

    function stateOf() {
      var s = status(),
        e = elapsed();
      return {
        mode: st.mode,
        status: s,
        elapsed: Math.floor(e / 1000),
        remaining: counts() ? Math.ceil(remain() / 1000) : null,
        dur: st.dur,
        startedAt: st.startedAt,
        endsAt: s === 'running' && counts() ? endWall() : null,
        label: name(st.label),
        plan: st.plan
          ? st.plan.map(function (x) {
              return { label: name(x.label), min: x.min };
            })
          : null,
        task: st.plan ? task() : null,
        laps: st.laps.map(function (x, i) {
          return {
            t: Math.floor(x.t / 1000),
            split: Math.floor((x.t - (i ? st.laps[i - 1].t : 0)) / 1000),
            label: name(x.label),
          };
        }),
        phase: st.mode === 'pomo' ? st.phase : null,
        round: st.mode === 'pomo' ? st.round : null,
        ringer: ringer(),
        startedBy: st.startedBy || null,
        id: st.startId || null,
        key: K,
      };
    }
    api = {
      start: function (o) {
        return start(o, 'host');
      },
      pause: pause,
      resume: resume,
      reset: function (o) {
        return reset(o, 'host');
      },
      add: add,
      lap: lap,
      setStart: setStart,
      restore: restore,
      startPause: function () {
        return startPause('host');
      },
      next: goNext,
      mode: setMode,
      duration: function (min) {
        return setDur(min * 60);
      },
      state: stateOf,
      on: function (n, f) {
        (hooks[n] = hooks[n] || []).push(f);
        return function () {
          var a = hooks[n],
            i = a ? a.indexOf(f) : -1;
          if (i >= 0) a.splice(i, 1);
        };
      },
      open: open,
      close: close,
      toggle: toggle,
      isOpen: isOpen,
      chip: function () {
        build();
        return chip;
      },
      element: function () {
        build();
        return panel;
      },
      check: check,
      storageKey: K,
      text: mt,
      version: VERSION,
      _debug: function () {
        return {
          tick: !!tickT,
          event: !!evT,
          next: next(),
          chime: nodes.filter(function (n) {
            return !!n.frequency;
          }).length,
          ctx: ctx ? ctx.state : null,
          wake: !!wl,
          tab: TAB,
        };
      },
    };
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
