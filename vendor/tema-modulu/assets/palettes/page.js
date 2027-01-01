// page.js - the colours on the page, and when they are drawn again

// on the page: the variables in a style element of its own. !important: the theme's stored edit may hold the same names as inline
// variables (the theme editor keeps the tool's colours with it), and a tool's rules for its dark themes are more exact than :root
let sheet = null;
let look = null;
let shown = null;
let told = '';
const onOf = (p) => {
  const r = p.light.map((c, i) => i).filter((i) => !(p.off || []).includes(i));
  return r.length >= minOn ? r : p.light.map((c, i) => i);
};
function draw(p) {
  const s = shownOf(p, F, look);
  const v = s.colors.map((c, i) => cssVar(i) + ':' + c.hex);
  F.forEach((f) => {
    v.push(...cssOf(f, s.values[f.key], look));
  });
  if (!sheet || !sheet.isConnected) {
    sheet = document.createElement('style');
    sheet.id = o.styleId || 'te-palette';
    document.head.appendChild(sheet);
  }
  const css = ':root{' + v.map((x) => x + '!important').join(';') + '}';
  if (sheet.textContent !== css) sheet.textContent = css;
  F.filter((f) => f.bodyClass && document.body).forEach((f) =>
    f.options.forEach((x) =>
      document.body.classList.toggle(f.bodyClass + (x[2] || x[0]), x[0] === s.values[f.key].value)
    )
  );
  return s;
}
function apply() {
  look = lookNow();
  mark = marks();
  const p = Object.assign({ id: cur }, full(byId(cur), FACTORY));
  const s = draw(p);
  const values = {};
  F.forEach((f) => {
    const x = s.values[f.key];
    values[f.key] = f.type === 'color' ? x.color : x.value;
  });
  shown = {
    id: cur,
    theme: look.theme,
    dark: look.dark,
    colors: s.colors.map((c) => c.hex),
    on: onOf(p),
    values,
    adapted: s.colors.map((c, i) => (c.hex !== c.chosen ? i : -1)).filter((i) => i >= 0),
  };
  shown.detail = s;
  const sig = JSON.stringify(shown);
  if (sig !== told) {
    told = sig;
    if (o.onChange)
      try {
        o.onChange(shown);
      } catch (e) {
        console.error(e);
      }
  }
  views.forEach((v) => v.sync());
}

// ---- when to draw again: the theme (its attribute, the reader's edit of it in the inline style, the print module's light theme), the
// device's appearance, the language, another tab. Attributes of <html> change while the page scrolls too: only a changed colour counts
let mark = '';
const marks = () =>
  [doc.getAttribute(themeAttr()), doc.className, doc.getAttribute('data-appearance'), doc.style.colorScheme]
    .concat([pageVar, textVar].concat(inkVars, autoVars).map((n) => doc.style.getPropertyValue(n)))
    .join('|');
const again = () => {
  if (marks() !== mark) apply();
};
const watch = new MutationObserver(again);
watch.observe(doc, { attributes: true });
darkDevice.addEventListener('change', apply);
const offLang = PC.onLang(() => views.forEach((v) => v.sync()));
const onStorage = () => {
  if (store.get(choiceKey) === choiceWas) return;
  choose();
  apply();
};
const offStored = PC.onStored(onStorage);
if (o.choiceKey) PC.pageKeys.add(choiceKey);
const offClear = PC.onClear(() => {
  if (store.get(choiceKey) !== choiceWas) onStorage();
});
if (!document.body && F.some((f) => f.bodyClass)) addEventListener('DOMContentLoaded', () => apply(), { once: true });
