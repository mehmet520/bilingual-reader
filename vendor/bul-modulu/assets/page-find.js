// page-find.js - Find on a single-file page (bul-modulu skill): 🔍 and / open a find bar; the matches are highlighted while typing,
// "3 / 12", Enter / ⇧ Enter and ↑ ↓ go through them, Esc removes the marks and gives the focus back. A letter without a mark finds the
// marked ones (uber: über, sogus: soğuş, ss: ß, i: ı İ), case does not matter in the text's language. The marks are drawn with the
// CSS Custom Highlight API: the page's text is never changed (other modules' marks stay, a long page stays fast). A match in a
// closed <details> or in a part the host hides (a tab, a page of Single Page) opens it through the host's hook. Settings, panels,
// menus and formula internals (KaTeX MathML) are never searched; the visible formula text is. Per-part counts go to the Contents
// panel (icindekiler-modulu) when it is there. The texts, the single key / and one panel at a time are the page core's (sayfa-cekirdegi,
// PageCore); / runs while the settings module's Single-key shortcuts switch is on. One global: PageFind; needs PageCore (its head()
// brings it). No network. API: the skill's README.md; rules: arayuz-tasarimi ui-template.md §6.
var PageFind = (function () {
  'use strict';
  var VERSION = '1.5.0';
  // @part page-find/module.js      what the module shares: the texts, the icons, the page core's helpers, how marks are drawn
  // @part page-find/matching.js    when a word is found: letters with and without marks, capitals, white space, formulas

  function create(cfg) {
    // @part page-find/setup.js       one page's find bar: what the topics share, the texts, where it searches

    // @part page-find/index.js       the searchable text, built once and again after the page changed

    // @part page-find/marks.js       the marks on the matches
    // @part page-find/counts.js      how many matches each part of the page has (the Contents panel shows them)
    // @part page-find/search.js      looking for a word, the number of the match, going from one to the next

    // @part page-find/bar.js         the find bar and its place
    // @part page-find/open-close.js  opening and closing, Esc

    // @part page-find/keys.js        the keys: /, ⌘ G
    // @part page-find/start.js       the 🔍 button, clearing the page's data, another display language, the start

    // @part page-find/api.js         what the host may ask for (README.md)
    return api;
  }

  return {
    create: create,
    TEXT: TEXT,
    icon: icon,
    version: VERSION,
    match: function (text, q, lg) {
      // for tests: [[start, end]] in text
      var U = [];
      Array.from(text).forEach(function (ch, o) {
        if (WS.test(ch)) {
          U.push({ c: ' ', b: ' ', o: o, s: true, g: 0 });
          return;
        }
        pushChar(U, ch, lg, 0, o, false, 0);
      });
      return matchAll(U, queryUnits(q, lg)).map(function (r) {
        return [U[r[0]].o, U[r[1]].e];
      });
    },
  };
})();
// @part page-find/declaration.js  what the page set-up (sayfa-kurulumu-modulu) has to know
