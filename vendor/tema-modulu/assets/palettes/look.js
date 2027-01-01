// look.js - the theme shown: its colours as the browser has them

let probe = null;
function readVar(cs, name) {
  const v = cs.getPropertyValue(name).trim();
  if (!v || HEXA.test(v)) return v.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(v))
    return (
      '#' +
      [...v.slice(1)]
        .map((x) => x + x)
        .join('')
        .toLowerCase()
    );
  if (!/\(|^[a-z]+$/i.test(v)) return v; // a number: 30%
  if (!probe) probe = document.createElement('span');
  probe.style.cssText = 'display:none;color:var(' + name + ')';
  document.head.appendChild(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  const n = (c.match(/-?[0-9.]+(e-?[0-9]+)?/g) || []).map(Number);
  if (n.length < 3) return '';
  return hexOf(n.slice(0, 3).map((x) => Math.max(0, Math.min(255, /^color\(/.test(c) ? x * 255 : x))));
}
const pageVar = o.page || '--paper';
const textVar = o.text || '--ink';
const inkVars = [].concat(o.ink || []);
const autoVars = [].concat(
  ...F.map((f) => [].concat((f.auto && f.auto.color) || [], (f.auto && f.auto.alpha) || [], f.ink || []))
);
const themeAttr = () =>
  o.attr || (SP && SP.themeAttr()) || (doc.hasAttribute('data-theme') ? 'data-theme' : 'data-theme-name');
const darkDevice = matchMedia('(prefers-color-scheme: dark)');
function lookNow() {
  const cs = getComputedStyle(doc);
  const solid = (n) => {
    const v = readVar(cs, n);
    return HEXA.test(v) ? v.slice(0, 7) : '';
  };
  const scheme = cs.colorScheme;
  const page = solid(pageVar) || (scheme.includes('dark') && !scheme.includes('light') ? '#000000' : '#ffffff');
  const dark =
    scheme.includes('dark') && scheme.includes('light')
      ? darkDevice.matches
      : scheme.includes('dark') || (scheme === 'normal' && TE.contrast(page, '#ffffff') > TE.contrast(page, '#000000'));
  const ink = solid(textVar) || (dark ? '#ffffff' : '#000000');
  // inkVars[0]: the text on the colours when it is not the theme's own; the others stand on them too
  const own = inkVars.length ? solid(inkVars[0]) : '';
  const vars = {};
  autoVars.forEach((n) => (vars[n] = readVar(cs, n)));
  return {
    theme: doc.getAttribute(themeAttr()) || '',
    dark,
    page,
    ink,
    own,
    inks: [own || ink].concat(inkVars.slice(1).map(solid).filter(Boolean)),
    vars,
  };
}
function themeName(id) {
  if (!id) return '';
  if (o.themeName) return ht(o.themeName(id));
  const n = id[0].toUpperCase() + id.slice(1);
  return SP && SP.text ? SP.text(n) : n;
}
