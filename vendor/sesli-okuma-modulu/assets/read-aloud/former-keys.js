// former-keys.js - what an earlier version kept

// keys of an earlier version, each state once: [{from: 'ttsRate:de', to: 'rate' | 'voice' | 'recorded' | 'place', lang, read(raw)}]. They stay (PageCore.former): another page of that version in this
// browser goes on with them
(cfg.migrate || []).forEach((m) => {
  const own = m.to === 'recorded' || m.to === 'place', // of this page; speed and voice are the tool's
    f = PC.former(m.from, { by: (cfg.key || 'read-aloud') + (own ? '@' + page : ''), page: own, store });
  if (!f) return;
  const raw = f.text;
  const v = m.read ? m.read(raw) : m.to === 'rate' ? parseFloat(raw) : raw;
  let rec = null,
    there = () => true;
  if (m.to === 'place') {
    if (v && !PLACE) {
      PLACE = v;
      rec = recP;
      there = (o) => !!o;
    }
  } else if (m.to === 'recorded') {
    if (v && !RECCHOICE[m.lang]) {
      RECCHOICE[m.lang] = v;
      rec = recR;
      there = (o) => !!o && o[m.lang] === v;
    }
  } else if (okChoice({ [m.to]: v })) {
    const c = (CHOICE[m.lang] = CHOICE[m.lang] || {});
    if (c[m.to] == null) {
      c[m.to] = v;
      rec = recV;
      there = (o) => !!o && !!o[m.lang] && o[m.lang][m.to] === v;
    }
  }
  if (!rec || (rec.save() !== false && there(rec.load()))) f.took();
});
