// The opening: the languages, coloring, read aloud, flags and view as they were left, then back to the place last read. Runs when every function of the page is
// there; the order of the lines matters.

// the sentences are elements where the page acts on them: a click reads one aloud, or each has its colour
if (ttsOn || col === 's') TL.sentences(true);
TL.start();
if (col) setCol(col);
setTts(ttsOn);
drawFlags();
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
