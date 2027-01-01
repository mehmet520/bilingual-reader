// The ⋯ More menu: opening, arrow keys and the commands that belong to no other file. The entries whose text changes (moreSync) and those of the shared
// modules are in modules.js. Uses: PC.panels, PC.lightDismiss.

// ⋯ More (ÖNERİ-283): a menu of commands (arrow keys move, Esc closes and returns to ⋯): Print… (the print module's window), Open in
// Bilingual Reader, Save Copy Without Audio…, the page's lists (Translation Issues, Word Cards), the Scratchpad, Ask AI…, Ask <service>…,
// Copy for the AI, AI Answers, the timer, Hide Empty Items, Keyboard Shortcuts, How This Page Works and, last, Clear This File's Browser
// Data…; one panel at a time (the page core's register) and a click outside only closes it (light dismiss)
const moreBtn = document.getElementById('morebtn'),
  moreM = document.getElementById('moremenu');
function moreClose() {
  moreOpen(false);
}
function moreOpen(o) {
  if (o) {
    PC.panels.closeOthers(moreClose);
    if (window.moreSync) moreSync();
  }
  moreM.hidden = !o;
  moreBtn.setAttribute('aria-expanded', String(o));
  if (o) moreM.querySelector('[role=menuitem]:not([hidden])').focus();
}
PC.panels.add(moreClose);
PC.lightDismiss(moreM, moreClose, { inside: moreBtn, eat: true });
moreBtn.addEventListener('click', () => moreOpen(moreM.hidden));
moreM.addEventListener('keydown', (e) => {
  const it = [...moreM.querySelectorAll('[role=menuitem]:not([hidden])')],
    i = it.indexOf(document.activeElement);
  const d = { ArrowDown: 1, ArrowUp: -1, Home: -99, End: 99 }[e.key];
  if (d) {
    e.preventDefault();
    e.stopPropagation();
    it[d === -99 ? 0 : d === 99 ? it.length - 1 : (i + d + it.length) % it.length].focus();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    moreOpen(false);
    moreBtn.focus();
  } else if (e.key === 'Tab') moreOpen(false);
});
moreM.addEventListener('click', (e) => {
  if (e.target.closest('[role=menuitem]')) moreOpen(false);
});
// Open in Bilingual Reader: the app on this Mac takes this file as its source (bilingual-reader://; the browser asks once);
// only for a file opened from disk
if (location.protocol === 'file:') {
  const b = document.getElementById('mApp');
  b.hidden = false;
  b.addEventListener('click', () => {
    location.href = 'bilingual-reader://open?file=' + encodeURIComponent(PC.safeDecode(location.pathname));
  });
}
document.getElementById('mFlags').addEventListener('click', () => CP.show('flags'));
document.getElementById('mCards').addEventListener('click', () => WC.open());
document.getElementById('mKeys').addEventListener('click', () => SET.showShortcuts());
document.getElementById('mHow').addEventListener('click', () => CP.show('how'));
// The Contents panel also shows Translation Issues, Word Cards, Keyboard Shortcuts, How This Page Works and AI Answers (ÖNERİ-288,
// Apple Books "Notes and Highlights"): views of the contents module, "‹ Contents" goes back (made in modules.js)
// Hidden if there is no element without text (general texts)
if (!document.querySelector('article.empty')) document.getElementById('empty').hidden = true;
document.getElementById('empty').addEventListener('click', (e) => {
  const h = document.body.classList.toggle('hide-empty');
  document.querySelectorAll('article.empty').forEach((a) => a.classList.toggle('hidden', h));
  e.target.textContent = T(h ? 'Show Empty Items' : 'Hide Empty Items');
});
