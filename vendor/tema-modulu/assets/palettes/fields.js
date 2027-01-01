// fields.js - the values beside the numbered colours, and what is shown of a palette. Pure

// the values beside the numbered colours (data, read by palettes.py too)
// {key, type: 'color' | 'select' | 'ink', alpha, default, auto: {color: ['--a', '--b'], alpha: '--c'}, options: [[value, name, css]],
//  same: {older: value}, on: 'the colour the text stands on', ink: '--text', css: {'--x': '{v}'} (ink: {'--x': share}), bodyClass}
function fieldValue(f, v) {
  // -> the value as it is kept today, undefined: not one of this field's
  if (v === undefined || v === null) return undefined;
  if (f.same && Object.prototype.hasOwnProperty.call(f.same, String(v))) v = f.same[String(v)];
  if (f.type === 'select') {
    const o = f.options.find((x) => x[0] === v);
    return o ? o[0] : undefined;
  }
  if (v === 'auto') return 'auto';
  if (typeof v !== 'string' || !HEXA.test(v)) return undefined;
  return f.alpha ? v : v.slice(0, 7);
}
const fieldDefault = (f) => (f.default === undefined ? 'auto' : f.default);
function autoColor(f, look) {
  const names = [].concat((f.auto && f.auto.color) || []);
  const c = names.map((n) => look.vars[n]).find((x) => x && HEXA.test(x)) || look.ink;
  if (!f.alpha) return c.slice(0, 7);
  const a = f.auto && f.auto.alpha ? parseFloat(look.vars[f.auto.alpha]) : NaN;
  return (
    c.slice(0, 7) +
    Math.round((isNaN(a) ? 100 : a) * 2.55)
      .toString(16)
      .padStart(2, '0')
  );
}

// What the page shows of a palette in one theme. look: {dark, page, ink, inks: [the texts that stand on the colours], vars: {'--hl': …}}
// -> {colors: [{chosen, hex, ratio, ok}], values: {key: {chosen, value, color, ratio, ok, texts: [hex per share]}}}
function shownOf(p, fields, look) {
  const values = {};
  const colors = p[look.dark ? 'dark' : 'light'].map((c) => readable(c, look.inks));
  fields.forEach((f) => {
    const v = p[f.key];
    values[f.key] = { chosen: v, value: v, ok: true };
    if (f.type !== 'color') return;
    if (v === 'auto') values[f.key].auto = autoColor(f, look);
    values[f.key].color = v === 'auto' ? values[f.key].auto : v;
  });
  fields
    .filter((f) => f.type === 'ink')
    .forEach((f) => {
      const own = values[f.key];
      const fill = values[f.on];
      const shares = Object.values(f.css);
      const ink =
        []
          .concat(f.ink || [])
          .map((n) => look.vars[n])
          .find((x) => x && HEX.test(x)) || look.ink;
      const textAt = (c, share) => {
        if (own.chosen === 'auto') return textOn(c, look.page, ink, share);
        const m = over(c, look.page, share);
        return TE.contrast(own.chosen, m) >= MIN ? own.chosen : nearest(own.chosen, [[m, MIN]]);
      };
      const ratio = (c, t, share) => TE.contrast(t, over(c, look.page, share));
      own.ratio = own.chosen === 'auto' ? null : Math.min(...shares.map((x) => ratio(fill.color, own.chosen, x)));
      // each strength of the fill by itself: one on which no text reads (a middle tone) moves to the nearest tone that carries one, the others stay
      fill.at = {};
      own.texts = shares.map((share) => {
        const t = textAt(fill.color, share);
        const now = ratio(fill.color, t, share);
        fill.at[share] = fill.color;
        if (now >= MIN) return t;
        const best = (c) => Math.max(...[ink, '#000000', '#ffffff'].map((x) => ratio(c, x, share)));
        const tail = fill.color.slice(7);
        const f = TE.fit(fill.color.slice(0, 7), [], null, (x) => best(x + tail) / MIN);
        fill.at[share] = f.hex + tail;
        if (share === shares[0]) fill.ratio = now;
        fill.ok = fill.ok && f.ok;
        return textAt(fill.at[share], share);
      });
      if (fill.at[shares[0]] !== fill.color) fill.color = fill.value = fill.at[shares[0]];
      own.value = own.texts[0];
    });
  return { colors, values };
}

// the CSS of one value: ["--name:value"]. {v}: the colour or the choice, {v:0.55}: the colour in that strength (its opacity times 0.55); both
// 'initial' while it is auto: the tool's own rule counts. {over}, {over:0.55}: the opaque colour that is seen, laid over the page in that
// strength, also while it is auto: what is measured is then what is drawn
function cssOf(f, x, look) {
  return Object.keys(f.css || {}).map((n, i) => {
    if (f.type === 'ink') return n + ':' + x.texts[i];
    const t = String(f.css[n]);
    const m = f.type === 'color' && /^\{(v|over)(?::([0-9.]+))?\}$/.exec(t);
    if (!m) return n + ':' + (x.value === 'auto' ? 'initial' : t.split('{v}').join(String(x.value)));
    const share = m[2] ? +m[2] : 1;
    const c = (x.at && x.at[share]) || x.color;
    if (m[1] === 'over') return n + ':' + over(c, look.page, share);
    if (x.chosen === 'auto' && c === x.auto) return n + ':initial';
    return n + ':' + (share === 1 ? c : c.slice(0, 7) + byte(alphaOf(c) * share * 255));
  });
}
