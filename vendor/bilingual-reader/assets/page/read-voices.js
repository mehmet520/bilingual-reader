// Read aloud, the voices of the device and the browser: which ones a language may use, their quality, the automatic choice (voiceFor, autoVoice), voices that
// failed (vFail, markBroken) and the voice list in Settings > Audio (fillVoices). Uses: read-aloud.js (TS, ttsPlay), read-recorded.js (AUD, vSel).

// Voice list: only the page's locales (en: en-GB and en-US; de-DE, tr-TR, es-ES, nl-NL), the voices on the device
// and only the Natural ones of the online voices; no novelty and Eloquence voices ("Eddy
// (English (US))"); NOVELTY is shared with reader_audio.py. A voice that does not work (synthesis-failed or did not start within 3 s) goes on this
// browser's broken list (ttsBroken) and drops out of the list; reading goes on with Automatic. An entry expires by itself: after 7 days,
// and the whole list when the browser version (navigator.userAgent) changes; the voice shows in the list again and is tried.
const VLOC = __VLOC__,
  NOVELTY = new Set(__NOVELTY__);
const BROKEN_MS = 7 * 864e5,
  brokenRaw = () => {
    let o = null;
    try {
      o = JSON.parse(store.get('ttsBroken') || 'null');
    } catch (e) {}
    return o && o.ua === navigator.userAgent && o.v && typeof o.v === 'object' ? o : { ua: navigator.userAgent, v: {} };
  };
// {voiceURI: reason}; an expired entry or one written by another browser version is ignored
function vBroken() {
  const o = brokenRaw(),
    now = Date.now(),
    r = {};
  for (const [k, x] of Object.entries(o.v)) if (Array.isArray(x) && now - x[1] < BROKEN_MS) r[k] = x[0];
  return r;
}
const vOk = (v, l) => {
  const L = v.lang.replace('_', '-').toLowerCase();
  return (
    (VLOC[l] ? VLOC[l].includes(L) : L.startsWith(l)) &&
    (v.localService !== false || /natural/i.test(v.name)) &&
    !NOVELTY.has(v.name) &&
    !/\([^()]*\(/.test(v.name)
  );
};
const voicesOf = (l) => {
  if (!hasTTS) return [];
  const b = vBroken();
  return speechSynthesis.getVoices().filter((v) => vOk(v, l) && !b[v.voiceURI]);
};
function markBroken(v, why) {
  const o = brokenRaw(),
    now = Date.now();
  for (const k in o.v) if (!Array.isArray(o.v[k]) || now - o.v[k][1] >= BROKEN_MS) delete o.v[k];
  o.v[v.voiceURI] = [why, now];
  store.set('ttsBroken', JSON.stringify(o));
  lastErr(v.name + ': ' + why);
  note(T('{v} does not work in this browser ({why}); removed from the voice list.', { v: v.name, why }));
  fillVoices(true);
}
// When a broken voice is skipped the same sentence plays with another voice; if no voice is left it stops
// Voice error: on the first error the voice is skipped for this reading only (it goes on with another voice); a second error in a row puts it on the broken
// list. The counter (ttsFail) resets when the voice starts successfully. The same for online and device voices.
function vFails() {
  try {
    return JSON.parse(store.get('ttsFail') || '{}') || {};
  } catch (e) {
    return {};
  }
}
function vFail(v, why) {
  const f = vFails(),
    n = (f[v.voiceURI] || 0) + 1;
  if (n >= 2) {
    delete f[v.voiceURI];
    store.set('ttsFail', JSON.stringify(f));
    markBroken(v, why);
  } else {
    f[v.voiceURI] = n;
    store.set('ttsFail', JSON.stringify(f));
    TS.skip.add(v.voiceURI);
    note(T('{v} failed ({why}); another voice reads for now.', { v: v.name, why }));
  }
  vRetry();
}
function vStarted(v) {
  const f = vFails();
  if (f[v.voiceURI]) {
    delete f[v.voiceURI];
    store.set('ttsFail', JSON.stringify(f));
  }
}
function vRetry() {
  if (voicesOf(plLang()).some((v) => !TS.skip.has(v.voiceURI))) ttsPlay();
  else {
    note(T('No working {l} voice in this browser.', { l: langName(plLang()) }));
    pauseSpeak();
  }
}
// Voice quality: 2 high quality on the device (Premium, Enhanced, Siri, Neural), 1 online natural (Edge
// "Online (Natural)", Google), 0 ordinary (compact, mechanical). A male voice is preferred if its name tells. Every voice in the list can be chosen;
// order: high quality on the device, online natural, standard last (Edge "Online (Natural)" works in Edge 156, gave
// synthesis-failed in 135; a voice that fails drops to the broken list). Automatic chooses only among the device's voices (so it works offline too).
const vQ = (v) =>
  /premium|enhanced|siri|neural/i.test(v.name) && v.localService
    ? 2
    : !v.localService && /natural|neural|google/i.test(v.name)
      ? 1
      : 0;
const MALE_V = new Set(
  'andrew brian christopher eric guy roger steffan ryan thomas conrad florian killian ahmet alvaro maarten cem yannick evan jamie daniel xander alex aaron arthur oliver tom nathan jorge diego markus martin lee rishi luca'.split(
    ' '
  )
);
const vMale = (v) =>
  !/female/i.test(v.name) &&
  v.name
    .toLowerCase()
    .split(/[^a-z]+/)
    .some((w) => MALE_V.has(w));
const vRank = (v, l) => [2, 1, 0][vQ(v)] * 4 + (vMale(v) ? 0 : 2) + (v.lang.replace('_', '-') === LOCALE[l] ? 0 : 1);
// Automatic: the chosen voice; else the system default if it is high quality; else the device's
// Premium/Enhanced (male first); if all are ordinary voices the system default, and without one the page's locale (Edge picked the first device voice
// even if compact). In a language with recorded audio the choice is per file: FK('voice:'+lang), 'rec' recorded audio (default), 'auto', a voice.
function voiceFor(l) {
  const vs = voicesOf(l).filter((v) => !TS.skip.has(v.voiceURI)),
    id = AUD[l] ? vSel(l) : store.get('ttsVoice:' + l),
    c = id && vs.find((v) => v.voiceURI === id);
  return c || autoVoice(l, vs);
}
// Automatic: a high-quality voice on the device (the system default if it is one, else male first), else online Natural; a standard
// (compact) voice only if there is no other voice.
function autoVoice(l, vs) {
  if (!vs.length) return null;
  const by = (q) => vs.filter((v) => vQ(v) === q).sort((x, y) => vRank(x, l) - vRank(y, l))[0],
    d = vs.find((v) => v.default && vQ(v) === 2);
  const loc = vs.filter((v) => v.localService !== false);
  return (
    d ||
    by(2) ||
    (navigator.onLine !== false ? by(1) : null) ||
    loc.find((v) => v.default) ||
    loc.find((v) => v.lang.replace('_', '-') === LOCALE[l]) ||
    loc[0] ||
    vs[0]
  );
}
function noVoice(l) {
  if (!hasTTS) {
    note(T('This browser cannot read aloud.'));
    return true;
  }
  if (speechSynthesis.getVoices().length && !voicesOf(l).length) {
    note(
      T(
        'No {l} voice on this device. Add one in the system settings for speech or spoken content (Mac: System Settings > Accessibility > Spoken Content > System voice > Manage Voices…).',
        { l: langName(l) }
      )
    );
    return true;
  }
  return false;
}

// Voice list (ÖNERİ-258) in three groups: the recorded voice (reads with the screen locked too), the voices of this device and the
// online voices, with short names ("Christoph · Microsoft", "Anna · high quality"). Leaving the recorded voice for another
// says once that only the recording reads on with the screen locked.
function vShort(v) {
  const n = v.name,
    m = n.match(/^Microsoft (\S+)(?: Online)?/) || n.match(/^Google /);
  if (m && m[1]) return m[1] + ' · Microsoft';
  if (/^Google /.test(n)) return n.replace(/^Google\s*/, '') + ' · Google';
  const b = n.replace(/\s*\((Enhanced|Premium|Siri)\)/i, '').replace(/\s*\(.*\)$/, '');
  return vQ(v) === 2 ? b + ' · ' + T('high quality') : b;
}
function recShort(id) {
  const m = String(id || '').match(/^[a-z]{2,3}-[A-Z]{2}-(\w+?)(?:Multilingual)?Neural$/);
  return m ? m[1] + ' · Microsoft' : String(id || '');
}
function fillVoices(force) {
  const s = byId('pVoice'),
    l = plLang(),
    all = hasTTS ? speechSynthesis.getVoices() : [],
    A = AUD[l],
    k = l + ':' + all.length;
  if (!force && s.dataset.k === k) return;
  s.dataset.k = k;
  const lb = byId('pVoiceL'),
    tb = lb.parentElement.querySelector(':scope>.spm-tipb');
  lb.textContent = T('Voice ({l})', { l: langName(l) });
  if (tb) tb.setAttribute('aria-label', SET.text('About {name}', { name: lb.textContent })); // the ⓘ of the row names the same language
  const o = (v, t) => {
    const x = document.createElement('option');
    x.value = v;
    x.textContent = t;
    return x;
  };
  const grp = (t) => {
    const g = document.createElement('optgroup');
    g.label = t;
    return g;
  };
  const vs = voicesOf(l).sort((a, b) => vRank(a, l) - vRank(b, l) || a.name.localeCompare(b.name));
  s.replaceChildren();
  s.disabled = !vs.length && !A;
  if (A) {
    const g = grp(T('Recorded voice: reads with the screen locked too'));
    g.append(o('rec', recShort(A.voice)));
    s.append(g);
  }
  if (!vs.length) {
    if (!A)
      s.append(
        o('', !hasTTS ? T('not available') : all.length ? T('no voice for this language') : T('loading voices…'))
      );
    return;
  }
  const M = autoVoice(l, vs),
    dev = grp(T('Voices of this device')),
    onl = grp(T('Online voices'));
  dev.append(o(A ? 'auto' : '', T('Automatic') + (M ? ' (' + vShort(M) + ')' : '')));
  vs.forEach((v) => (v.localService === false ? onl : dev).append(o(v.voiceURI, vShort(v))));
  s.append(dev);
  if (onl.children.length) s.append(onl);
  s.value = A ? vSel(l) : store.get('ttsVoice:' + l) || '';
  if (s.selectedIndex < 0) s.value = A ? 'rec' : '';
}
