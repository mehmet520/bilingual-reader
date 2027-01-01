// settings-rows.js - the choice as rows of the settings module

var ROW = Object.assign({ main: 'lang', two: 'two', second: 'side', layout: 'layout', terms: 'terms' }, cfg.rows || {}),
  self = false,
  REC = null,
  kept = null;
function tip(s, k) {
  return k ? s.replace('{k}', k) : s.replace(/ ?\(\{k\}\)/, '');
}
// the number of a language as its key is shown: "2", "⇧ 2"; of all of them (no l): "1 – 3"
function keyOf(l, second) {
  var n = l ? languages.indexOf(l) + 1 : Math.min(languages.length, 9),
    k = PC.keys.shown('languages.main' + n);
  if (!k) return '';
  if (!l) return second ? PC.keys.shown('languages.second') : '1 – ' + k;
  return second ? PC.combo('shift', k) : k;
}
function addRows() {
  var base = {
      tab: cfg.settingsTab || 'languages',
      group: cfg.settingsGroup,
      scope: cfg.remember === 'tool' ? undefined : 'page',
    },
    row = function (key, type, label, o) {
      SP.row(
        Object.assign(
          {
            key: key,
            id: key,
            type: type,
            label: function () {
              return mt(label);
            },
          },
          base,
          o
        )
      );
    },
    opts = function () {
      return languages.map(function (l) {
        return [l, langName(l)];
      });
    },
    several = function () {
      return languages.length > 1;
    },
    two = function (get) {
      return several() && !!get(ROW.two);
    };
  row(ROW.main, 'select', 'Main language', {
    default: known(cfg.main) ? cfg.main : languages[0],
    options: opts,
    showIf: several,
    tip: function () {
      return tip(mt('Chooses the language the texts are read in ({k})'), keyOf(null, false));
    },
  });
  row(ROW.two, 'switch', 'Two languages', {
    default: cfg.second !== null,
    showIf: several,
    tip: function () {
      return mt('Shows a second language beside or under the text ({key:languages.layout})');
    },
  });
  row(ROW.second, 'select', 'Second language', {
    default: function () {
      return defaultSecond(SP.get(ROW.main));
    },
    options: opts,
    showIf: two,
    tip: function () {
      return tip(
        mt('Chooses the language beside or under the text ({k}); the main language chosen here changes places with it'),
        keyOf(null, true)
      );
    },
  });
  if (layouts.length > 1) {
    row(ROW.layout, 'select', 'Layout', {
      tab: cfg.layoutTab || 'appearance',
      group: cfg.layoutGroup,
      scope: cfg.rememberLayout === 'page' ? 'page' : undefined,
      default: firstLayout(),
      storedAs: cfg.layoutNames,
      options: function () {
        return layouts.map(function (x) {
          var room = offered().indexOf(x) >= 0;
          return [x, mt(room ? NAME[x] : 'Side by Side (in a wider window)'), null, !room];
        });
      },
      display: function () {
        return shown || state.layout;
      },
      showIf: two,
      tip: function () {
        return mt(
          'Chooses where the second language stands; without room for two columns it stands under each paragraph ({key:languages.layout})'
        );
      },
    });
  }
  if (terms)
    row(ROW.terms, 'switch', 'Terms in the other language', {
      tab: cfg.termsTab || base.tab,
      group: cfg.termsGroup,
      scope: undefined,
      default: true,
      showIf: terms.any,
      tip: function () {
        return mt('Shows the other language of a term in brackets');
      },
    });
  SP.on('*', function (v, key, info) {
    if (key === (cfg.marks || 'marks')) return marks();
    if (
      !ready ||
      self ||
      !(key === ROW.main || key === ROW.second || key === ROW.two || key === ROW.layout || key === ROW.terms)
    )
      return;
    // Reset All Settings…, the cleared page, another open copy, older keys: what the rows say now, without a notice
    if (/^(?:reset|clear|storage|migrate)$/.test(info.source)) {
      var x = fromRows();
      if (terms) setTerms(x.terms, true);
      self = true;
      set(x, { source: info.source });
      self = false;
    } else if (key === ROW.main) set({ main: v }, BY);
    else if (key === ROW.second && state.second) set({ second: v }, BY);
    else if (key === ROW.two) set({ second: v ? nextSecond() : null }, { source: 'user' });
    else if (key === ROW.layout) set({ layout: v }, { source: 'user' });
    else if (key === ROW.terms && terms) setTerms(v);
  });
}
function fromRows() {
  var m = SP.get(ROW.main),
    s = SP.get(ROW.second),
    l = layouts.length > 1 ? SP.get(ROW.layout) : layouts[0];
  return {
    main: m,
    second: !SP.get(ROW.two) ? null : s !== m ? s : defaultSecond(m),
    layout: l,
    terms: SP.get(ROW.terms) !== false,
  };
}
function firstLayout() {
  return layouts.indexOf(cfg.layout) >= 0 ? cfg.layout : layouts[0];
}
// Differentiate without color: ✓ on the chosen language button
function marks() {
  html.classList.toggle('tl-marks', SP.get(cfg.marks || 'marks') === true);
}
