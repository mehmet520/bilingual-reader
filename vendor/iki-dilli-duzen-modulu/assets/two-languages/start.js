// start.js - the page is read and laid out, and laid out again when its width changes

groups = readGroups();
if (!groups.length) console.warn('TwoLanguages: no text with a language in "' + (cfg.scope || 'main') + '"');
var terms = cfg.inline ? inlineTerms(cfg.inline) : null;
// the sentences of the second language inside a paragraph are not that paragraph's text (a quote, a question to an AI, a word's sentence)
var rules = PC.textRules();
if (rules.skip.indexOf(SUB) < 0) rules.skip = [rules.skip, SUB].filter(Boolean).join(', ');
makeBars();
if (cfg.control) control(cfg.control, cfg.controlOptions);
if (SP) {
  addRows();
  marks();
} else record();
addKeys();
function begin() {
  if (ready) return api;
  set(opening(), { source: 'start' });
  ready = true;
  drawBars();
  watchPage();
  watchWidth();
  return api;
}
PC.onLang(function () {
  drawBars();
  if (terms)
    change(
      function () {
        terms.order(false);
      },
      { flash: false }
    );
});
PC.keys.onChange(function () {
  setTimeout(drawBars, 0);
});
PC.onClear(function () {
  kept = null;
});
addEventListener('beforeprint', function () {
  printing = true;
  if (terms) terms.order(true);
});
addEventListener('afterprint', function () {
  printing = false;
  if (terms) terms.order(false);
});
function watchPage() {
  if (layouts.indexOf('side') < 0) return;
  var kids = new MutationObserver(function (L) {
      groups.forEach(function (g) {
        var hit =
          g.how === 'side' &&
          !g.sib &&
          L.some(function (m) {
            return m.target === g.el;
          });
        if (hit) inRows(g, g.el, g.rows);
      });
    }),
    look = function () {
      kids.disconnect();
      groups.forEach(function (g) {
        if (!g.sib) kids.observe(g.el, { childList: true });
      });
    };
  look();
  watchPage = look; // again when texts came or went
}
function watchWidth() {
  if (layouts.indexOf('side') < 0 || !window.ResizeObserver) return;
  var seen = null,
    sizes = new ResizeObserver(function () {
      if (printing || layoutNow() === shown) return;
      var was = Object.assign(get(), {});
      change(
        function () {
          lay(groups);
        },
        { flash: false, resized: true }
      );
      if (SP && SP.isOpen()) SP.refresh();
      emit(was, 'width');
    }),
    watch = function () {
      var el = area();
      if (el === seen) return;
      if (seen) sizes.unobserve(seen);
      sizes.observe((seen = el));
    };
  watch();
  hooks.push(watch);
}
