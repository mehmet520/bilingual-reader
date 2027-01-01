// open-close.js - opened, closed; marked text goes in with its place

function narrow() {
  return innerWidth < NARROW && CP && CP.show;
}
function open() {
  back = document.activeElement;
  if (narrow()) {
    CP.show('scratch');
    return api;
  }
  ensure();
  PC.panels.closeOthers(null);
  panel.hidden = false;
  panel.setAttribute('lang', lang());
  fit();
  render();
  if (ed) ed.focus();
  if (cfg.onOpen) cfg.onOpen(true);
  return api;
}
function close(quiet) {
  if (panel && !panel.hidden) {
    if (ed && panel.contains(ed)) input();
    panel.hidden = true;
  }
  if (!quiet && back && back.isConnected && back.focus) back.focus();
  return api;
}
// marked text with its place, at the end of the open note (⇧ S, ▾ Add to Scratchpad): the pad opens there, the caret on a new empty
// line below the quote, ready for the reader's own words (the user's tests, 27.12.2026, 28.12.2026: ÖNERİ-526 e)
function addQuote(q, place) {
  var n = cur();
  change(
    n,
    n.md.replace(/\s*$/, '') +
      (n.md.trim() ? '\n\n' : '') +
      '> ' +
      q.replace(/\n/g, '\n> ') +
      (place ? '\n> — ' + place : '') +
      '\n'
  );
  save();
  if (!api.isOpen()) open();
  else render();
  var h = host(),
    e2 = h && h.querySelector('.psc-ed');
  if (e2) {
    ed = e2;
    var qs = e2.querySelectorAll('blockquote'),
      last = qs[qs.length - 1] || e2.lastElementChild;
    if (!last) return api;
    var nx = last.nextElementSibling;
    if (!(nx && nx.tagName === 'P' && !nx.textContent.trim())) {
      nx = document.createElement('p');
      nx.appendChild(document.createElement('br'));
      last.after(nx);
    }
    e2.focus();
    placeAt(nx, 0);
    PC.places.ownScroll(300);
    nx.scrollIntoView({ block: 'nearest' });
    keepCaret();
  }
  return api;
}
