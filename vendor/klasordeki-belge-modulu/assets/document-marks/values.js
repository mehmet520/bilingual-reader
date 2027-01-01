// values.js - a unit's value without its text, and with it

const textOf = (p, x) =>
  p.file.text ? String(obj(x)[p.file.text] == null ? '' : x[p.file.text]) : String(x == null ? '' : x);
function withText(p, x, text) {
  return p.file.text ? Object.assign({}, x, { [p.file.text]: text }) : text;
}
function restOf(p, x) {
  if (!p.file.text) return {};
  const r = Object.assign({}, x);
  delete r[p.file.text];
  delete r.h; // the hash of the text
  return r;
}
const canonical = (p, x) => (p.file ? withText(p, x, exact(textOf(p, x))) : x);
const usual = (p, x) => LANGS.map((l) => exact(call(p.file.heading, null, x, l)));
