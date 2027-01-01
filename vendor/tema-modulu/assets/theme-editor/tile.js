// tile.js - a theme as a small tile, and the themes read from a style sheet

// swatch: page field, card inset, "Aa" in the text colour, box stripe
// map: which tokens draw the card and the box stripe (study: surface, task-bg; reading page: {card: 'side', box: 'code'})
function swatch(t, map) {
  var c = t[(map && map.card) || 'surface'] || t.surface,
    b = t[(map && map.box) || 'task-bg'] || t.tint || c;
  return (
    '<span class="te-sw" style="background:' +
    t.paper +
    '"><span class="te-sw-c" style="background:' +
    c +
    ';color:' +
    t.ink +
    '">Aa<span class="te-sw-b" style="background:' +
    b +
    '"></span></span></span>'
  );
}
// themes.css -> {id: {token: value}} (blocks [data-theme-name="id"]{...}; a tool that rewrote the selectors to its own attribute,
// e.g. :root[data-theme="id"], is read the same way)
function parseThemes(css) {
  var o = {},
    re = /\[data-theme(?:-name)?="([\w-]+)"\]\s*\{([^}]*)\}/g,
    m;
  while ((m = re.exec(css))) {
    var t = {},
      r2 = /--([\w-]+)\s*:\s*([^;]+);?/g,
      d;
    while ((d = r2.exec(m[2]))) t[d[1]] = d[2].trim();
    o[m[1]] = t;
  }
  return o;
}
