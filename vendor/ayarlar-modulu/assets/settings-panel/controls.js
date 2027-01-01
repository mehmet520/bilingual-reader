// controls.js - the control of each type of row, and the names of the tabs

function rid(r) {
  return r.id || uid + '-r-' + String(r.key).replace(/[^\w-]/g, '_');
}
function visibleTabs() {
  return tabs
    .filter(function (t) {
      return (
        t.render ||
        groups.some(function (g) {
          return g.tab === t.id && g.rows.length;
        })
      );
    })
    .sort(function (a, b) {
      return a.order - b.order || a.seq - b.seq;
    });
}
function tabLabel(t) {
  return t.label ? ht(t.label) : STD_LABEL[t.id] ? mt(STD_LABEL[t.id]) : t.id;
}
function themeName(id) {
  return mt(THEME_NAMES[id] || id);
}
function tilesHtml(r) {
  var TE = window.ThemeEditor,
    pr = presets();
  if (!pr || !TE) return '';
  var v = get(r.key),
    dk = darkNow(v);
  return THEMES[dk ? 'dark' : 'light']
    .map(function (id) {
      var ed = TE.stored ? TE.stored(themeKey(r), id) : null,
        t = Object.assign({}, pr[id] || {}, ed || {});
      return (
        '<button type="button" class="spm-tile' +
        (ed ? ' edited' : '') +
        '" role="radio" aria-checked="false" data-v="' +
        id +
        '" aria-label="' +
        esc(themeName(id) + (ed ? ' (' + mt('edited') + ')' : '')) +
        '">' +
        (t.paper ? TE.swatch(t, r.swatch) : '') +
        '<span class="spm-tn">' +
        esc(themeName(id)) +
        '</span></button>'
      );
    })
    .join('');
}
function control(r) {
  var id = rid(r),
    lab = esc(ht(r.label)),
    o;
  switch (r.type) {
    case 'switch':
      return (
        '<label class="spm-l" for="' +
        id +
        '">' +
        lab +
        '</label><input type="checkbox" role="switch" class="spm-sw" id="' +
        id +
        '">'
      );
    case 'select':
      o = opts(r)
        .map(function (x, i) {
          return '<option value="' + i + '"' + (x[3] ? ' disabled' : '') + '>' + esc(ht(x[1])) + '</option>';
        })
        .join('');
      return '<label class="spm-l" for="' + id + '">' + lab + '</label><select id="' + id + '">' + o + '</select>';
    case 'segmented':
      o = opts(r)
        .map(function (x, i) {
          return (
            '<button type="button" role="radio" aria-checked="false" tabindex="-1" data-i="' +
            i +
            '"' +
            (x[2] ? ' title="' + esc(ht(x[2])) + '"' : '') +
            '>' +
            esc(ht(x[1])) +
            '</button>'
          );
        })
        .join('');
      return (
        '<span class="spm-l" id="' +
        id +
        '-l">' +
        lab +
        '</span><span class="spm-seg" role="radiogroup" aria-labelledby="' +
        id +
        '-l" id="' +
        id +
        '">' +
        o +
        '</span>'
      );
    case 'number':
      return (
        '<span class="spm-l" id="' +
        id +
        '-l">' +
        lab +
        '</span><span class="spm-num" role="group" aria-labelledby="' +
        id +
        '-l">' +
        '<button type="button" class="spm-sb" data-act="dec" aria-label="' +
        esc(mt('Decrease')) +
        '">' +
        icon('minus') +
        '</button>' +
        '<span class="spm-val"><input type="text" inputmode="decimal" role="spinbutton" id="' +
        id +
        '" aria-labelledby="' +
        id +
        '-l" autocomplete="off" spellcheck="false"' +
        (r.min != null ? ' aria-valuemin="' + r.min + '"' : '') +
        (r.max != null ? ' aria-valuemax="' + r.max + '"' : '') +
        '>' +
        (r.unit ? '<span class="spm-u" aria-hidden="true">' + esc(ht(r.unit)) + '</span>' : '') +
        '</span>' +
        '<button type="button" class="spm-sb" data-act="inc" aria-label="' +
        esc(mt('Increase')) +
        '">' +
        icon('plus') +
        '</button>' +
        (r.reset
          ? '<button type="button" class="spm-sb spm-rst" data-act="reset">' + icon('reset') + '</button>'
          : '') +
        '</span>'
      );
    case 'range':
      return (
        '<label class="spm-l" for="' +
        id +
        '">' +
        lab +
        '</label><span class="spm-rng"><input type="range" id="' +
        id +
        '" min="' +
        (r.min || 0) +
        '" max="' +
        (r.max == null ? 100 : r.max) +
        '" step="' +
        (r.step || 1) +
        '"><span class="spm-val"><input type="text" inputmode="decimal" data-act="box" aria-label="' +
        lab +
        '" autocomplete="off">' +
        (r.unit ? '<span class="spm-u" aria-hidden="true">' + esc(ht(r.unit)) + '</span>' : '') +
        '</span></span>'
      );
    case 'colour':
      return (
        '<label class="spm-l" for="' +
        id +
        '">' +
        lab +
        '</label><span class="spm-colw"><input type="color" class="spm-col" id="' +
        id +
        '"><output class="spm-hex" for="' +
        id +
        '"></output></span>'
      );
    case 'text':
      return (
        '<label class="spm-l" for="' +
        id +
        '">' +
        lab +
        '</label><input type="text" class="spm-txt" id="' +
        id +
        '" autocomplete="off" spellcheck="false"' +
        (r.placeholder ? ' placeholder="' + esc(ht(r.placeholder)) + '"' : '') +
        ' aria-describedby="' +
        id +
        '-e">'
      );
    case 'button':
      return r.button
        ? '<span class="spm-l">' +
            lab +
            '</span><button type="button" class="spm-btn" id="' +
            id +
            '">' +
            esc(ht(r.button)) +
            '</button>'
        : '<button type="button" class="spm-btn wide" id="' + id + '">' + lab + '</button>';
    case 'custom':
      return (
        (r.label ? '<span class="spm-l spm-cl">' + lab + '</span>' : '') +
        '<div class="spm-custom" id="' +
        id +
        '"></div>'
      );
    case 'theme':
      var tiles = tilesHtml(r),
        TE = window.ThemeEditor;
      return (
        '<div class="spm-theme"><div class="spm-segrow"><span class="spm-seg spm-seg3" role="radiogroup" aria-label="' +
        esc(mt('Appearance')) +
        '" id="' +
        id +
        '">' +
        [
          ['light', 'Light'],
          ['dark', 'Dark'],
          ['system', 'System', 'Follows the light or dark setting of your device'],
        ]
          .map(function (x) {
            return (
              '<button type="button" role="radio" aria-checked="false" tabindex="-1" data-mode="' +
              x[0] +
              '"' +
              (x[2] ? ' title="' + esc(mt(x[2])) + '"' : '') +
              '>' +
              esc(mt(x[1])) +
              '</button>'
            );
          })
          .join('') +
        '</span>' +
        (tiles && r.editor && TE && TE.mount
          ? '<button type="button" class="spm-sb spm-tedit" aria-label="' +
            esc(mt('Edit Theme')) +
            '" title="' +
            esc(mt('Opens the colours of the selected theme for changing; the other themes stay as they are')) +
            '" aria-expanded="false" aria-controls="' +
            id +
            '-ed">' +
            icon('pencil') +
            '</button>'
          : '') +
        '</div>' +
        (tiles
          ? '<div class="spm-tiles" role="radiogroup" aria-label="' +
            esc(mt('Theme')) +
            '">' +
            tiles +
            '</div><div class="spm-teditor" id="' +
            id +
            '-ed" role="group" aria-label="' +
            esc(mt('Edit Theme')) +
            '" hidden></div>'
          : '') +
        '</div>'
      );
  }
  return '';
}
