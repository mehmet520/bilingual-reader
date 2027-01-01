// keys.js - V, the numbers of the languages

// V: the layout. 1-9: the main language, ⇧ 1-9: the second one, in the order of the language menus. Another letter for V: PageCore.keys.configure({'languages.layout': 'x'})
function addKeys() {
  var K = PC.keys,
    n = Math.min(languages.length, 9),
    add = function (k, id, label, fn) {
      K.add(k, fn, { id: 'languages.' + id, label: label, owner: 'two-languages', standalone: !!cfg.standaloneKeys });
    };
  if (n < 2) return;
  languages.slice(0, n).forEach(function (l, i) {
    add(
      String(i + 1),
      'main' + (i + 1),
      function () {
        return mt('Main language: {l}', { l: sayName(l) });
      },
      function () {
        choose(l, false);
      }
    );
  });
  K.info(
    PC.combo('shift', '1') + ' – ' + n,
    function () {
      return mt('Second language, in the order of the menus');
    },
    { id: 'languages.second', owner: 'two-languages' }
  );
  add(
    'v',
    'layout',
    function () {
      return mt('Layout of the two languages');
    },
    function () {
      cycle();
    }
  );
  // ⇧ with a number writes another character on every keyboard: the key itself counts
  document.addEventListener('keydown', function (e) {
    var d = e.shiftKey && /^Digit([1-9])$/.exec(e.code || ''),
      l = d && languages[d[1] - 1];
    if (!l || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || PC.editable(e.target) || PC.modalOpen())
      return;
    if (!K.key('languages.main' + d[1]) || !(K.enabled() || (K.enabled() === null && cfg.standaloneKeys))) return;
    e.preventDefault();
    choose(l, true);
  });
}
