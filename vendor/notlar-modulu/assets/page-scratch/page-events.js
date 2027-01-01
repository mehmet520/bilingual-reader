// page-events.js - the tool's own button, the display language, the size of the window, another open page

var hb = typeof cfg.button === 'string' ? document.querySelector(cfg.button) : cfg.button;
var hbOwn = false;
if (hb) {
  if (!hb.textContent.trim()) {
    hb.textContent = mt('Scratchpad');
    hbOwn = true;
  }
  hb.title = mt('Opens the Scratchpad');
  hb.addEventListener('click', function () {
    if (panel && !panel.hidden) close();
    else open();
  });
}
PC.onLang(function () {
  if (hb) {
    hb.title = mt('Opens the Scratchpad');
    if (hbOwn) hb.textContent = mt('Scratchpad');
  } // the host's button follows too (Gemini 7)
  if (panel) {
    var o = !panel.hidden;
    panel.innerHTML = html();
    if (o) render();
  }
});
addEventListener('resize', function () {
  if (panel && !panel.hidden && st.box) fit();
});
// another open page changed the pad: merged at once (the record's merge); the note being written here takes the other's text when the focus
// leaves it (Claude H3)
document.addEventListener('focusout', function (e) {
  if (!at.held || e.target !== ed) return;
  setTimeout(function () {
    if (document.activeElement === ed) return;
    if (ed) change(cur(), toMd(ed));
    save();
    render();
  }, 0);
});
