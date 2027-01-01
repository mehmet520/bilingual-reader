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
// the counterpart in the other language shown: the sentence group (mates), else the sentence with the same number (data-s)
// in the same paragraph, else the paragraph (a translation without sentence marks)
function matchOf(el) {
  const m = mates(el);
  if (m.length) return m;
  const p = el.closest('[data-p]'),
    a = el.closest('article'),
    v = el.closest('.v');
  if (!p || !a) return [];
  const f = (q) => [...a.querySelectorAll('.v.on ' + q + ',.v.side ' + q)].filter((x) => x.closest('.v') !== v),
    P = '[data-p="' + p.dataset.p + '"]';
  const s = el !== p && el.dataset.s != null ? f(P + ' span.s[data-s="' + el.dataset.s + '"]') : [];
  return s.length ? s : f(P);
}
// H-52: on a Mac, iPhone or iPad the modifier is written ⌥ (Option-click), elsewhere Alt+
function macKeys() {
  document.querySelectorAll('[title]').forEach((e) => {
    const v = e.getAttribute('title');
    if (v.includes('Alt+')) e.setAttribute('title', MACK(v));
  });
  document.querySelectorAll('#palbox .palin .muted').forEach((e) => {
    if (e.textContent.includes('Alt+')) e.textContent = MACK(e.textContent);
  });
}
macKeys();
RELANG.push(macKeys);
// H-32, H-36: the interface is marked with the interface language; language buttons and options with their own language,
// Arabic script right to left (dir) as well as by CSS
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
      '.tabs',
      '.tabs2',
      '.readbtn',
      '.pager',
      '#edbox',
      '#edsel',
      '.wpop',
    ],
    mark = () => document.querySelectorAll(ui.join(',')).forEach((e) => e.setAttribute('lang', UIL));
  mark();
  RELANG.push(mark);
  document.querySelectorAll('.tabs button[data-v],.tabs2 button[data-v]').forEach((b) => {
    const l = b.dataset.v || b.value;
    if (!l) return;
    b.lang = l;
    if (RTL.has(l)) b.dir = 'rtl';
  });
  document.querySelectorAll('.v[lang],.ilc[lang]').forEach((v) => {
    if (RTL.has(v.lang)) v.dir = 'rtl';
  });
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
      '.tabs button,.tabs2 button,[role=radio]:not(.spm-tile):not(.prow):not(.aib-seg *):not(.pnt-colg *):not(.spm-seg *):not(.te-seg *)'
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
    const r = e.target.closest?.(':is(.tabs,.tabs2,#palList,#palmode,#pSleep) [role=radio]'),
      g = r && r.closest('.tabs,.tabs2,#palList,#palmode,#pSleep');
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
