// voices.js - the browser's voices and the one that reads

// The browser's voices. Quality: 2 high quality on the device (Premium, Enhanced, Siri), 1 online natural
// (Edge "Online (Natural)", Google), 0 ordinary. macOS and iOS translate the quality in a voice's name into the language of the browser ("Cem (erweitert)", "Cem
// (Geliştirilmiş)"), and Edge and Chrome give nothing else. So: the voice's id where the browser has it (Safari, Firefox), else one pair of brackets at the end of
// a Mac's voice, in every language; the brackets of an Eloquence voice hold a second pair. Automatic: the system's voice when it is of high quality, a high-quality one of the device, an online one, any
const AUD = (typeof cfg.audio === 'function' ? cfg.audio() : cfg.audio) || {};
const NOVELTY = new Set(VOICES.novelty || []),
  LOC = Object.assign({}, VOICES.locales, cfg.locales);
const HIGH_ID = /\.(premium|enhanced)\./i,
  MAC_HIGH = /^(?!Microsoft |Google )[^(（]+[(（][^()（）]+[)）]$/;
const high = (v) =>
  HIGH_ID.test(v.voiceURI) || /premium|enhanced|siri|neural/i.test(v.name) || (PC.MAC && MAC_HIGH.test(v.name.trim()));
const quality = (v) =>
  v.localService && high(v) ? 2 : !v.localService && /natural|neural|google/i.test(v.name) ? 1 : 0;
const tag = (v) => v.lang.replace('_', '-').toLowerCase();
const fits = (v, l) =>
  (LOC[l] ? LOC[l].some((x) => x.toLowerCase() === tag(v)) : tag(v).slice(0, 2) === l) &&
  (v.localService !== false || quality(v) === 1) &&
  !NOVELTY.has(v.name) &&
  !/[(（][^()（）]*[(（]/.test(v.name);
// a voice that failed twice is left out for seven days, or until the browser's next version
const broken = (uri) => {
  const b = BROKEN[uri];
  return !!b && b[2] === navigator.userAgent && Date.now() - b[1] < 7 * 864e5;
};
const voicesOf = (l) => (hasTTS ? speechSynthesis.getVoices().filter((v) => fits(v, l) && !broken(v.voiceURI)) : []);
const rank = (v, l) =>
  [2, 1, 0][quality(v)] * 4 +
  (cfg.prefer && !cfg.prefer(v, l) ? 2 : 0) +
  (LOC[l] && tag(v) !== LOC[l][0].toLowerCase() ? 1 : 0);
const byRank = (vs, l) => vs.slice().sort((a, b) => rank(a, l) - rank(b, l) || a.name.localeCompare(b.name));
function autoVoice(l, vs) {
  const by = (q) =>
      byRank(
        vs.filter((v) => quality(v) === q),
        l
      )[0],
    loc = vs.filter((v) => v.localService !== false);
  return (
    vs.find((v) => v.default && quality(v) === 2) ||
    by(2) ||
    (navigator.onLine !== false ? by(1) : null) ||
    loc.find((v) => v.default) ||
    byRank(loc, l)[0] ||
    vs[0] ||
    null
  );
}
const chosen = (l) => (AUD[l] ? RECCHOICE[l] || 'recorded' : (CHOICE[l] && CHOICE[l].voice) || '');
const voiceFor = (l) => {
  const vs = voicesOf(l).filter((v) => !S.skip.has(v.voiceURI)),
    id = chosen(l);
  return vs.find((v) => v.voiceURI === id) || autoVoice(l, vs);
};
const rateOf = (l) => {
  const r = CHOICE[l] && CHOICE[l].rate;
  return r > 0 ? r : 1;
};
function langs() {
  const f = typeof cfg.languages === 'function' ? cfg.languages() : cfg.languages;
  if (f) return f.map(two);
  const s = new Set([langOf(scope()), ...Object.keys(AUD)]);
  scope()
    .querySelectorAll('[lang]')
    .forEach((e) => s.add(two(e.lang)));
  return [...s].filter(Boolean);
}
const langNow = () => {
  const x = cur();
  return x ? x.lang : S.lang || langs()[0];
};
function langName(l) {
  try {
    return new Intl.DisplayNames([mt.lang()], { type: 'language' }).of(l) || l;
  } catch (e) {
    return l;
  }
}
function short(v) {
  const n = v.name,
    m = n.match(/^Microsoft (\S+)(?: Online)?/);
  if (m) return m[1] + ' · Microsoft';
  if (/^Google /.test(n)) return n.replace(/^Google\s*/, '') + ' · Google';
  const b = n.replace(/\s*[(（].*[)）]$/, '');
  return quality(v) === 2 ? b + ' · ' + mt('high quality') : b;
}
function noVoice(l) {
  if (!hasTTS) {
    note(mt('This browser cannot read aloud.'), { stay: true });
    return true;
  }
  if (!speechSynthesis.getVoices().length || voicesOf(l).length) return false;
  note(
    mt(
      'No {l} voice on this device. Add one in the system settings for speech or spoken content (Mac: System Settings > Accessibility > Read & Speak > System voice).',
      { l: langName(l) }
    ),
    { stay: true }
  );
  return true;
}
// the first failure: another voice reads for now; the second in a row: the voice leaves the list for a week
function voiceFailed(v, why) {
  const u = v.voiceURI,
    l = langNow();
  FAILS[u] = (FAILS[u] || 0) + 1;
  S.skip.add(u);
  S.u = null;
  if (FAILS[u] >= 2) {
    delete FAILS[u];
    BROKEN[u] = [why, Date.now(), navigator.userAgent];
    recB.save();
    voicesDraw();
    note(mt('{v} does not work in this browser; it is out of the voice list for a week.', { v: short(v) }));
  } else note(mt('{v} did not work; another voice reads for now.', { v: short(v) }));
  emit('error', { why, voice: v.name });
  if (voicesOf(l).some((x) => !S.skip.has(x.voiceURI))) play();
  else trouble(mt('No working {l} voice in this browser.', { l: langName(l) }), why);
}
function trouble(text, why) {
  pause();
  S.skip.clear();
  note(text, { stay: true });
  emit('error', { why });
}
