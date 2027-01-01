// page-button.js - the tool's button and menu entry, Speak Selection

const button = el0(cfg.button),
  ABOUT = 'Reads the text aloud from the sentence on the screen; with a marked text, that text{key:readAloud}';
if (button) {
  if (!button.innerHTML.trim()) button.innerHTML = svg('speaker');
  button.addEventListener('mousedown', (e) => e.preventDefault());
  button.addEventListener('click', () => press());
}
if (cfg.menuItem)
  cfg.menuItem({
    id: 'readAloud',
    key: 'readAloud',
    label: L('Read Aloud'),
    title: () => tip(ABOUT),
    run: () => press(),
  });
// a marked text: Speak Selection in the bar. A touch on the button may take the mark away: the last one counts 1.5 s longer
document.addEventListener('selectionchange', () => {
  const r = live();
  clearTimeout(S.selT);
  if (r) {
    S.sel = r.cloneRange();
    ui();
  } else if (S.sel)
    S.selT = setTimeout(() => {
      S.sel = null;
      ui();
    }, 1500);
});
