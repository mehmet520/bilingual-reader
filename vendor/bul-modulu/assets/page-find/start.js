// start.js - the 🔍 button, clearing the page's data, another display language, the start

function label() {
  if (btn) {
    btn.setAttribute('aria-label', mt('Find'));
    btn.title = mt('Finds words on this page ({key:find})');
  }
}
PC.keys.onChange(function () {
  label();
});
// Clear This File's Browser Data… (the page core's 'clear' event): what was typed in the bar goes with the rest of the page's data
if (PC.onClear)
  PC.onClear(function () {
    if (input) input.value = '';
    close();
  });
function wireButton() {
  var b = typeof cfg.button === 'string' ? document.querySelector(cfg.button) : cfg.button;
  if (!b || b === btn) return;
  btn = b;
  if (!btn.innerHTML.trim()) btn.innerHTML = icon('search');
  btn.setAttribute('aria-expanded', 'false');
  label();
  btn.addEventListener('click', function () {
    if (open) close();
    else doOpen();
  });
}
PC.onLang(function () {
  relabel();
});
function relabel() {
  label();
  if (built) render();
}
function start() {
  wireButton();
  build();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
