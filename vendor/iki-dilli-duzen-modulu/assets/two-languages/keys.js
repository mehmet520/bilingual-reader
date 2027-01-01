// keys.js - the keys

function addKeys() {
  var K = PC.keys,
    add = function (k, id, label, fn) {
      K.add(k, fn, {
        id: 'languages.' + id,
        label: label,
        owner: 'two-languages',
        standalone: !!cfg.standaloneKeys,
      });
    },
    named = function (s, l) {
      return function () {
        return mt(s, { l: sayName(l) });
      };
    },
    press = function (l, second) {
      return function () {
        choose(l, second);
      };
    };
  if (terms && cfg.termsKey && terms.any())
    add(cfg.termsKey, 'terms', named('Terms in the other language'), function () {
      setTerms(html.dataset.tlTerms === 'off');
    });
  if (languages.length < 2) return;
  languages.forEach(function (l) {
    var k = cfg.keys && cfg.keys[l];
    if (!k) return;
    add(k.toLowerCase(), 'main.' + l, named('Main language: {l}', l), press(l, false));
    add(k.toUpperCase(), 'second.' + l, named('Second language: {l}', l), press(l, true));
  });
  if (cfg.layoutKey)
    add(cfg.layoutKey, 'layout', named('Layout of the two languages'), function () {
      cycle();
    });
  if (!cfg.numbers) return;
  languages.slice(0, 9).forEach(function (l, i) {
    add(String(i + 1), 'main' + (i + 1), named('Main language: {l}', l), press(l, false));
  });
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
