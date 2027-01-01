// view-fields.js - the other values

function fieldsBox() {
  at.fbox = h(
    'div',
    { class: 'tp-fields', role: 'group', 'aria-label': ht(spec.title) || null },
    spec.title ? h('span', { class: 'tp-h' }, ht(spec.title)) : null
  );
  return F.map((f) => {
    const id = U + '-f-' + f.key;
    const x = { f, note: '' };
    const line = (label, ...kids) => h('div', { class: 'tp-line', title: f.tip ? ht(f.tip) : null }, label, ...kids);
    const lab = (t, to) => h('label', { for: to }, t);
    x.note = h('p', { class: 'tp-note', id: id + '-n', hidden: true });
    if (f.type === 'color') {
      x.input = h('input', {
        type: 'color',
        class: 'tp-col',
        id,
        'aria-describedby': id + '-n',
        oninput: () =>
          edit((p) => (p[f.key] = x.input.value + (f.alpha ? shown.detail.values[f.key].color.slice(7) || 'ff' : ''))),
        onchange: () => say(x.note.textContent),
      });
      at.fbox.append(line(lab(ht(f.label), id), x.input));
      if (f.alpha) {
        x.op = h('input', {
          type: 'range',
          id: id + '-o',
          min: '10',
          max: '100',
          step: '5',
          'aria-label': ht(f.alphaLabel) || null,
          oninput: () =>
            edit(
              (p) =>
                (p[f.key] =
                  (p[f.key] === 'auto' ? shown.detail.values[f.key].color : p[f.key]).slice(0, 7) +
                  Math.round(x.op.value * 2.55)
                    .toString(16)
                    .padStart(2, '0'))
            ),
        });
        x.out = h('output', { for: id + '-o' });
        at.fbox.append(line(lab(mt('Opacity'), id + '-o'), h('span', { class: 'tp-rng' }, x.op, x.out)));
      }
    } else if (f.type === 'select') {
      x.sel = h(
        'select',
        { id, onchange: () => edit((p) => (p[f.key] = f.options[x.sel.selectedIndex][0])) },
        ...f.options.map((q, i) => h('option', { value: i }, ht(q[1])))
      );
      at.fbox.append(line(lab(ht(f.label), id), x.sel));
    } else {
      x.sel = h(
        'select',
        {
          id,
          onchange: () => edit((p) => (p[f.key] = x.sel.selectedIndex ? shown.detail.values[f.key].value : 'auto')),
        },
        h('option', { value: 'auto' }, mt('Automatic')),
        h('option', { value: 'custom' }, mt('Custom'))
      );
      x.input = h('input', {
        type: 'color',
        class: 'tp-col',
        'aria-label': ht(f.customLabel) || ht(f.label),
        'aria-describedby': id + '-n',
        oninput: () => edit((p) => (p[f.key] = x.input.value)),
        onchange: () => say(x.note.textContent),
      });
      at.fbox.append(line(lab(ht(f.label), id), h('span', { class: 'tp-two' }, x.input, x.sel)));
    }
    at.fbox.append(x.note);
    return x;
  });
}
function syncFields(p) {
  at.fields.forEach((x) => {
    const f = x.f;
    const s = shown.detail.values[f.key];
    let note = '';
    if (f.type === 'color') {
      const c = p[f.key] === 'auto' ? autoColor(f, look) : p[f.key];
      put(x.input, 'value', c.slice(0, 7).toLowerCase());
      if (x.op) {
        const v = String(Math.round(parseInt(c.slice(7, 9) || 'ff', 16) / 2.55));
        if (document.activeElement !== x.op || Math.abs(x.op.value - v) >= 5) x.op.value = v;
        put(x.out, 'textContent', lang === 'tr' ? '%' + v : lang === 'de' ? v + ' %' : v + '%');
      }
      if (s.ratio) note = adapted(s.color.slice(0, 7), s.ratio);
    } else if (f.type === 'select') {
      x.sel.selectedIndex = f.options.findIndex((q) => q[0] === p[f.key]);
    } else {
      const own = p[f.key] !== 'auto';
      x.sel.selectedIndex = own ? 1 : 0;
      x.input.hidden = !own;
      if (own) {
        put(x.input, 'value', p[f.key].toLowerCase());
        const other = s.texts.find((t) => t !== s.chosen);
        if (other) note = adapted(other, s.ratio, 'text');
      }
    }
    put(x.note, 'textContent', note);
    x.note.hidden = !note;
  });
}
