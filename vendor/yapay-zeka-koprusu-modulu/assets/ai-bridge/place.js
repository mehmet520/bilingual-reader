// place.js - where it stands on the page

// the default place: the headings before it (h1–h4, as a path), the nearest id, the block around it
function defaultPlace(x) {
  var r = rootEl(),
    el = x.el,
    stack = [];
  [].forEach.call(r.querySelectorAll('h1,h2,h3,h4'), function (h) {
    if (!(h === el || h.contains(el) || h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) return;
    var lv = +h.tagName.slice(1);
    while (stack.length && stack[stack.length - 1].lv >= lv) stack.pop();
    stack.push({ lv: lv, h: h });
  });
  var idEl = el.closest('[id]'),
    anchor = idEl && r.contains(idEl) && idEl !== r ? idEl.id : '';
  if (!anchor)
    for (var i = stack.length - 1; i >= 0; i--)
      if (stack[i].h.id) {
        anchor = stack[i].h.id;
        break;
      }
  var block = el.closest('p,li,dd,dt,blockquote,td,th,pre,figure,tr') || el,
    ctx = textOf(block, { tex: true });
  var title = pageInfo().title.replace(/\s+/g, ' ').trim(); // the page's own title (often the h1) is the record's page, not a part of the place
  return {
    place: stack
      .map(function (s) {
        return flat(textOf(s.h, { shown: false })).slice(0, 90);
      })
      .filter(function (t) {
        return t && t !== title;
      })
      .join(' › '),
    anchor: anchor,
    link: location.href.split('#')[0] + (anchor ? '#' + anchor : ''),
    context: ctx,
    context_label: '',
    extra: {},
    sections: [],
  };
}
// the host's hook wins field by field: placeOf(x) -> {place, anchor, link, context, context_label, extra, sections, quote, chat}
function placeInfo(x) {
  var d = defaultPlace(x),
    h = cfg.placeOf ? cfg.placeOf(x) || {} : {};
  Object.keys(h).forEach(function (k) {
    if (h[k] != null) d[k] = h[k];
  });
  if (h.anchor != null && h.link == null) d.link = location.href.split('#')[0] + (h.anchor ? '#' + h.anchor : '');
  return d;
}
B.placeOf = placeInfo;
// the marked text as the record has it: the host's own, else with every formula as $TeX$ (what an AI reads best)
function quoteOf(x) {
  return x.text ? (cfg.quoteOf ? cfg.quoteOf(x) : x.range ? flat(textOf(x.range, { tex: true })) : '') || x.text : '';
}
function answerLang() {
  var a = get('ailang', 'auto');
  return a && a !== 'auto' ? a : lang();
}
