// The opening: paragraph colours, the languages, coloring, read aloud, flags and view as they were left, then back to the place last read. Runs when every
// function of the page is there; the order of the lines matters.

document.querySelectorAll('.v p[data-p],.v li[data-p]').forEach((e) => cSet(e, +e.dataset.p));
// Opening: in the original language, two languages on (second language defSide; layout side by side on a wide screen, under each paragraph below 700 px).
// A language and second language chosen in this file (even if off) are kept.
function openLangs(init) {
  setLang(SET.get('lang'), init);
  const v = SET.get('side');
  setSide(LANGS.length < 2 || !SET.get('two') ? '' : v && v !== root.dataset.lang ? v : defSide(), init);
}
openLangs(true);
if (col) setCol(col);
setTts(ttsOn);
flags.forEach((k) => flagEls(k).forEach((e) => e.classList.add('flagged')));
showFlags();
if (TEXTS.length > 1) {
  document.querySelector('main').prepend(pgTop);
  const h = location.hash && document.getElementById(PC.safeDecode(location.hash.slice(1)));
  const s = document.getElementById(store.get(FK('spText')) || '');
  SP.cur = (h && textOf(h)) || (TEXTS.includes(s) ? s : TEXTS[0]);
  if (SET.get('view') === 'single') setView('single', true);
}
// Resume where it stopped: if the address does not point to a place the last block read is brought to the reading line
if (!location.hash) {
  try {
    const p = JSON.parse(store.get(FK('pos')) || 'null');
    const a = p && document.getElementById(p.a);
    if (a && !(SP.on && a !== SP.cur)) {
      const t = (p.p !== null && a.querySelector('.v.on [data-p="' + p.p + '"]')) || a;
      const hb = document.querySelector('header').getBoundingClientRect().bottom;
      scrollBy(0, t.getBoundingClientRect().top - (hb + (innerHeight - hb) / 3));
    }
  } catch (e) {}
}
setFont();
showPosition();

// texts the page makes itself, again in the new display language
RELANG.push(() => {
  if (SP.on) spMark();
  fillVoices(true);
  ui();
  showFlags();
  palShow();
  hiShow();
  if (typeof sleepUi === 'function') sleepUi();
  dispatchEvent(new Event('scroll'));
});
