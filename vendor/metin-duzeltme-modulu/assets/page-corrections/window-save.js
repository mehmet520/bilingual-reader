// window-save.js - what Save, Split, Merge and Delete Sentence make of the record

// the whole text of a list of sentences: between two that followed each other what stood between them, else a space
function joined(el, parts) {
  const whole = textOf(el);
  const ends = [];
  let at = 0;
  for (const t of parts.old) {
    const i = whole.indexOf(t, at);
    if (i < 0) return parts.new.map((n) => n.t).join(' ');
    ends.push([i, (at = i + t.length)]);
  }
  let out = '';
  parts.new.forEach((n, k) => {
    const p = parts.new[k - 1];
    const a = p && p.from[p.from.length - 1];
    if (k) out += p.from.length && n.from[0] === a + 1 ? whole.slice(ends[a][1], ends[a + 1][0]) : ' ';
    out += n.t;
  });
  return out;
}

function act(what) {
  if (!cur) return;
  if (what === 'cancel') return dlg.close();
  const p = cur.parts;
  const field = $('#tc-text');
  const value = cur.el.matches('pre') ? field.value.replace(/\s+$/, '') : clean(field.value);
  const c = p && p.new[cur.i];
  if (what === 'split') {
    const i = field.selectionStart;
    const a = clean(field.value.slice(0, i));
    const b = clean(field.value.slice(i));
    if (!c || !a || !b) {
      say('Put the cursor where the sentence should be split.');
      return field.focus();
    }
    // sentences end at their end marks: without one the split would not last
    const end = /[.!?…:;。？！؟]$/.test(a) ? a : a + '.';
    p.new.splice(cur.i, 1, { t: end, from: c.from, changed: true }, { t: b, from: c.from, changed: true });
  } else if (what === 'merge') {
    const d = p && p.new[cur.i + 1];
    if (!c || !d) return;
    const t = value || c.t;
    p.new.splice(cur.i, 2, {
      t: t + ' ' + d.t,
      from: c.from.concat(d.from),
      changed: c.changed || d.changed || t !== c.t,
    });
  } else if (what === 'delete') p.new.splice(cur.i, 1);
  else if (p) {
    if (!c) {
      if (value) p.new.push({ t: value, from: [], changed: true });
    } else if (!value) p.new.splice(cur.i, 1);
    else if (value !== clean(c.t))
      p.new[cur.i] = {
        t: value,
        from: c.from,
        changed: c.from.length !== 1 || value !== clean(p.old[c.from[0]]),
      }; // written back: as it was
  }
  const x = Object.assign({}, cur.x, { reason: $('#tc-reason').value, note: $('#tc-note').value.trim() });
  for (const k of ['reason', 'note']) if (!x[k]) delete x[k];
  const el = cur.el;
  take(el, x, p, !p && canEdit && (value !== cur.line || x.kind === 'edit') ? value : null);
  if (picked.length) pick(null);
  dlg.close();
}
// a record after the window: its new text, or the plain flag it is without one
function take(el, x, parts, value) {
  delete x.parts;
  if (parts && !PC.laid.alike(parts.new, unedited(parts.old))) {
    x.kind = 'edit';
    x.new = joined(el, parts);
    x.parts = parts;
  } else if (value != null && value !== clean(x.old)) {
    x.kind = 'edit';
    x.new = value;
  } else {
    const was = x.kind === 'edit';
    x.kind = 'flag';
    delete x.new;
    if ((was || !items[x.id]) && !x.reason && !x.note) return items[x.id] ? put({ [x.id]: null }) : null; // as it was: nothing is left of it
  }
  if (x.kind === 'edit') {
    delete x.quote;
    if (x.reason === LATER.id) delete x.reason; // it has its right text: nothing is left for later
  }
  return put({ [x.id]: stamp(x) });
}

function edit(x) {
  if (!canEdit) return null;
  const t = target(x);
  if (!t) {
    say('Mark the text first.');
    return null;
  }
  const was = find(t.el, undefined, true) || null;
  let at = t.sentence;
  if (was && was.parts && at != null) at = sentenceOf(was, t.el, at);
  editWindow(was || fresh(t.el), false, t.el, at);
  return true;
}
// the sentence at a place of an edited text, in the list of its new sentences (the page may split them otherwise)
function sentenceOf(x, el, i) {
  const upTo = sentencesOf(el)
    .slice(0, i)
    .reduce((n, s) => n + s.text.replace(/\s/g, '').length, 0);
  let n = 0;
  for (let k = 0; k < x.parts.new.length; k++) {
    n += x.parts.new[k].t.replace(/\s/g, '').length;
    if (n > upTo) return k;
  }
  return Math.max(0, x.parts.new.length - 1);
}
