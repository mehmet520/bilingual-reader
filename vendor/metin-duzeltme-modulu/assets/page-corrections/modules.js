// modules.js - the key, the settings, the contents, printing, languages and clearing

function barExtra() {
  return {
    label: '⚑\uFE0E',
    title: mt('Flags the marked text ({key:corrections.flag})'),
    show: (x) =>
      canFlag &&
      !(SP && SP.get && SP.get('flagButton') === false) &&
      !!(x && x.range ? unitOf(x.range.startContainer) : true),
    run: (x) => flag(x && x.range),
  };
}
if (SP && SP.row && canFlag && cfg.settingsRow !== false) {
  if (SP.group)
    SP.group({
      id: 'general:selbuttons',
      tab: 'general',
      title: () => mt('Buttons shown at selected text'),
      note: false,
    });
  SP.row({
    key: 'flagButton',
    type: 'switch',
    group: SP.group ? 'general:selbuttons' : undefined,
    tab: 'general',
    default: true,
    label: () => '⚑\uFE0E ' + mt('Flag'),
    tip: () => mt('Shows a button that flags the marked text'),
  });
}
if (SP && SP.pageData)
  SP.pageData({
    keys: () => (listed().length ? rec.keys() : []),
    label: () =>
      listed().length === 1 ? mt('1 correction or flag') : mt('{n} corrections and flags', { n: listed().length }),
  });
if (canFlag && cfg.keyboard !== false)
  PC.keys.add('f', () => flag(), {
    id: 'corrections.flag',
    label: () => mt('Flag'), // what for, the tool says in its own list of keys
    owner: 'metin-duzeltme-modulu',
  });
if (CP && CP.addView)
  CP.addView({
    id: 'corrections',
    title: () => mt('Corrections'),
    render: (el) => list(el.appendChild(document.createElement('div'))),
  });
if (CP && CP.add && cfg.contentsRow !== false)
  CP.add({
    id: 'corrections',
    title: () => mt('Corrections'),
    count: () => api.count(),
    order: 60,
    onSelect: () => CP.show('corrections'),
  });
let paper = null;
if (cfg.print && cfg.print.part)
  cfg.print.part({
    id: 'corrections',
    label: () => mt('Corrections'),
    tip: () => mt('Prints what you corrected and flagged'),
    default: false,
    order: 60,
    when: () => listed().length > 0,
    elements: () => {
      if (!paper) {
        paper = document.createElement('section');
        paper.className = 'tc-paper tc-list';
        scope().after(paper);
      }
      paper.lang = mt.lang();
      paper.innerHTML = `<h2>${esc(mt('Corrections'))}</h2>${cards(listed())}`;
      return [paper];
    },
  });
if (cfg.doc) {
  cfg.doc.part(part());
  if (cfg.doc.output) cfg.doc.output(output());
}
PC.onLang(() => {
  label();
  drawBar();
  if (pop.isOpen()) pop.close('lang');
  draw();
  lists.forEach(render);
});
PC.onClear(() => {
  items = {};
  if (open()) dlg.close();
  refresh();
});
