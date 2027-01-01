// texts.js - the texts of the page, as they were made and as sentences

function unitOf(node) {
  const e = node && node.nodeType !== 1 ? node.parentElement : node;
  if (!e || !e.closest) return null;
  if (cfg.unitAt) return cfg.unitAt(e);
  const u = e.closest(UNITS);
  return u && scope().contains(u) && keyOf(u) ? u : null;
}
const units = () => Array.from(scope().querySelectorAll(UNITS)).filter((u) => keyOf(u) && !u.closest('.tc-mark'));
const langOf = (el) => (cfg.langOf ? cfg.langOf(el) : (el.closest('[lang]') || document.documentElement).lang || '');
// the text as the page was made: the host's untouched copy of it (cfg.original), else what stands there before the first change
function originalOf(el) {
  let o = original.get(el);
  if (!o) {
    const from = (cfg.original && cfg.original(el)) || el;
    o = { nodes: Array.from(from.childNodes, (n) => n.cloneNode(true)), text: CT.text(from) };
    original.set(el, o);
  }
  return o;
}
const textOf = (el) => (original.has(el) || cfg.original ? originalOf(el).text : CT.text(el));
// the sentences on the page now, wherever they stand: [{text, range}]; make: the host cuts a paragraph that is not cut yet
function sentencesOf(el, make) {
  if (!cfg.parts) return [];
  const list = cfg.sentences
    ? cfg.sentences(el, !!make)
    : PC.sentences
      ? PC.sentences.of(el, { lang: langOf(el), skip: '.tc-mark' })
      : [];
  // a host's element becomes a range only when one is asked for: thousands of living ranges slow every change of the page down
  return list
    .map((s) => ({
      text: clean(s.text),
      el: s.el,
      get range() {
        if (s.range) return s.range;
        const r = document.createRange();
        r.selectNodeContents(s.el);
        return r;
      },
    }))
    .filter((s) => s.text);
}
// the sentence of a flag: by its words, whatever number it has now (another rule may cut the text by now), else by its number
function sentenceOfFlag(x, list) {
  const w = clean(x.quote || '').slice(0, 60);
  if (!w) return list[x.sentence] ? x.sentence : -1;
  const near = (ok) =>
    list
      .flatMap((s, i) => (ok(s.text) ? [i] : []))
      .sort((a, b) => Math.abs(a - x.sentence) - Math.abs(b - x.sentence))[0];
  for (const ok of [(s) => s.startsWith(w), (s) => s.length > 3 && w.startsWith(s), (s) => s.includes(w)]) {
    const i = near(ok);
    if (i != null) return i;
  }
  return -1;
}
