// open-close.js - opening and closing, Esc

function doOpen() {
  if (!build()) return api;
  if (!open) PC.panels.closeOthers(null);
  if (!open) back = document.activeElement !== document.body ? document.activeElement : btn;
  open = true;
  bar.hidden = false;
  root.classList.add('fnd-open');
  place();
  watch();
  if (btn) btn.setAttribute('aria-expanded', 'true');
  input.focus();
  input.select();
  if (input.value.trim() && input.value.trim() !== lastQ) run(input.value.trim());
  return api;
}
function close() {
  if (!open) return api;
  open = false;
  bar.hidden = true;
  root.classList.remove('fnd-open');
  clearTimeout(timer); // a search still waiting never runs (Codex 33)
  clearTimeout(changeT);
  lastQ = '';
  hits = [];
  hi = -1;
  counts = {};
  paint();
  status(); // the query stays in the field: opened again, it is there, selected (Claude L4)
  if (!HL) getSelection().removeAllRanges();
  refreshContents();
  if (btn) btn.setAttribute('aria-expanded', 'false');
  var f = back && back.isConnected ? back : btn;
  if (f && f.focus) f.focus();
  if (cfg.onResults)
    try {
      cfg.onResults(0, {});
    } catch (e) {
      console.error(e);
    }
  return api;
}
// Esc with the focus outside the bar (on the page) closes it too; with a panel or dialog open that one goes first
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape' || !open || e.defaultPrevented || (bar && bar.contains(e.target))) return;
  var CP = contents();
  if (
    (PC.modalOpen ? PC.modalOpen() : document.querySelector('dialog[open]')) ||
    root.classList.contains('spm-open') ||
    (CP && CP.state && CP.state() === 'peek')
  )
    return;
  e.preventDefault();
  close();
});
addEventListener('resize', place);
addEventListener('scroll', place, { passive: true });
