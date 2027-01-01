// color.js - a colour of a palette on the page, and the nearest tone on which its text reads 7:1. Pure

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hexOf = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const byte = (v) => Math.round(v).toString(16).padStart(2, '0');
const alphaOf = (h) => (h.length > 7 ? parseInt(h.slice(7, 9), 16) / 255 : 1);
// a colour with opacity laid over the page; share: a weaker copy of it (0.55: the counterpart in the second language)
function over(fill, page, share) {
  const a = alphaOf(fill) * (share == null ? 1 : share);
  const p = rgb(page);
  return hexOf(rgb(fill).map((v, i) => v * a + p[i] * (1 - a)));
}
// the tone of `hex` (hue and chroma kept) nearest to it that meets every [colour, contrast]
const nearest = (hex, pairs) => TE.fit(hex, pairs).hex;
// the colour of the text on a fill: the theme's own when it reads 7:1 there, else black or white, whichever reads better
// (the app's autoHighlightText gives the same: tests/text-on-samples.json)
function textOn(fill, page, ink, share) {
  const m = over(fill, page, share);
  if (TE.contrast(ink, m) >= MIN) return ink;
  return TE.contrast('#000000', m) >= TE.contrast('#ffffff', m) ? '#000000' : '#ffffff';
}
const memo = new Map();
function readable(hex, inks) {
  const key = hex + inks.join('');
  let r = memo.get(key);
  if (r) return r;
  const ratio = (x) => Math.min(...inks.map((i) => TE.contrast(i, x)));
  const now = ratio(hex);
  r = { chosen: hex, hex, ratio: now, ok: true };
  if (now < MIN) {
    const f = TE.fit(
      hex,
      inks.map((i) => [i, MIN])
    );
    r.hex = f.hex;
    r.ok = f.ok;
  }
  if (memo.size > 4000) memo.clear();
  memo.set(key, r);
  return r;
}
