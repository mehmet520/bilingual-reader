// Printing: the two columns laid out row by row for the print (preparePrint, clearRows), orientation and paper size, and the texts as sections for the range
// of the print module (printSections). Uses: reading-view.js (TEXTS, titleOf, lessonOf). The print module's window is made in modules.js.

// PDF: in print the side by side view is laid out row by row (the same block of both languages in each row); the on-screen height matching
// was invalid at the print width.
function buildRows() {
  document.querySelectorAll('article.sbs').forEach((a) => {
    const on = a.querySelector('.v.on'),
      sd = a.querySelector('.v.side');
    if (!on || !sd || on.closest('.prn-off')) return; // a text outside the range chosen (the last one may stay for its word lists)
    const box = document.createElement('div');
    box.className = 'rows';
    on.querySelectorAll('[data-p]').forEach((e) => {
      const o = sd.querySelector('[data-p="' + e.dataset.p + '"]');
      const row = document.createElement('div');
      row.className = 'row';
      [e, o].forEach((x, i) => {
        const c = document.createElement('div');
        c.className = 'cell';
        c.lang = (i ? sd : on).lang;
        if (x) {
          let k = x.cloneNode(true);
          k.style.minHeight = '';
          k.classList.remove('flash');
          if (x.tagName === 'LI') {
            const ul = document.createElement(x.parentElement && x.parentElement.tagName === 'OL' ? 'ol' : 'ul');
            ul.appendChild(k);
            k = ul;
          }
          c.appendChild(k);
        }
        row.appendChild(c);
      });
      box.appendChild(row);
    });
    [...a.querySelectorAll(':scope>.v')].pop().after(box);
    a.classList.add('printing');
  });
} // where the text stands: the word lists follow it
function clearRows() {
  document.querySelectorAll('.rows').forEach((r) => r.remove());
  document.querySelectorAll('article.printing').forEach((a) => a.classList.remove('printing'));
}
const pageStyle = document.createElement('style');
document.head.appendChild(pageStyle);
function preparePrint() {
  clearRows();
  if (document.body.classList.contains('sbs')) buildRows();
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
