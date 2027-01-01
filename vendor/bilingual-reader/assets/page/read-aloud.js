// Read aloud, the reading itself: the units read one after another (unitsOf; audio_texts.mjs asks it for the sentences to record), the queue (TS.src, ttsStep),
// start, pause, go on and stop, repeat, pause between sentences, both languages in turn, the place kept for the next time, the reading that follows a change of the column (TTSH).
// Uses: sentences.js, two-languages.js; the other read-*.js files: voices, recorded audio, the highlight, the player.

setRow('audio:on', {
  key: 'readAloud',
  id: 'tts',
  type: 'switch',
  default: true,
  label: 'Read aloud',
  tip: 'Reads a clicked sentence aloud and shows a player at the bottom. ▶ goes on after a pause; after Stop it starts at the reading line. R reads from the reading line to the end (with text selected: the selection), Alt+click from that sentence, Space bar plays / pauses while reading, Esc stops. Uses the voices of this device.',
});
setRow('audio:order', {
  key: 'continuous',
  id: 'pContin',
  type: 'switch',
  default: true,
  label: 'Continuous reading',
  tip: 'Reads on to the end of the text; off: a click reads only that sentence or paragraph',
});
setRow('audio:order', {
  key: 'bothLanguages',
  id: 'pBoth',
  type: 'switch',
  default: false,
  label: 'Both languages',
  showIf: twoOn,
  tip: 'Reads each sentence in the column where reading started, then in the other column (needs a second language); X swaps the order',
});
setRow('audio:order', {
  key: 'toDocumentEnd',
  id: 'pDocEnd',
  type: 'switch',
  default: false,
  label: 'Read to the end of the document',
  showIf: (get) => TEXTS.length > 1 && get('view') === 'single',
  tip: 'Reads on into the next sections up to the end of the document in View Single Page; off: stops at the end of the section shown',
});
setRow('audio:gap', {
  key: 'pause',
  id: 'pGapOn',
  type: 'switch',
  default: false,
  label: 'Pause between sentences',
  tip: 'Adds silence after each sentence, also between repeats (off: no pause)',
});
setRow('audio:gap', {
  key: 'pauseLength',
  id: 'pGapN',
  type: 'number',
  min: 0.3,
  step: 0.1,
  default: 1,
  unit: 's',
  label: 'Pause length',
  showIf: (get) => get('pause'),
  tip: 'Leaves time to repeat or think after each sentence: the silence in seconds, at least 0.3',
});
setRow('audio:repeat', {
  key: 'repeat',
  id: 'pRepOn',
  type: 'switch',
  default: false,
  label: 'Repeat',
  tip: 'Reads again: a clicked sentence or paragraph, a selection; with Continuous reading each sentence (or paragraph) before moving on. The number is how many extra times (1 = read twice).',
});
setRow('audio:repeat', {
  key: 'repeatTimes',
  id: 'pRepN',
  type: 'number',
  min: 1,
  step: 1,
  default: 1,
  unit: '×',
  label: 'Extra times',
  showIf: (get) => get('repeat'),
  tip: 'Sets how many extra times (at least 1; 1 = read twice)',
});
setRow('audio:repeat', {
  key: 'repeatWhat',
  id: 'pRepU',
  type: 'segmented',
  wrap: true,
  default: 'each',
  options: [
    ['each', 'Each Sentence', 'Reads each sentence again before moving on'],
    ['whole', 'Start to End', 'Reads to the end, then starts again from the same point'],
  ],
  label: 'What is repeated',
  showIf: (get) => get('repeat') && get('continuous'),
  tip: 'Decides what is read again: each sentence before reading moves on, or everything from the starting point to the end',
});
SET.migrate({
  tts: was.on('readAloud'),
  ttsCont: was.on('continuous'),
  ttsBoth: was.off('bothLanguages'),
  ttsDocEnd: was.off('toDocumentEnd'),
  ttsGapOn: was.off('pause'),
  ttsGap: (raw) => {
    const g = parseFloat(raw);
    return g > 0
      ? Object.assign({ pauseLength: Math.max(0.3, g) }, store.get('ttsGapOn') === null ? { pause: true } : {})
      : {};
  },
  ttsRep: was.off('repeat'),
  ttsRepX: was.num('repeatTimes'),
  ttsRepN: (raw) =>
    store.get('ttsRepX') === null ? { repeatTimes: Math.max(1, Math.round(parseFloat(raw) || 2) - 1) } : {},
  ttsRepAll: (raw) => ({ repeatWhat: raw === '1' ? 'whole' : 'each' }),
});
if (LANGS.length > 1) setKey('x', () => ttsOther(), 'otherColumn', 'Other column');
setKey(
  'r',
  () => {
    if (selInfo()) readSel();
    else fromHere();
  },
  'read',
  'Read aloud'
);

// Read aloud: each sentence is a separate utterance
// (SpeechSynthesisUtterance), the next starts on onend: Chrome/Edge cut a long utterance at ~15 s, onboundary does not fire with every voice.
// Pause = cancel + remember the position, resume = the same sentence from its start (pause()/resume() are unreliable in browsers). After cancel
// a new speak waits ~80 ms (Safari dropped events); the first speak runs inside the click/key handler (iOS speaks only on a user gesture).
// Voice: the voice chosen for the language; if none chosen autoVoice (a high-quality voice, male first).
// Triggers: click on a sentence (to the end with Continuous on), click on an empty spot of a paragraph (from its start), Alt+click and R (from the reading
// line to the end), selection + S, ▶ (from where it stopped). Speed and voice are a shared per-language preference; the last sentence read is saved per file.
// Repeat: TS.src.unit is the reading unit 's' sentence, 'b' paragraph, 'all' the whole reading; TS.src.rep counts the readings of the unit (from 0).
const TS = {
  st: 'idle',
  src: null,
  u: null,
  gen: 0,
  timer: 0,
  vt: 0,
  cx: 0,
  follow: true,
  wl: null,
  lastUnit: 's',
  sel: null,
  selT: 0,
  skip: new Set(),
};
let ttsOn = SET.get('readAloud'),
  speakingEl = null,
  hlEls = [];

// Reading unit: the sentence span; in a block whose sentences could not be split the block's text is split into sentences, the highlight stays on the block
// A sentence without letters or digits (a mark like (＊＊)) is not read and not saved (Microsoft voices gave no sound, the macOS voice read it)
const sayable = (t) => /[\p{L}\p{N}]/u.test(t);
// A sentence marked on its own as another language (span[lang], meta.json block_langs) is read with its own voice
const sLang = (x, l) => {
  const t = x.textContent.trim(),
    s = [...x.querySelectorAll('span[lang]')].find((s) => s.textContent.trim() === t);
  return s ? s.lang.slice(0, 2) : l;
};
// A run in another language inside a sentence (span.ol that is not the whole sentence, meta.json block_langs "s"): the sentence is
// read in parts, each with its own voice; the highlight stays on the sentence. Recorded audio takes the same parts (audio_texts.mjs).
function partsOf(x, l) {
  const R = [...x.querySelectorAll('span.ol[lang]')].filter(
    (s) =>
      s.lang.slice(0, 2) !== l && s.textContent.trim() !== x.textContent.trim() && !s.parentElement.closest('span.ol')
  );
  if (!R.length) return null;
  const out = [],
    r = document.createRange();
  const add = (n, lang) => {
    const d = document.createElement('span');
    d.appendChild(n);
    const t = cleanText(d).replace(/^[ "“”„«»]+|[ "“”„«»]+$/g, '');
    if (t && sayable(t)) out.push({ text: t, lang });
  };
  r.setStart(x, 0);
  for (const s of R) {
    r.setEndBefore(s);
    add(r.cloneContents(), l);
    add(s.cloneNode(true), s.lang.slice(0, 2));
    r.setStartAfter(s);
  }
  r.setEnd(x, x.childNodes.length);
  add(r.cloneContents(), l);
  return out;
}
function unitsOf(b) {
  const l = langOf(b),
    S = sp(b);
  if (ayWhole(b)) {
    const t = cleanText(b);
    return t ? [{ el: b, b, text: t, lang: l }] : [];
  }
  if (S.length)
    return S.flatMap((x) => {
      const P = partsOf(x, l);
      return P
        ? P.map((p) => ({ el: x, b, text: p.text, lang: p.lang }))
        : [{ el: x, b, text: cleanText(x), lang: sLang(x, l) }];
    }).filter((u) => u.text && sayable(u.text));
  return PC.sentences
    .cut(cleanText(b), l)
    .filter(sayable)
    .map((text) => ({ el: b, b, text, lang: l }));
}
const blocksOf = (v) => [...v.querySelectorAll('[data-p]')];
// Next/previous text: the same column (left = .v.on, right = .v.side); hidden texts (filtered out by search, empty) are skipped
function nextCol(v, d) {
  const role = v.classList.contains('side') ? 'side' : 'on',
    arts = [...document.querySelectorAll('main article')].filter((a) => !a.classList.contains('hidden'));
  for (let i = arts.indexOf(v.closest('article')) + d; i >= 0 && i < arts.length; i += d) {
    const w = arts[i].querySelector(':scope>.v.' + role) || arts[i].querySelector(':scope>.v.on');
    if (w) return w;
  }
  return null;
}
function blkStep(b, d) {
  let v = b.closest('.v'),
    L = blocksOf(v),
    i = L.indexOf(b) + d;
  for (;;) {
    if (i >= 0 && i < L.length) {
      if (L[i].tagName !== 'PRE' && unitsOf(L[i]).length) return L[i];
      i += d;
      continue;
    }
    v = nextCol(v, d);
    if (!v) return null;
    L = blocksOf(v);
    i = d > 0 ? 0 : L.length - 1;
  }
}
// Queue: the document (block + sentence order; lim 's' / 'b' = only this sentence / paragraph) or a list (selection, second-language line)
function ttsCur() {
  const s = TS.src;
  if (!s) return null;
  if (s.alt) {
    const q = s.P && s.P[s.pi];
    if (q && q.el && q.el.isConnected) return q;
    s.alt = 0;
    s.P = null;
  }
  if (s.L) return s.L[s.i] || null;
  if (!s.b.isConnected) return null;
  const U = s.U || (s.U = unitsOf(s.b));
  return U[Math.min(s.k, U.length - 1)] || null;
}
function ttsStep(d, auto, s = TS.src) {
  if (!s) return false;
  if (s.L) {
    if (s.i + d < 0 || s.i + d >= s.L.length || (auto && s.lim)) return false;
    s.i += d;
    return true;
  }
  if (auto && s.lim === 's') return false;
  const U = s.U || (s.U = unitsOf(s.b));
  if (s.k + d >= 0 && s.k + d < U.length) {
    s.k += d;
    return true;
  }
  if (auto && s.lim === 'b') return false;
  const b = blkStep(s.b, d);
  if (!b) return false;
  // Single page: continuous reading and repeat only on the page on screen; at the end of the page it stops or repeats from the start
  if (auto && onePage() && !SET.get('toDocumentEnd') && b.closest('article') !== s.b.closest('article')) {
    s.pgEnd = 1;
    return false;
  }
  s.b = b;
  s.U = null;
  s.k = d > 0 ? 0 : unitsOf(b).length - 1;
  return true;
}
function stepBlk(d) {
  const s = TS.src;
  if (!s || s.L) return ttsStep(d);
  const b = blkStep(s.b, d);
  if (!b) return false;
  s.b = b;
  s.U = null;
  s.k = 0;
  return true;
}
const plLang = () => ttsCur()?.lang || root.dataset.lang || 'en',
  contOn = () => SET.get('continuous');
const rateOf = (l) => {
  const r = parseFloat(store.get('ttsRate:' + l));
  return r > 0 ? r : 1;
};

// from: start inside the sentence (when the speed changes while reading, from the word reached; TS.boff + last onboundary position TS.bi)
function sayCur(from = 0) {
  clearTimeout(TS.timer);
  const x = ttsCur();
  if (!x) {
    stopSpeak();
    return;
  }
  ttsHi(x);
  savePos(x, false);
  if (!from && audSay(x)) return;
  const u = new SpeechSynthesisUtterance(from ? x.text.slice(from) : x.text),
    v = voiceFor(x.lang),
    g = ++TS.gen,
    r = rateOf(x.lang);
  u.lang = v ? v.lang : LOCALE[x.lang] || x.lang;
  if (v) u.voice = v;
  TS.boff = from;
  TS.bi = 0;
  u.onboundary = (e) => {
    if (g === TS.gen && e.name !== 'sentence') TS.bi = e.charIndex;
  };
  // No upper limit for the speed: the browser lowers it to its own limit (Web Speech at most 10); if setting it throws it reads at 10
  try {
    u.rate = r;
  } catch (e) {
    u.rate = Math.min(r, 10);
    note(T('This browser cannot read at ×{r}; reading at ×{a}.', { r, a: u.rate }));
  }
  u.onstart = () => {
    if (g === TS.gen) {
      clearTimeout(TS.vt);
      TS.kick = false;
    }
    if (v) vStarted(v);
  };
  u.onend = () => {
    clearTimeout(TS.vt);
    if (g === TS.gen) {
      TS.u = null;
      TS.ir = 0;
      savePos(x, true);
      adv();
    }
  };
  // With our own cancels (halt, restart, speed) TS.gen is increased first, so this point is not reached. 'interrupted' on the same utterance comes from the browser itself:
  // Edge on the Mac cut the first utterance right after it started (measured: 2 ms after start, without the page calling cancel); the button
  // stayed ⏸ and no sound came. It is retried at most 2 times from the same place, then reading pauses and shows ⚠
  u.onerror = (e) => {
    if (g !== TS.gen) return;
    clearTimeout(TS.vt);
    TS.u = null;
    if (e.error === 'interrupted' || e.error === 'canceled') {
      if (TS.st !== 'play') return;
      if ((TS.ir = (TS.ir || 0) + 1) <= 2) {
        TS.cx = Date.now();
        TS.timer = setTimeout(() => {
          if (TS.st === 'play') sayCur(TS.boff || 0);
        }, 150);
        return;
      }
      TS.ir = 0;
      lastErr('speech interrupted');
      note(T('The browser interrupted the speech. Press ▶ again.'));
      pauseSpeak();
      return;
    }
    if (v && e.error === 'synthesis-failed') {
      vFail(v, e.error);
      return;
    }
    lastErr(e.error);
    note(errMsg(e.error));
    pauseSpeak();
  };
  // A voice that does not start: if onstart does not come within 3 s and the browser is not speaking it counts as broken; not tried while the page is hidden
  // After stop → play the Chrome/Edge speech engine sometimes did not start the new utterance (▶ sometimes played only after ⏸ ▶):
  // if it does not start within 1.5 s the engine is restarted once (cancel + the same sentence), if that fails too a voice error after 3 s
  clearTimeout(TS.vt);
  TS.vt = setTimeout(
    () => {
      if (g !== TS.gen || TS.u !== u || TS.st !== 'play' || document.visibilityState !== 'visible') return;
      if (!TS.kick) {
        TS.kick = true;
        TS.u = null;
        TS.gen++;
        speechSynthesis.cancel();
        TS.cx = Date.now();
        TS.timer = setTimeout(() => {
          if (TS.st === 'play') sayCur();
        }, 120);
        return;
      }
      // If the speech engine is stuck (Chrome/Edge: speaking true but no sound; ▶ showed ⏸, no sound and no Follow)
      // the button must not lie: the engine is reset, reading pauses, ⚠; without a voice or with the engine idle a voice error
      TS.kick = false;
      TS.u = null;
      if (v && !speechSynthesis.speaking) {
        vFail(v, 'did not start in time');
        return;
      }
      speechSynthesis.cancel();
      TS.cx = Date.now();
      lastErr('speech did not start');
      note(T('The speech engine of the browser did not start. Press ▶ again.'));
      pauseSpeak();
    },
    // An online voice starts late over the network (measured: cut at 1.5 s it never started): 4 s, 6 s after a restart
    v && v.localService === false ? (TS.kick ? 6000 : 4000) : TS.kick ? 3000 : 1500
  );
  // An engine left paused (seen in Chrome even without a pause() call) is resumed first
  TS.u = u;
  if (speechSynthesis.paused) speechSynthesis.resume();
  speechSynthesis.speak(u);
  ui();
}

// Repeat: the number is the count of extra readings, 1 = repeat once (read twice), default 1; repN is the total number of readings
// (1 with Repeat off). An old saved value (ttsRepN, total) is moved once to ttsRepX (total - 1). Wait (0 with Pause off); shared preferences.
const repX = () => Math.round(SET.get('repeatTimes'));
const repN = () => (SET.get('repeat') ? 1 + repX() : 1);
// An unsaved wait = the default shown (1 s; otherwise 0 was used until the value was first changed)
// Pause = the TOTAL silence between sentences (including the natural gap in the recording); at least 0.3 s
const gapS = () => (SET.get('pause') ? SET.get('pauseLength') : 0);
// End of the unit: sentence every utterance; paragraph at its last sentence (list: at the last item); whole reading when it cannot advance. Start: the paragraph's first
// sentence, in a whole reading the place where it started (TS.src.st).
function unitEnd(s) {
  if (s.unit === 's') return true;
  if (s.unit === 'b') return s.L ? s.i >= s.L.length - 1 : s.k >= (s.U || unitsOf(s.b)).length - 1;
  return !ttsStep(1, true, { ...s });
}
function unitStart(s) {
  if (s.unit === 's') return;
  if (s.L) {
    s.i = s.unit === 'b' ? 0 : s.st.i;
    return;
  }
  if (s.unit === 'b') {
    s.k = 0;
    return;
  }
  s.b = s.st.b;
  s.U = null;
  s.k = s.st.k;
}
function begin(s, cont) {
  s.unit = cont && SET.get('repeatWhat') === 'whole' ? 'all' : TS.lastUnit;
  s.rep = 0;
  s.st = { b: s.b, k: s.k, i: s.i };
}
// When an utterance ends: back to the unit's start if it was not read N times yet, else to the next utterance (the counter is zero in a new unit). The wait comes after every utterance,
// between repeats too. iOS may block a speak after a timer, to be tried on a device.
// The end of the reading: said in a note at the end of a section, and in the player until the next play
function readEnd(s) {
  if (s.pgEnd) note(T('End of section'));
  stopSpeak();
  sayEnd(s);
  return false;
}
function advOne(s) {
  const end = unitEnd(s);
  if (end && s.rep < repN() - 1) {
    s.rep++;
    unitStart(s);
  } else {
    if (!ttsStep(1, true)) return readEnd(s);
    if (end && s.unit !== 'all') s.rep = 0;
  }
  return true;
}
// Reading in both languages (Both languages): after the sentence group being read its counterpart in the other column (same
// data-g; the whole paragraph in a paragraph whose sentences do not match), then the next group. The first column read is the column where reading started; X changes the order
// too. Voice, Pause, Repeat (together with the unit's counterpart) follow the existing rules. s.alt: the counterpart is being read, s.P/s.pi the counterpart units.
const bothOn = (s) => SET.get('bothLanguages') && !!root.dataset.side && !!s && !!(s.L ? s.L[0] && s.L[0].el : s.b);
const grpOf = (u) =>
  u && u.el && u.el.classList && u.el.classList.contains('s') && (u.el.closest('.sm') || u.el.classList.contains('ilc'))
    ? u.el.dataset.g
    : null;
const prim = (s) => (s.L ? [s.L, s.i] : [s.U || (s.U = unitsOf(s.b)), s.k]);
function chunkEnd(s) {
  const [A, i] = prim(s),
    g = grpOf(A[i]);
  return g == null ? i >= A.length - 1 : !(i + 1 < A.length && grpOf(A[i + 1]) === g);
}
function chunkStart(A, i) {
  const g = grpOf(A[i]);
  if (g == null) return 0;
  let j = i;
  while (j > 0 && grpOf(A[j - 1]) === g) j--;
  return j;
}
function partnerOf(s) {
  const [A, i] = prim(s),
    x = A[i];
  if (!x || !x.el) return null;
  const a = x.el.closest('article');
  if (!a) return null;
  const ic = x.el.closest('.ilc'),
    P = ic ? ic.dataset.ilp : (x.b || x.el.closest('[data-p]'))?.dataset.p,
    g = grpOf(x);
  if (P == null) return null;
  let blk = null;
  if (ic) blk = a.querySelector(':scope>.v.on [data-p="' + P + '"]');
  else {
    const w = x.el.closest('.v.side') ? a.querySelector(':scope>.v.on') : a.querySelector(':scope>.v.side');
    if (w) blk = w.querySelector('[data-p="' + P + '"]');
    else {
      const ics = [...a.querySelectorAll('.ilc[data-ilp="' + P + '"]')],
        one = (e) => ({ el: e, text: cleanText(e), lang: langOf(e) });
      if (!ics.length) return null;
      if (g != null) {
        const t = ics.find((e) => e.classList.contains('s') && e.dataset.g === g);
        if (t) return [one(t)];
      }
      blk = ics.find((e) => !e.classList.contains('s')) || null;
      if (!blk) return ics.map(one).filter((u) => u.text);
    }
  }
  if (!blk) return null;
  const U = unitsOf(blk);
  if (!U.length) return null;
  if (g != null) {
    const G = U.filter((u) => grpOf(u) === g);
    return G.length ? G : null;
  }
  return U;
}
function advBoth(s) {
  if (s.alt) {
    if (s.pi < s.P.length - 1) {
      s.pi++;
      return true;
    }
    s.alt = 0;
    s.P = null;
    const end = unitEnd(s);
    if (end && s.rep < repN() - 1) {
      s.rep++;
      unitStart(s);
      if (s.unit === 's') {
        const [A, i] = prim(s),
          j = chunkStart(A, i);
        if (s.L) s.i = j;
        else s.k = j;
      }
      return true;
    }
    if (!ttsStep(1, true)) return readEnd(s);
    if (end && s.unit !== 'all') s.rep = 0;
    return true;
  }
  if (!chunkEnd(s)) {
    if (s.L) s.i++;
    else s.k++;
    return true;
  }
  const P = partnerOf(s);
  if (P && P.length) {
    s.alt = 1;
    s.P = P;
    s.pi = 0;
    return true;
  }
  return advOne(s);
}
function advNext() {
  if (TS.st !== 'play') return;
  const s = TS.src;
  if (!s) {
    stopSpeak();
    return;
  }
  if (!(bothOn(s) ? advBoth(s) : advOne(s))) return;
  // If Pause is not longer than the natural gap in the recording the audio flows without stopping. While visible the audio stops at the end of speech; wait = Pause - the next
  // sentence's leading pad (the silence the listener hears adds up to Pause)
  const x = ttsCur(),
    au = audClip(x),
    g = gapS(),
    w = g - (au ? padSum(x.lang) : 0);
  // Language switch: the previous recording's trailing pad is not played (the decision is at the end of speech), the new sentence started with its leading pad only
  // (gap 0.19 s, 0.40-0.49 within one language). It waits for the trailing pad; with the screen locked in the previous language's silence region (audGap)
  const sw = au && AU.last && AU.el && AU.lang && AU.lang !== x.lang ? padTail(AU.lang) : 0;
  if (w < 0.02) {
    if (sw < 0.02) {
      sayCur();
      return;
    }
    ttsHi(x);
    ui();
    if (document.visibilityState !== 'visible' && audGap(sw)) return;
    TS.timer = setTimeout(() => {
      if (TS.st === 'play') sayCur();
    }, sw * 1000);
    return;
  }
  // Wait: while the page is visible the audio stops, the wait runs on a timer (while playing in the silence region iOS let the next sentence
  // be heard); with the screen locked (page hidden) a silence region so the audio does not stop
  ttsHi(x);
  ui();
  if (au && AU.el && AU.lang === x.lang && document.visibilityState !== 'visible' && audGap(w)) return;
  TS.timer = setTimeout(
    () => {
      if (TS.st === 'play') sayCur();
    },
    (au ? Math.max(0, g - (padSum(x.lang) - padTail(x.lang))) : g) * 1000
  );
}
// on to the next utterance; the sleep timer pauses the reading there when its time is up or the text has ended
function adv() {
  const x0 = ttsCur(),
    a = x0 && x0.el && x0.el.closest('article');
  advNext();
  if (TS.st !== 'play' || SLEEP.m === '0') return;
  const x1 = ttsCur(),
    b = x1 && x1.el && x1.el.closest('article');
  if ((SLEEP.until && Date.now() >= SLEEP.until) || (SLEEP.m === 'end' && a && b && a !== b)) {
    pauseSpeak();
    note(T('Sleep timer: reading paused.'));
    SLEEP.m = '0';
    SLEEP.until = 0;
    sleepUi();
  }
}
function ttsPlay() {
  const x = ttsCur(),
    au = audClip(x);
  if (!x) return;
  // If the engine speaks while we have no utterance or an utterance is pending (stuck) it is cleared first, the new utterance after 80 ms
  if (!au && hasTTS && !TS.u && (speechSynthesis.speaking || speechSynthesis.pending)) {
    speechSynthesis.cancel();
    TS.cx = Date.now();
  }
  if (!au && noVoice(x.lang)) return;
  TS.st = 'play';
  tapOff();
  wake(true);
  clearTimeout(TS.timer);
  // No wait with recorded audio: iOS accepts the first play() only inside a touch
  const wait = au ? 0 : TS.u ? 80 : Math.max(0, 80 - (Date.now() - TS.cx));
  if (TS.u) {
    TS.gen++;
    TS.u = null;
    audStop();
    if (hasTTS) speechSynthesis.cancel();
    TS.cx = Date.now();
  }
  if (wait) {
    ttsHi(x);
    ui();
    TS.timer = setTimeout(() => {
      if (TS.st === 'play') sayCur();
    }, wait);
  } else sayCur();
}
// All reading timers (wait, sentence end, start watchers)
function clrTimers() {
  clearTimeout(TS.timer);
  clearTimeout(TS.vt);
  clearTimeout(AU.timer);
  clearTimeout(AU.kt);
}
function halt() {
  tapOff();
  audStop();
  TS.kick = false;
  TS.gen++;
  TS.u = null;
  clrTimers();
  if (hasTTS) {
    speechSynthesis.cancel();
    TS.cx = Date.now();
  }
  wake(false);
}
function pauseSpeak() {
  tapOff();
  if (TS.st !== 'play') return;
  if (TS.u && (TS.u.aud || TS.u.gap) && AU.el) {
    clrTimers();
    TS.st = 'pause';
    audPause(AU.el);
    wake(false);
    ui();
    return;
  }
  halt();
  TS.st = 'pause';
  ui();
}
function stopSpeak() {
  halt();
  TS.skip.clear();
  TS.st = 'idle';
  TS.src = null;
  ttsHi(null);
  ui();
}
// A stop by the user (■, Esc, lock screen ■) clears the reading position: the next ▶ starts from the reading line. The reading's own
// end does not clear the position (▶ from the next sentence).
function userStop() {
  const was = TS.st !== 'idle';
  stopSpeak();
  if (was) store.set(FK('ttsPos'), '');
}
function toggleSpeak() {
  if (TS.st === 'play') pauseSpeak();
  else playOn();
}
// ⏮ ⏭ and arrows: in a new unit the repeat counter starts from zero (in a whole reading the pass count is kept)
// Moving reading to the other column (X, ⇄): it goes on in the other language from the same sentence of the same paragraph (sentence group data-g);
// while audio plays with that language's voice (with recorded audio that language's timing table), while paused only the reading position moves. On a narrow screen
// the "other column" is the second-language line under the paragraph/sentence.
// Follow does not change: X does not start playing; with Follow off the page does not scroll
function ttsOther() {
  const s = TS.src,
    x = ttsCur();
  if (!s || !x || !x.el) {
    note(T('Nothing is being read.'));
    return;
  }
  // Reading in both languages: while the counterpart is read X moves reading to the other column and the counterpart's column becomes the first column (the order changes); on a narrow screen
  // (second-language line) only the position changes. While the first column is read X takes the path below: the other column becomes the first column.
  if (bothOn(s)) {
    const go = () => {
      if (TS.st === 'play') ttsPlay();
      else {
        if (TS.u) {
          TS.gen++;
          TS.u = null;
          audStop();
        }
        ttsHi(ttsCur());
        ui();
      }
    };
    if (s.alt) {
      if (x.el.closest('.ilc')) {
        s.alt = 0;
        s.P = null;
        go();
        return;
      }
      const b = x.b || x.el.closest('[data-p]'),
        U = b && unitsOf(b);
      if (!U || !U.length) return;
      let k = Math.max(
        0,
        U.findIndex((u) => u.el === x.el)
      );
      const g = grpOf(U[k]);
      if (g != null) while (k + 1 < U.length && grpOf(U[k + 1]) === g) k++;
      const ns = { b, U, k, lim: contOn() ? null : 's', unit: s.unit, rep: s.rep, st: { b, k } },
        P = partnerOf(ns);
      if (P && P.length) {
        ns.alt = 1;
        ns.P = P;
        ns.pi = 0;
      }
      TS.src = ns;
      go();
      return;
    }
    if (!x.el.closest('.v.side') && !document.querySelector('article.sbs')) {
      const P = partnerOf(s);
      if (P && P.length) {
        s.alt = 1;
        s.P = P;
        s.pi = 0;
        go();
      }
      return;
    }
  }
  const a = x.el.closest('article'),
    ic = x.el.closest('.ilc');
  if (!a) return;
  const P = ic ? ic.dataset.ilp : s.b && s.b.dataset.p,
    G = x.el.dataset && x.el.dataset.g;
  const pickU = (b) => {
    const U = b && unitsOf(b);
    if (!U || !U.length) return null;
    const k = G != null ? U.findIndex((u) => u.el.dataset && u.el.dataset.g === G) : -1;
    return { b, U, k: Math.max(0, k) };
  };
  let ns = null;
  if (ic) ns = pickU(a.querySelector(':scope>.v.on [data-p="' + P + '"]'));
  else {
    const w = s.b.closest('.v.side') ? a.querySelector(':scope>.v.on') : a.querySelector(':scope>.v.side');
    if (w) ns = pickU(w.querySelector('[data-p="' + P + '"]'));
    else {
      const ics = [...a.querySelectorAll('.ilc[data-ilp="' + P + '"]')],
        t =
          ics.find((e) => e.classList.contains('s') && e.dataset.g === G) ||
          ics.find((e) => !e.classList.contains('s')) ||
          ics[0];
      if (t) {
        const l = langOf(t),
          S = t.classList.contains('s') ? [] : sp(t);
        let L,
          i = 0;
        if (S.length) {
          L = S.map((e) => ({ el: e, text: cleanText(e), lang: l }));
          const j = S.findIndex((e) => e.dataset.g === G);
          if (j >= 0) i = j;
        } else L = PC.sentences.cut(cleanText(t), l).map((text) => ({ el: t, text, lang: l }));
        ns = { L, i };
      }
    }
  }
  if (!ns) {
    note(T('Show a second language first (key V).'));
    return;
  }
  if (ns.L) {
    ns.lim = !contOn();
    ns.st = { i: ns.i };
  } else {
    ns.lim = contOn() ? null : 's';
    ns.st = { b: ns.b, k: ns.k };
  }
  ns.unit = s.unit;
  ns.rep = s.rep;
  TS.src = ns;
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
function navSent(d, blk) {
  const s = TS.src;
  if (!s) return;
  s.alt = 0;
  s.P = null;
  s.lim = null;
  if (!(blk ? stepBlk(d) : ttsStep(d))) return;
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
// A second-language line (.ilc) is read on its own only; when reading to the end it moves to its counterpart in the main column
function toMain(el) {
  const ic = el.closest('.ilc');
  if (!ic) return el;
  const a = el.closest('article'),
    b = a && a.querySelector('.v.on [data-p="' + ic.dataset.ilp + '"]');
  if (!b) return el;
  const G = el.dataset.g;
  return (G != null && b.querySelector(':scope>.s:not(.ilc)[data-g="' + G + '"]')) || b;
}
// click: started by a click; the repeat unit follows what was clicked (sentence or paragraph) and is remembered for the next ▶ / R / Alt+click
function startAt(el, toEnd, click) {
  needS();
  if (!el || !el.isConnected) return;
  TS.follow = true;
  const cont = toEnd || contOn(),
    ic = el.closest('.ilc');
  if (ic) {
    if (toEnd) {
      const m = toMain(el);
      if (m !== el) return startAt(m, true, click);
    }
    const l = langOf(ic),
      S = ic.classList.contains('s') ? [] : sp(ic);
    let L,
      i = 0;
    if (S.length) {
      L = S.map((x) => ({ el: x, text: cleanText(x), lang: l }));
      i = Math.max(0, S.indexOf(el));
    } else L = PC.sentences.cut(cleanText(ic), l).map((text) => ({ el: ic, text, lang: l }));
    TS.src = { L, i, lim: !cont && S.length && el !== ic };
    if (click) TS.lastUnit = S.length && el !== ic ? 's' : 'b';
  } else {
    const s = el.classList.contains('s'),
      b = s ? el.parentElement : el,
      U = unitsOf(b);
    if (!U.length) return;
    TS.src = {
      b,
      U,
      k: s
        ? Math.max(
            0,
            U.findIndex((u) => u.el === el)
          )
        : 0,
      lim: cont ? null : s ? 's' : 'b',
    };
    if (click) TS.lastUnit = s ? 's' : 'b';
  }
  begin(TS.src, cont);
  ttsPlay();
}
// R and the reading line: from the sentence on the line to the end
function fromHere() {
  needS();
  const an = topAnchor();
  if (!an) return;
  let b = toMain(an.el);
  b =
    b.closest('.v [data-p]') || (an.a && [...an.a.querySelectorAll('.v.on [data-p]')].find((x) => x.tagName !== 'PRE'));
  if (!b) return;
  const S = sp(b);
  startAt(S.find((x) => x.getBoundingClientRect().bottom > an.line) || S[0] || b, true);
}
// ▶: if paused, always from where it stopped (scrolling does not change it; Follow turns on, the page goes back to the sentence being read). Else from the last
// sentence read (the next one if it was finished; also after the page is reopened) if that sentence is on screen; if stopped with ■ (position cleared), if the sentence is not
// on screen or nothing was read yet, from the sentence on the reading line (like R). It reads to the end.
function playOn() {
  needS();
  const c = TS.st === 'pause' && ttsCur();
  if (c) {
    TS.follow = true;
    TS.wasVis = true;
    if (speakingEl) ttsFollow(speakingEl);
    if (audSoft()) audResume();
    else ttsPlay();
    return;
  }
  let q = null;
  try {
    q = JSON.parse(store.get(FK('ttsPos')) || 'null');
  } catch (e) {}
  const a = q && document.getElementById(q.a);
  const v =
      a &&
      (a.querySelector(':scope>.v.on[data-v="' + q.l + '"],:scope>.v.side[data-v="' + q.l + '"]') ||
        a.querySelector(':scope>.v.on')),
    b = v && v.querySelector('[data-p="' + q.p + '"]');
  let s = null;
  const U = b ? unitsOf(b) : [];
  if (U.length) {
    s = { b, U, k: Math.max(0, Math.min(+q.k || 0, U.length - 1)), lim: null };
    if (!onScreen(U[s.k].el) || (q.d && !ttsStep(1, false, s))) s = null;
  }
  if (!s) {
    fromHere();
    return;
  }
  TS.follow = true;
  TS.src = s;
  begin(s, true);
  ttsPlay();
}
function selInfo() {
  const s = getSelection();
  if (!s || s.isCollapsed || !s.rangeCount) return null;
  const t = cleanText(s.getRangeAt(0)),
    n = s.anchorNode,
    e = n && (n.nodeType === 1 ? n : n.parentElement);
  if (!t || !e || !e.closest('main')) return null;
  return { t, l: langOf(e) };
}
// A selection is repeated as a whole (N times with Repeat on)
function readSel() {
  const i = selInfo() || TS.sel;
  if (!i) {
    note(T('Select some text first.'));
    return;
  }
  TS.follow = false;
  TS.src = { L: PC.sentences.cut(i.t, i.l).map((text) => ({ el: null, text, lang: i.l })), i: 0 };
  begin(TS.src, false);
  TS.src.unit = 'all';
  ttsPlay();
}
// Speed: slider 0.1-4; the number, − / + and keys without limit (only > 0); per language; when it changes while reading the same sentence at the new speed
// A speed change does not restart reading: with recorded audio playbackRate changes in place; in Web Speech the speed can change only with a new
// utterance, so the sentence being read is not cut, the new speed applies from the next sentence.
function setRate(r) {
  r = Math.round(r * 100) / 100;
  if (!(r > 0)) {
    ui();
    return;
  }
  const l = plLang();
  store.set('ttsRate:' + l, r);
  ui();
  // Recorded audio: the new speed applies at once, in place, on every device
  const a = AU.el,
    u = TS.u;
  if (a && u && (u.aud || u.gap)) {
    try {
      a.playbackRate = r;
    } catch (e) {}
    if (TS.st === 'play') audArm();
    return;
  }
  // Device voice (Web Speech): the speed cannot change after the utterance started; so that it applies at once while reading the utterance is cut and
  // goes on at the new speed from the word reached (from the sentence start with a voice without onboundary). When paused the new speed applies on resume
  if (TS.st === 'play' && u && !u.aud && !u.gap && hasTTS) {
    const from = (TS.boff || 0) + (TS.bi || 0);
    TS.gen++;
    TS.u = null;
    clearTimeout(TS.vt);
    speechSynthesis.cancel();
    TS.cx = Date.now();
    clearTimeout(TS.timer);
    TS.timer = setTimeout(() => {
      if (TS.st === 'play') sayCur(from);
    }, 80);
  }
}
const rStep = (d) => {
  const n = Math.round((rateOf(plLang()) + d) * 100) / 100;
  if (n > 0) setRate(n);
};
// Last sentence read (per file): d=1 read to its end (▶ resumes from the next one), 0 left halfway (▶ reads it again)
function savePos(x, done) {
  const s = TS.src;
  if (!x || !s || s.L || s.alt || !x.b || !x.b.isConnected) return;
  const a = x.b.closest('article');
  if (a && a.id)
    store.set(FK('ttsPos'), JSON.stringify({ a: a.id, l: x.lang, p: x.b.dataset.p, k: s.k, d: done ? 1 : 0 }));
}
// Screen wake lock: while reading the screen does not dim by itself (Screen Wake Lock); released on stop. Reading with the screen locked does not work this way.
async function wake(on) {
  try {
    if (on) {
      if (!TS.wl && navigator.wakeLock && document.visibilityState === 'visible') {
        const w = await navigator.wakeLock.request('screen');
        if (TS.st === 'play' && !TS.wl) {
          TS.wl = w;
          w.addEventListener('release', () => {
            if (TS.wl === w) TS.wl = null;
          });
        } else w.release();
      }
    } else if (TS.wl) {
      const w = TS.wl;
      TS.wl = null;
      await w.release();
    }
  } catch (e) {}
}
// When the page becomes visible again the player state is synced with the audio's real state (the lock screen or a home screen shortcut can stop and
// start the audio itself; the button stayed in the wrong state)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const a = AU.el,
    u = TS.u;
  if (a && u && (u.aud || u.gap)) {
    if (!a.paused && TS.st === 'pause') {
      TS.st = 'play';
      audArm();
    } else if (a.paused && TS.st === 'play') {
      clearTimeout(AU.timer);
      TS.st = 'pause';
    }
    ui();
  }
  if (TS.st === 'play') wake(true);
});
addEventListener('pagehide', () => {
  audStop();
  if (hasTTS) speechSynthesis.cancel();
});

// On a language change reading follows the column: if the left column was being read, the left column's new language, if the right one, the right's new language;
// the block with the same number, the same sentence group (data-g; else the paragraph start); if reading goes on it continues there in the new language (after the
// language change is done). If the right column closed, the left column. Otherwise reading went on in a hidden language and the page scrolled up at every sentence;
// and after T switched the left column to Turkish the old language moved to the right (still visible), so reading stayed in the old language.
// If a second-language line (.ilc) was being read in the under-each-other mode: sideOf rebuilds the lines; reading moves to the new line of the same paragraph
// (and sentence group), or to the paragraph in the left column if the second language closed (otherwise it went on in deleted lines, without highlight).
TTSH = {
  role(a) {
    const s = TS.src;
    if (!s) return null;
    if (s.L) {
      const e = s.L[s.i] && s.L[s.i].el,
        ic = e && e.closest('.ilc');
      if (!ic || !a.contains(ic)) return null;
      TTSH.il = { p: ic.dataset.ilp, g: e.dataset.g };
      return 'ilc';
    }
    if (!s.b || !a.contains(s.b)) return null;
    return s.b.closest('.v.side') ? 'side' : 'on';
  },
  move(a, role) {
    const s = TTSH.fix(a, role);
    if (!s) return;
    Promise.resolve().then(() => {
      if (TS.src !== s) return;
      if (TS.st === 'play') ttsPlay();
      else if (TS.st === 'pause') {
        if (TS.u) {
          TS.gen++;
          TS.u = null;
          audStop();
        }
        ttsHi(ttsCur());
        ui();
      }
    });
  },
  fix(a, role) {
    const s = TS.src;
    if (!s) return null;
    if (s.alt) {
      s.alt = 0;
      s.P = null;
    }
    if (role === 'ilc') {
      if (!s.L) return null;
      const e = s.L[s.i] && s.L[s.i].el;
      if (e && e.isConnected) return null;
      const o = TTSH.il;
      const ics = [...a.querySelectorAll('.ilc[data-ilp="' + o.p + '"]')],
        ic =
          ics.find((x) => x.classList.contains('s') && x.dataset.g === o.g) ||
          ics.find((x) => !x.classList.contains('s')) ||
          ics[0];
      if (!ic) {
        const b = a.querySelector(':scope>.v.on [data-p="' + o.p + '"]'),
          U = b && unitsOf(b);
        if (!U || !U.length) return null;
        const k = Math.max(
          0,
          U.findIndex((u) => u.el.dataset && u.el.dataset.g === o.g)
        );
        delete s.L;
        delete s.i;
        s.b = b;
        s.U = U;
        s.k = k;
        s.st = { b, k, i: 0 };
        return s;
      }
      const l = langOf(ic),
        S = ic.classList.contains('s') ? [] : sp(ic);
      let L,
        i = 0;
      if (S.length) {
        L = S.map((x) => ({ el: x, text: cleanText(x), lang: l }));
        const j = S.findIndex((x) => x.dataset.g === o.g);
        if (j >= 0) i = j;
      } else L = PC.sentences.cut(cleanText(ic), l).map((text) => ({ el: ic, text, lang: l }));
      s.L = L;
      s.i = Math.min(i, L.length - 1);
      s.st = { i: s.i };
      return s;
    }
    if (s.L || !s.b || !a.contains(s.b)) return null;
    const w = (role === 'side' && a.querySelector(':scope>.v.side')) || a.querySelector(':scope>.v.on');
    if (!w || w.contains(s.b)) return null;
    const b = w.querySelector('[data-p="' + s.b.dataset.p + '"]');
    if (!b) return null;
    const U = unitsOf(b);
    if (!U.length) return null;
    const x = ttsCur(),
      G = x && x.el && x.el !== s.b ? x.el.dataset.g : null;
    let k = 0;
    if (G != null) {
      const i = U.findIndex((u) => u.el.dataset.g === G);
      if (i >= 0) k = i;
    }
    const old = s.b;
    s.b = b;
    s.U = U;
    s.k = k;
    if (s.st && s.st.b === old) {
      s.st.b = b;
      s.st.k = 0;
    }
    return s;
  },
};

function setTts(on) {
  ttsOn = on;
  SET.set('readAloud', on);
  document.body.classList.toggle('tts', on);
  if (!on) stopSpeak();
  // Sentences are split so a sentence can be clicked; colours and the under-each-other sentence layout are rebuilt
  if (on) needS();
  ui();
}
// Turning Read aloud off clears the reading position: the next ▶ starts from the reading line
SET.on('readAloud', (on) => {
  if (on === ttsOn) return;
  if (!on) store.set(FK('ttsPos'), '');
  setTts(on);
});
// With Look Up Words on, a click waits for the double-click interval (macOS: about 250 ms; a double tap: 350 ms): a second
// click opens only the word window and reading does not start (opening the box clears the waiting click)
let clickT = 0;
document.addEventListener('click', (e) => {
  if (e.target.closest('.cpm-panel')) manualScroll(e);
  if (e.target.closest('a,button,header,.cpm-panel,.tabs,[data-rv],#player')) return;
  if (e.detail > 1) {
    clearTimeout(clickT);
    return;
  }
  const sel = 'main .s,main .ilc,main .v [data-p]';
  let el = e.target.closest(sel);
  if (!el) return;
  if ((!ttsOn && !e.altKey) || String(getSelection()).trim()) return;
  const alt = e.altKey,
    x = e.clientX,
    y = e.clientY;
  const go = () => {
    if (!ttsOn) {
      setTts(true);
      el = document.elementFromPoint(x, y)?.closest(sel) || el;
    }
    // Click on the sentence being read: pauses, another click resumes from where it stopped
    if (el === speakingEl && !alt) {
      toggleSpeak();
      return;
    }
    startAt(alt ? toMain(el) : el, alt, !alt);
  };
  // the wait is in every Show meaning mode: a double-click opens the word window in Hover and Hover with ⌥ too (the page core's double-click)
  clearTimeout(clickT);
  if (LOOKUP && !alt) clickT = setTimeout(go, COARSE ? 350 : 250);
  else go();
});
setKey('<', () => rStep(-0.1), 'slower', 'Slower');
setKey('>', () => rStep(0.1), 'faster', 'Faster');
