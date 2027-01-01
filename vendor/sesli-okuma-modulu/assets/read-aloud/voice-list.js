// voice-list.js - the voices in Settings

const make = (t, c, x) => {
  const e = document.createElement(t);
  if (c) e.className = c;
  if (x != null) e.textContent = x;
  return e;
};
function voicesDraw() {
  if (!voiceBox) return;
  const all = hasTTS ? speechSynthesis.getVoices() : [],
    LL = langs(),
    opt = (v, t) => {
      const o = make('option', '', t);
      o.value = v;
      return o;
    },
    grp = (t, o) => {
      const g = make('optgroup');
      g.label = t;
      g.append(...o);
      return g;
    };
  voiceBox.classList.add('ra-rows');
  voiceBox.textContent = '';
  LL.forEach((l) => {
    const A = AUD[l],
      vs = byRank(voicesOf(l), l),
      w = make('label', 'ra-voice'),
      s = make('select');
    w.append(make('span', '', LL.length > 1 ? mt('Voice ({l})', { l: langName(l) }) : mt('Voice')), s);
    w.title = mt('Chooses the voice that reads this language');
    s.disabled = !vs.length && !A;
    if (A)
      s.append(
        grp(mt('Recorded voice: reads with the screen locked too'), [
          opt(
            'recorded',
            A.voice
              ? String(A.voice).replace(/^[a-z]{2,3}-[A-Z]{2}-(\w+?)(?:Multilingual)?Neural$/, '$1 · Microsoft')
              : mt('Recording')
          ),
        ])
      );
    if (!vs.length && !A)
      s.append(
        opt('', !hasTTS ? mt('not available') : all.length ? mt('no voice for this language') : mt('loading voices…'))
      );
    if (vs.length) {
      const M = autoVoice(l, vs),
        on = vs.filter((v) => v.localService === false),
        dev = vs.filter((v) => v.localService !== false);
      s.append(
        grp(mt('Voices of this device'), [
          opt(A ? 'auto' : '', mt('Automatic') + (M ? ' (' + short(M) + ')' : '')),
          ...dev.map((v) => opt(v.voiceURI, short(v))),
        ])
      );
      if (on.length)
        s.append(
          grp(
            mt('Online voices'),
            on.map((v) => opt(v.voiceURI, short(v)))
          )
        );
    }
    s.value = chosen(l);
    if (s.selectedIndex < 0) s.selectedIndex = 0;
    s.addEventListener('change', () => {
      if (A) {
        if (chosen(l) === 'recorded' && s.value !== 'recorded')
          note(mt('Only the recorded voice reads on with the screen locked; this voice stops when the screen locks.'));
        if (s.value === 'recorded') delete RECCHOICE[l];
        else RECCHOICE[l] = s.value;
        recR.save();
      } else {
        const c = Object.assign({}, CHOICE[l]);
        if (s.value) c.voice = s.value;
        else delete c.voice;
        if (Object.keys(c).length) CHOICE[l] = c;
        else delete CHOICE[l];
        keepChoice();
      }
      S.skip.clear();
      const x = cur();
      if (S.st === 'play' && x && x.lang === l) play();
    });
    voiceBox.append(w);
  });
  if (Object.keys(BROKEN).some(broken)) {
    const b = make('button', 'ra-try', mt('Try the Left-Out Voices Again'));
    b.type = 'button';
    b.title = mt('Puts the voices that did not work back into the list');
    b.addEventListener('click', () => {
      BROKEN = {};
      FAILS = {};
      S.skip.clear();
      recB.save();
      voicesDraw();
    });
    voiceBox.append(b);
  }
}
if (hasTTS && speechSynthesis.addEventListener) speechSynthesis.addEventListener('voiceschanged', () => voicesDraw());
