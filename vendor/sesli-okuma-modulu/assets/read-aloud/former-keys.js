// former-keys.js - what an earlier version kept

// keys of an earlier version, each state once: [{from: 'ttsRate:de', to: 'rate' | 'voice' | 'recorded' | 'place', lang, read(raw), both}]. They stay (PageCore.former): another page of that version in this
// browser goes on with them
const MIGRATE = cfg.migrate || [];
MIGRATE.filter((m) => !m.both).forEach((m) => {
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
// both: true (voice, rate): pages of that version live on beside this one and go on with their key, so it holds the same choice: one made there is taken here, one
// made here is written there. Called at the start and after each choice, here or of another page (write); where another page may only have changed the older key, this page
// takes and does not write: what it holds may be older than what it has not read yet
const BOTH = MIGRATE.filter((m) => m.both && (m.to === 'voice' || m.to === 'rate'));
function shareChoices(write = true) {
  const by = cfg.key || 'read-aloud',
    at = (k) => (store || localStorage)[store ? 'get' : 'getItem'](k) || '',
    unseen = (m) => PC.former(m.from, { by, gone: true, store }), // null: what stands there is known
    news = [];
  try {
    for (const m of BOTH) {
      const f = unseen(m),
        c = Object.assign({}, CHOICE[m.lang]);
      // not looked at before, and there is a choice here already: this one counts
      if (!f || (c[m.to] != null && !at('taken:' + by + ':' + m.from))) continue;
      const v = m.to === 'rate' ? parseFloat(f.text) : f.text;
      if (!f.text) delete c[m.to];
      else if (okChoice({ [m.to]: v })) c[m.to] = v;
      if (Object.keys(c).length) CHOICE[m.lang] = c;
      else delete CHOICE[m.lang];
      news.push(f);
    }
    if (news.length) {
      if (recV.save() === false) return; // a full storage: taken at the next look
      news.forEach((f) => f.took());
      voicesDraw();
      ui();
    }
    const kept = JSON.parse(at('read-aloud.voices') || '{}');
    for (const m of write ? BOTH : []) {
      const v = (CHOICE[m.lang] || {})[m.to],
        t = v == null ? '' : String(v),
        own = (kept[m.lang] || {})[m.to];
      if ((own == null ? '' : String(own)) !== t) continue; // another page has chosen since and writes it itself
      if (at(m.from) !== t) {
        if (store) t || !store.remove ? store.set(m.from, t) : store.remove(m.from);
        else t ? localStorage.setItem(m.from, t) : localStorage.removeItem(m.from);
      }
      if (at(m.from) === t) unseen(m)?.took();
    }
  } catch (e) {} // no storage
}
const keepChoice = () => {
  recV.save();
  shareChoices();
};
