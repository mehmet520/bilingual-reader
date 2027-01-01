// Printing: orientation and paper size (preparePrint), and the texts as sections for the range of the print module (printSections). The two columns print as they stand on
// the screen (the two-languages module). Uses: reading-view.js (TEXTS, titleOf, lessonOf). The print module's window is made in modules.js.

const pageStyle = document.createElement('style');
document.head.appendChild(pageStyle);
function preparePrint() {
  const size = document.getElementById('pdfsize').value,
    o = document.getElementById('pdforient').value;
  pageStyle.textContent =
    '@page{size:' + size + ' ' + o + ';margin:' + (size === 'A5' ? '8mm 8mm 10mm' : '12mm 12mm 14mm') + '}';
}
['pdfsize', 'pdforient'].forEach((id) => {
  const el = document.getElementById(id),
    v = store.get(id);
  if (v && [...el.options].some((o) => o.value === v)) el.value = v;
  el.addEventListener('change', () => store.set(id, el.value));
});

// Print…'s range (the print module's; made in modules.js): the texts as its sections, each under its module and lesson title. The one being read is the
// one shown in Single Page, else the one on the reading line. The word lists stand in the last text but belong to the whole file: they are no part of that text's section
function printSections() {
  const R = [],
    up = new Map(),
    own = (e, id, label, parent) => {
      if (!up.has(e)) {
        up.set(e, id);
        R.push({ id, label, parent, elements: e });
      }
      return id;
    };
  TEXTS.forEach((a) => {
    const sec = a.closest('section.module'),
      les = lessonOf(a);
    let p = null;
    if (sec) p = own(sec, sec.id, (sec.querySelector(':scope>h2') || sec).textContent.trim(), null);
    if (les) {
      const t = les.textContent.trim();
      p = own(les, les.id || (p || '') + '/' + t, t, p);
    }
    const w = a.querySelector('#wm-lists');
    R.push({
      id: a.id,
      label: titleOf(a),
      parent: p,
      elements: w && w.parentElement === a ? [...a.children].filter((e) => e !== w) : a,
    });
  });
  return R;
}
