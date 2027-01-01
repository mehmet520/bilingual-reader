// sleep-timer.js - reading pauses after a time

// The sleep timer (not kept: every page starts with Off): reading pauses at the end of a sentence
const SLEEP = { mode: 'off', until: 0 },
  sleeps = cfg.sleep || [15, 30, 'section'];
function setSleep(v) {
  SLEEP.mode = String(v);
  SLEEP.until = +v > 0 ? Date.now() + v * 60000 : 0;
  sleepDraw();
  ui();
}
const sleepDue = (a, b) =>
  (SLEEP.until > 0 && Date.now() >= SLEEP.until) ||
  (SLEEP.mode === 'section' && !!a && !!b && !!a.b && !!b.b && secId(a.b) !== secId(b.b));
function sleepDraw() {
  if (!sleepBox) return;
  const all = ['off', ...sleeps].filter((v) => v !== 'section' || cfg.section).map(String),
    n = make('span', '', mt('Sleep timer')),
    g = make('div', 'spm-seg'),
    pick = (v) => {
      setSleep(v);
      const c = sleepBox.querySelector('[aria-checked="true"]');
      if (c) c.focus();
    };
  n.id = 'ra-sleep-l';
  g.setAttribute('role', 'radiogroup');
  g.setAttribute('aria-labelledby', n.id);
  all.forEach((v) => {
    const b = make(
        'button',
        '',
        v === 'off' ? mt('Off') : v === 'section' ? mt('End of Section') : mt('{n} min', { n: v })
      ),
      on = SLEEP.mode === v;
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
    b.title =
      v === 'off'
        ? mt('Reads until you stop it')
        : v === 'section'
          ? mt('Pauses where the next section begins; Play goes on from there')
          : mt('Pauses at the end of a sentence when the time is up; Play goes on from there');
    b.addEventListener('click', () => pick(v));
    g.append(b);
  });
  g.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (d) {
      e.preventDefault();
      e.stopPropagation();
      pick(all[(all.indexOf(SLEEP.mode) + d + all.length) % all.length]);
    }
  });
  sleepBox.classList.add('ra-rows');
  sleepBox.textContent = '';
  sleepBox.append(
    n,
    g,
    make(
      'span',
      'ra-when',
      SLEEP.until
        ? mt('Pauses at {t}', {
            t: new Date(SLEEP.until).toLocaleTimeString(mt.lang(), { hour: '2-digit', minute: '2-digit' }),
          })
        : ''
    )
  );
}
