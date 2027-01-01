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
setFont();
// the view, and the line read last (or the place the address names)
RV.start();

// texts the page makes itself, again in the new display language
RELANG.push(() => {
  fillVoices(true);
  ui();
  showFlags();
  if (typeof sleepUi === 'function') sleepUi();
});
