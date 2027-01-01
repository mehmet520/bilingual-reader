// Read aloud, the player at the bottom: its buttons, speed, Speak Selection, the last error in words, the end of the text, the place in the text and
// the time left (progNow), the sleep timer, the keys while reading (ttsKey). ui() draws all of it. Uses: the other read-*.js files.

// The last error stays in the player with ⚠ (a note shown on the locked screen gets lost); a click clears it
// H-14: a read-aloud error in words of the interface language (the code stays in the tooltip); the time in its format
const ERRS = {
  'speech interrupted': 'The browser interrupted the speech. Press ▶ again.',
  'speech did not start': 'The speech engine of the browser did not start. Press ▶ again.',
  'not-allowed': 'The browser blocked the sound: tap or press a key to allow it.',
  'synthesis-failed': 'This voice could not read the text. Choose another voice in Audio Settings.',
  'synthesis-unavailable': 'This voice could not read the text. Choose another voice in Audio Settings.',
  'voice-unavailable': 'This voice could not read the text. Choose another voice in Audio Settings.',
  'language-unavailable': 'This voice could not read the text. Choose another voice in Audio Settings.',
  'audio-busy': 'The sound output is busy. Stop the other sound and press ▶ again.',
  'audio-hardware': 'The sound output is busy. Stop the other sound and press ▶ again.',
  network: 'The online voice could not be reached. Check the connection or choose a voice of this device.',
  'text-too-long': 'This sentence could not be read. Press ▶ to go on.',
  'invalid-argument': 'This sentence could not be read. Press ▶ to go on.',
  NotAllowedError: 'The browser blocked the sound: tap or press a key to allow it.',
  NotSupportedError: 'This voice or sound cannot be played here.',
  NetworkError: 'The sound could not be loaded (network).',
  AbortError: 'Reading was interrupted.',
};
const errMsg = (c) => T(ERRS[c] || 'Read aloud stopped ({e}).', { e: c });
function lastErr(n) {
  store.set('ttsErr', n + '\t' + new Date().toLocaleTimeString(UIL, { hour: '2-digit', minute: '2-digit' }));
  showErr();
}
function showErr() {
  const b = byId('pErr'),
    v = store.get('ttsErr');
  if (!b) return;
  b.hidden = !v;
  if (!v) {
    b.textContent = '';
    return;
  }
  const [c, tm] = v.split('\t');
  b.textContent = '⚠ ' + errMsg(c) + (tm ? ' · ' + tm : '');
  b.title = c;
}

// The player shows the state of the reading: its controls, the end of the text, the place in the text
function ui() {
  uiControls();
  uiEnd();
  uiProgress();
}
function uiControls() {
  const p = byId('player'),
    on = ttsOn || TS.st !== 'idle';
  document.body.classList.toggle('player', on);
  if (!on) return;
  const pl = byId('pPlay'),
    playing = TS.st === 'play';
  if (navigator.mediaSession && Object.keys(AUD).length)
    navigator.mediaSession.playbackState = playing ? 'playing' : TS.st === 'pause' ? 'paused' : 'none';
  pl.innerHTML = icon(playing ? 'pause' : 'play');
  pl.setAttribute('aria-label', T(playing ? 'Pause' : 'Play'));
  const r = rateOf(plLang());
  byId('pRate').value = r;
  if (document.activeElement !== byId('pRateN')) byId('pRateN').value = r;
  byId('pFollow').hidden = TS.st === 'idle' || TS.follow || !speakingEl;
  const n = repN() - 1,
    rp = byId('pRep');
  rp.hidden = n < 1;
  if (n > 0) rp.querySelector('.prn').textContent = ' ' + (TS.st !== 'idle' && TS.src ? TS.src.rep + '/' + n : n + '×');
  byId('pPrev').disabled = byId('pNext').disabled = !TS.src;
  byId('pStop').disabled = TS.st === 'idle';
  fillVoices();
  root.style.setProperty('--ph', p.offsetHeight + 'px');
}
// The end of the text is said in the player until the next play; ↻ Read Again starts the text again. ⇄ names the language reading moves to
function sayEnd(s) {
  byId('pEndT').textContent = T(s && s.pgEnd ? 'End of section' : 'End of text');
  byId('pEnd').hidden = false;
}
function uiEnd() {
  if (TS.st === 'play') byId('pEnd').hidden = true;
  const o = byId('pOther'),
    v = root.dataset.side;
  if (o) {
    o.hidden = !v;
    o.querySelector('.pol').textContent = v ? ' ' + otherLang().toUpperCase() : '';
  }
}
byId('pAgain')?.addEventListener('click', () => {
  byId('pEnd').hidden = true;
  const a = (onePage() && textNow()) || document.querySelector('main article');
  const p = a && a.querySelector('.v.on [data-p]');
  if (p) p.scrollIntoView({ block: 'center' });
  fromHere();
});

// ÖNERİ-257: the player shows where reading is in the text being read: "12 / 38 · −3:40" (time left only with recorded audio)
// and a thin line along its top edge; a click or tap on the line goes to that sentence.
const PU = { v: null, n: -1, U: null };
function textUnits(v) {
  if (PU.v === v && PU.U && PU.sd === sentDone) return PU.U;
  const U = [];
  blocksOf(v).forEach((b) => {
    if (b.tagName === 'PRE') return;
    unitsOf(b).forEach((u, k) => U.push({ b, k, u }));
  });
  PU.v = v;
  PU.U = U;
  PU.sd = sentDone;
  return U;
}
function progNow() {
  const x = ttsCur(),
    s = TS.src;
  if (!x || !s || s.L || !s.b || !s.b.isConnected) return null;
  const v = s.b.closest('.v');
  if (!v) return null;
  const U = textUnits(v);
  const i = U.findIndex((o) => o.b === s.b && o.k === s.k);
  if (i < 0) return null;
  let left = null;
  const A = AUD[x.lang];
  if (A && vSel(x.lang) === 'rec') {
    left = 0;
    for (let j = i; j < U.length; j++) {
      const c = A.t[U[j].u.text];
      if (!c) {
        left = null;
        break;
      }
      left += c[1] - c[0];
    }
    if (left != null) left /= rateOf(x.lang);
  }
  return { i, n: U.length, left, v, U };
}
const mmss = (t) => {
  t = Math.round(t);
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
};
function uiProgress() {
  const c = byId('pCount'),
    f = byId('pprogf'),
    g = byId('pprog');
  if (!c) return;
  const q = TS.st !== 'idle' && progNow();
  document.body.classList.toggle('pmini', TS.st === 'idle'); // ÖNERİ-268: one row until reading starts
  if (!q) {
    c.textContent = '';
    f.style.width = '0';
    g.hidden = true;
    return;
  }
  g.hidden = false;
  c.textContent = q.i + 1 + ' / ' + q.n + (q.left != null ? ' · −' + mmss(q.left) : '');
  f.style.width = ((q.i + 1) / q.n) * 100 + '%';
  g.setAttribute('aria-valuemax', q.n);
  g.setAttribute('aria-valuenow', q.i + 1);
  g.setAttribute('aria-valuetext', c.textContent);
}
function progGo(q, j) {
  j = Math.max(0, Math.min(q.n - 1, j));
  const o = q.U[j],
    s = TS.src;
  s.alt = 0;
  s.P = null;
  s.b = o.b;
  s.U = null;
  s.k = o.k;
  if (s.unit !== 'all') s.rep = 0;
  if (TS.st === 'play') ttsPlay();
  else {
    if (TS.u) {
      TS.gen++;
      TS.u = null;
      audStop();
    }
    ttsHi(ttsCur());
    savePos(ttsCur());
    ui();
  }
}
byId('pprog').addEventListener('click', (e) => {
  const q = progNow();
  if (!q) return;
  const r = byId('pprog').getBoundingClientRect();
  progGo(q, Math.floor(((e.clientX - r.left) / r.width) * q.n));
});
byId('pprog').addEventListener('keydown', (e) => {
  const q = progNow();
  if (!q) return;
  const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
  if (d == null && e.key !== 'Home' && e.key !== 'End') return;
  e.preventDefault();
  e.stopPropagation();
  progGo(q, e.key === 'Home' ? 0 : e.key === 'End' ? q.n - 1 : q.i + d);
});

// ÖNERİ-259: sleep timer (not kept: every reading starts with Off). 15 / 30 min: reading pauses at the end of the sentence read when the
// time is up; When Text Ends: it pauses when reading would go on into the next text. ▶ goes on from there.
const SLEEP = { m: '0', until: 0 };
function sleepUi() {
  byId('pSleep')
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-checked', b.dataset.m === SLEEP.m));
  byId('pSleepT').textContent = SLEEP.until
    ? T('Pauses at {t}', { t: new Date(SLEEP.until).toLocaleTimeString(UIL, { hour: '2-digit', minute: '2-digit' }) })
    : '';
}
byId('pSleep')
  .querySelectorAll('button')
  .forEach((b) =>
    b.addEventListener('click', () => {
      SLEEP.m = b.dataset.m;
      SLEEP.until = /^\d+$/.test(SLEEP.m) && SLEEP.m !== '0' ? Date.now() + SLEEP.m * 60000 : 0;
      sleepUi();
    })
  );
sleepUi();

if (window.ResizeObserver)
  new ResizeObserver(() => root.style.setProperty('--ph', byId('player').offsetHeight + 'px')).observe(byId('player'));
// Player buttons take no focus or text selection with the mouse (so a selection can be read, the space key does not go to the button)
const pBtn = (id, f) => {
  const b = byId(id);
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', f);
};
pBtn('pPrev', () => navSent(-1));
pBtn('pNext', () => navSent(1));
pBtn('pPlay', () => toggleSpeak());
pBtn('pStop', () => userStop());
pBtn('pSel', () => readSel());
pBtn('pOther', () => ttsOther());
pBtn('pErr', () => {
  store.set('ttsErr', '');
  showErr();
});
// Bring back hidden voices: the broken list and the error counter are cleared, the list is rebuilt; the button is hidden while the list is empty
pBtn('pVreset', () => {
  store.set('ttsBroken', '{}');
  store.set('ttsFail', '{}');
  TS.skip.clear();
  if (hasTTS) speechSynthesis.getVoices();
  fillVoices(true);
  note(
    ((n) => (n === 1 ? T('Voice list reloaded (1 voice).') : T('Voice list reloaded ({n} voices).', { n })))(
      hasTTS ? voicesOf(plLang()).length : 0
    )
  );
});
showErr();
pBtn('pFollow', () => {
  TS.follow = true;
  if (speakingEl) ttsFollow(speakingEl);
  ui();
});
pBtn('pRateM', () => rStep(-0.1));
pBtn('pRateP', () => rStep(0.1));
pBtn('pRep', () => openTools('audio'));
pBtn('pSet', () => {
  if (SET.isOpen()) SET.close();
  else openTools('audio');
});
byId('pRate').addEventListener('input', (e) => {
  byId('pRateN').value = e.target.value;
});
byId('pRate').addEventListener('change', (e) => setRate(parseFloat(e.target.value)));
byId('pRateN').addEventListener('change', (e) => {
  setRate(parseFloat(e.target.value));
  pblur(e.target);
});
byId('pVoice').addEventListener('change', (e) => {
  const l = plLang();
  if (AUD[l] && vSel(l) === 'rec' && e.target.value !== 'rec' && store.get('recNote') !== '1') {
    store.set('recNote', '1');
    note(T('Only the recorded voice reads on with the screen locked; this voice stops when the screen locks.'));
  }
  store.set(AUD[l] ? FK('voice:' + l) : 'ttsVoice:' + l, e.target.value);
  pblur(e.target);
  fillVoices(true);
  if (TS.st === 'play') ttsPlay();
});
// what a change of these settings does to the reading going on: Both languages off ends the other column's turn, Continuous reading on takes the
// limit of one sentence away; Repeat shows in the player
SET.on('bothLanguages', (on) => {
  const s = TS.src;
  if (s && !on && s.alt) {
    s.alt = 0;
    s.P = null;
  }
});
SET.on('continuous', (on) => {
  if (on && TS.src) TS.src.lim = null;
});
['repeat', 'repeatTimes'].forEach((k) => SET.on(k, () => ui()));
if (hasTTS) speechSynthesis.addEventListener?.('voiceschanged', () => fillVoices(true));
// With a selection the player shows "Speak Selection"; on touch the selection can get lost when the button is pressed, the last selection is kept for 1.5 s
document.addEventListener('selectionchange', () => {
  const i = selInfo(),
    b = byId('pSel');
  clearTimeout(TS.selT);
  if (i) {
    TS.sel = i;
    if (b.hidden) {
      b.hidden = false;
      ui();
    }
  } else
    TS.selT = setTimeout(() => {
      TS.sel = null;
      if (!b.hidden) {
        b.hidden = true;
        ui();
      }
    }, 1500);
});

// Keys: space play/pause while the player is visible; ← → ↑ ↓ and + / − only while reading (else scrolling and text size)
function ttsKey(e, k) {
  const act = TS.st !== 'idle',
    pl = document.body.classList.contains('player');
  if (
    ['pageup', 'pagedown', 'home', 'end'].includes(k) ||
    (TS.st !== 'play' && (k === 'arrowup' || k === 'arrowdown')) ||
    (k === ' ' && (!pl || !act))
  ) {
    manualScroll(e);
    return false;
  }
  if (k === ' ') {
    if (e.target.closest?.('button,summary,a')) return false;
    e.preventDefault();
    toggleSpeak();
    return true;
  }
  if (!act) return false;
  const n = { arrowleft: [-1], arrowright: [1], arrowup: [-1, 1], arrowdown: [1, 1] }[k];
  if (n) {
    e.preventDefault();
    navSent(n[0], !!n[1]);
    return true;
  }
  return false;
}

// Reset: the voices and the sleep timer (the rows are applied by their own listeners, SET.on)
RESETKEYS.push('ttsBroken', 'ttsFail', /^ttsRate:|^ttsVoice:|^f:.*:voice:/);
RESET.push(() => {
  TS.skip.clear();
  fillVoices(true);
  SLEEP.m = '0';
  SLEEP.until = 0;
  sleepUi();
  ui();
});
