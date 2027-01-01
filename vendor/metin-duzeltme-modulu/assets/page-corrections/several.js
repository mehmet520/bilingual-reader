// several.js - the sentences picked: one is opened, several are deleted or merged at once

function many() {
  if (picked.length === 1) return edit(named(picked[0])); // on a phone a tap picks: this is the way to its text
  const list = picked.map((p) => {
    const x = find(p.el, undefined, true) || fresh(p.el);
    const old = x.parts ? x.parts.old : sentencesOf(p.el).map((s) => s.text);
    return {
      el: p.el,
      x: x,
      i: x.parts ? sentenceOf(x, p.el, p.i) : p.i,
      parts: { old: old, new: x.parts ? copyOf(x.parts.new) : unedited(old) },
    };
  });
  const ix = list.map((p) => p.i).sort((a, b) => a - b);
  const one =
    new Set(list.map((p) => p.el)).size === 1 && ix.length > 1 && ix.every((v, k) => !k || v === ix[k - 1] + 1);
  const done = (changes) => {
    const was = put(changes);
    pick(null);
    say('{n} sentences changed', { n: list.length }, { undo: () => put(was) });
  };
  const record = (el, x, parts) => {
    const y = Object.assign({}, x, { kind: 'edit', parts: parts, new: joined(el, parts) });
    delete y.quote;
    return PC.laid.alike(parts.new, unedited(parts.old)) ? null : stamp(y);
  };
  PC.dialog({
    title: mt('{n} Sentences', { n: list.length }),
    html:
      '<ol class="tc-many">' +
      list
        .map((p) => `<li lang="${esc(p.x.lang || '')}">${esc(p.parts.new[p.i] ? p.parts.new[p.i].t : '')}</li>`)
        .join('') +
      '</ol>',
    className: 'tc-dlg',
    lang: mt.lang(),
    buttons: [['cancel', mt('Cancel')]].concat(one ? [['merge', mt('Merge Selected')]] : [], [
      ['delete', mt('Delete Selected')],
    ]),
    onClose: (v) => {
      if (v === 'merge') {
        const p = list[0];
        const a = ix[0];
        const some = p.parts.new.slice(a, ix[ix.length - 1] + 1);
        p.parts.new.splice(a, some.length, {
          t: some.map((n) => n.t).join(' '),
          from: some.flatMap((n) => n.from),
          changed: some.some((n) => n.changed),
        });
        done({ [p.x.id]: record(p.el, p.x, p.parts) });
      } else if (v === 'delete') {
        const by = new Map();
        for (const p of list) {
          if (!by.has(p.el)) by.set(p.el, { x: p.x, parts: p.parts, out: [] });
          by.get(p.el).out.push(p.i);
        }
        const changes = {};
        for (const [el, p] of by) {
          p.parts.new = p.parts.new.filter((n, i) => !p.out.includes(i));
          changes[p.x.id] = record(el, p.x, p.parts);
        }
        done(changes);
      }
      back();
    },
  });
}
