// time-is-up.js - the notice and the tab's title at the end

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
