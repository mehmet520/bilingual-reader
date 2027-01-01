// new-record.js - a record made for a text

function newId(el, sentence) {
  const base = keyOf(el) + '@' + langOf(el) + (sentence == null ? '' : '.' + sentence);
  let id = base;
  for (let n = 2; items[id] && !items[id].done; n++) id = base + '~' + n; // the key belongs to another text by now
  return id;
}
const wholeText = () => PC.places.index(scope(), { base: CT.BASE, skip: '.tc-mark, button:not(' + UNITS + ')' });
// the text around the whole paragraph: for who looks for it in the source, and to know it again on a page made since
function around(el, W) {
  W = W || wholeText();
  const r = document.createRange();
  r.selectNodeContents(el);
  const [i, j] = PC.places.span(W, r);
  return i < j ? { before: W.s.slice(Math.max(0, i - 60), i).trim(), after: W.s.slice(j, j + 60).trim() } : {};
}
// W: the text of the scope, when several records are made at once
function fresh(el, sentence, W) {
  const x = {
    id: newId(el, sentence),
    kind: 'flag',
    key: String(keyOf(el)),
    lang: langOf(el),
    type: el.localName,
    old: textOf(el),
  };
  if (cfg.stamp) x.stamp = cfg.stamp(el);
  x.place = (cfg.nameOf && cfg.nameOf(el)) || PC.places.nameOf(el, { scope: scope() });
  const a = el.closest('[id]');
  if (a && scope().contains(a) && a !== scope()) x.anchor = a.id;
  Object.assign(x, around(el, W));
  if (sentence != null) {
    x.sentence = sentence;
    x.quote = ((sentencesOf(el)[sentence] || {}).text || '').slice(0, 400);
  }
  const extra = cfg.extra && cfg.extra({ el: el, key: x.key, lang: x.lang });
  if (extra) x.extra = extra;
  return x;
}
const stamp = (x) => Object.assign(x, { updated: new Date().toISOString() });
