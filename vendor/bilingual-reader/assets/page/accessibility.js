// Accessibility: marks besides colour (✓ on what is chosen, the matching sentence framed), the language of the interface and of each text for a screen
// reader, one tab stop for each group of choices and its arrow keys, ⌥ or Alt in the texts. Uses: read-highlight.js (mates, matchDraw). H-…, J-…: docs/page-review.

// Marks besides colours (one switch, on by default; this browser): ✓ on chosen items,
// the matching sentence of the other language framed when a sentence is clicked with Colours on
{
  const set = () => document.body.classList.toggle('marks', SET.get('marks'));
  // J-36: the footer's date in the interface language
  const fdate = () =>
    document.querySelectorAll('p.muted time[datetime]').forEach((t) => {
      try {
        t.textContent = new Intl.DateTimeFormat(UIL, { dateStyle: UIL === 'tr' ? 'long' : 'medium' }).format(
          new Date(t.getAttribute('datetime') + 'T12:00')
        );
      } catch (e) {}
    });
  fdate();
  RELANG.push(fdate);
  set();
  SET.on('marks', set);
  document.addEventListener(
    'click',
    (e) => {
      document.querySelectorAll('.match').forEach((x) => x.classList.remove('match', 'mboxed'));
      if (!document.body.classList.contains('marks') || !document.body.matches('.col-s,.col-p')) return;
      const el = e.target.closest && e.target.closest('main .v span.s,main .v [data-p]');
      if (el) matchOf(el).forEach((x) => x.classList.add('match'));
      matchDraw();
    },
    true
  );
}
// the counterpart in the other language shown: of the sentence (mates), else of its paragraph
function matchOf(el) {
  const m = mates(el);
  if (m.length) return m;
  const x = TL.textOf(el);
  return x ? mates(x.unit) : [];
}
// H-52: on a Mac, iPhone or iPad the modifier is written ⌥ (Option-click), elsewhere Alt+
function macKeys() {
  document.querySelectorAll('[title]').forEach((e) => {
    const v = e.getAttribute('title');
    if (v.includes('Alt+')) e.setAttribute('title', MACK(v));
  });
}
macKeys();
RELANG.push(macKeys);
// H-32: the interface is marked with the interface language (each text and language button with its own: the two-languages module)
{
  const ui = [
      'header',
      '#brset',
      '#brprint',
      '#sv-flags',
      '#sv-cards',
      '#sv-keys',
      '#sv-how',
      '#sv-answers',
      '#player',
      '#edbox',
      '#edsel',
      '.wpop',
    ],
    mark = () => document.querySelectorAll(ui.join(',')).forEach((e) => e.setAttribute('lang', UIL));
  mark();
  RELANG.push(mark);
}
// H-02: on/off settings are switches with a fixed name; the state is aria-checked only
function swSet(id, on) {
  const b = document.getElementById(id);
  if (b) {
    b.setAttribute('aria-checked', String(!!on));
    b.removeAttribute('aria-pressed');
  }
}
// H-23: with "Differentiate without color" a selected segment, tab or tile carries ✓ besides its colour (a palette row has its filled radio dot, the theme tiles and the AI tab's choices the ✓ of their module)
// H-38, J-26: a radio group has one tab stop (the selected option); arrow keys move and choose, in this page's own groups only (the modules' groups have their own)
function selMarks() {
  const on = document.body.classList.contains('marks');
  document
    .querySelectorAll(
      '[role=radio]:not(.tl-b):not(.spm-tile):not(.tp-row):not(.aib-seg *):not(.pnt-colg *):not(.spm-seg *):not(.te-seg *):not(.prn-seg *):not(.ptm-modes *)'
    )
    .forEach((b) => {
      const sel = b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-checked') === 'true';
      let c = b.querySelector(':scope>.ck');
      if (on && sel && !c) {
        c = document.createElement('span');
        c.className = 'ck';
        c.setAttribute('aria-hidden', 'true');
        c.textContent = '✓ ';
        b.prepend(c);
      } else if ((!on || !sel) && c) c.remove();
    });
  document.querySelectorAll('[role=radiogroup]').forEach((g) => {
    const r = [...g.querySelectorAll('[role=radio]')].filter((x) => x.offsetParent !== null);
    if (!r.length) return;
    const s = r.find((x) => x.getAttribute('aria-checked') === 'true') || r[0];
    r.forEach((x) => (x.tabIndex = x === s ? 0 : -1));
  });
}
// at most once a frame: reading aloud, scrolling and Find change classes all the time
let selWait = 0;
new MutationObserver(() => {
  if (!selWait)
    selWait = requestAnimationFrame(() => {
      selWait = 0;
      selMarks();
    });
}).observe(document.body, {
  subtree: true,
  attributes: true,
  attributeFilter: ['aria-pressed', 'aria-checked', 'class'],
});
selMarks();
document.addEventListener(
  'keydown',
  (e) => {
    const r = e.target.closest?.('#pSleep [role=radio]'),
      g = r && r.closest('#pSleep');
    if (!g || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const all = [...g.querySelectorAll('[role=radio]')].filter((x) => x.offsetParent !== null && !x.disabled),
      i = all.indexOf(r),
      n = all[(i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) + all.length) % all.length];
    e.preventDefault();
    e.stopPropagation();
    n.focus();
    n.click();
  },
  true
);
