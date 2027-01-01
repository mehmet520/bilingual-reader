// window.js - the window: text, reason, note

let dlg = null;
let cur = null; // {id, el, x: the record as it was or a new one, parts, i, line}
const open = () => !!(dlg && dlg.open);

function build() {
  dlg = document.createElement('dialog');
  dlg.className = 'pc-dlg tc-dlg';
  dlg.innerHTML =
    '<h2 class="tc-h"></h2><p class="tc-before" hidden></p><label class="tc-l" for="tc-text"></label><textarea id="tc-text" rows="4"></textarea>' +
    '<p class="tc-hint" id="tc-hint"></p><div class="tc-row tc-sent pc-hits"><button type="button" class="pc-hit" data-do="split"></button><button type="button" class="pc-hit" data-do="merge"></button><button type="button" class="pc-hit" data-do="delete"></button></div>' +
    '<label class="tc-l" for="tc-reason"></label><select id="tc-reason"></select><label class="tc-l" for="tc-note"></label><textarea id="tc-note" rows="2"></textarea>' +
    '<div class="tc-row tc-end pc-hits"><button type="button" class="pc-hit" data-do="cancel"></button><button type="button" class="pc-hit tc-main" data-do="save"></button></div>';
  document.body.appendChild(dlg);
  PC.wireDialog(dlg, { kind: 'typed' });
  dlg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-do]');
    if (b) act(b.dataset.do);
  });
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      act('save');
    }
  });
  dlg.addEventListener('close', () => {
    if (dlg.open) return; // the event comes later: the window may be open again, for another text
    cur = null;
    if (held) {
      save();
      refresh();
    }
    back();
  });
  return dlg;
}
const $ = (s) => dlg.querySelector(s);
function label() {
  if (!dlg) return;
  dlg.lang = mt.lang();
  $('.tc-h').textContent = mt(cur && cur.onlyFlag ? 'Flagged text' : 'Correct the Text');
  $('[for="tc-text"]').textContent = mt(
    cur && cur.onlyFlag ? 'Correct text (optional)' : cur && cur.parts ? 'Sentence' : 'Text'
  );
  $('#tc-hint').textContent =
    cur && cur.parts
      ? mt('Split at Cursor makes two sentences where the cursor is.')
      : mt('A formula stands between $ signs. An empty field deletes the text.');
  $('[data-do="split"]').textContent = mt('Split at Cursor');
  $('[data-do="merge"]').textContent = mt('Merge with Next');
  $('[data-do="delete"]').textContent = mt('Delete Sentence');
  $('[data-do="cancel"]').textContent = mt('Cancel');
  $('[data-do="save"]').textContent = mt('Save');
  $('[for="tc-reason"]').textContent = mt(cur && cur.onlyFlag ? 'Why? (optional)' : 'What is wrong? (optional)');
  $('[for="tc-note"]').textContent = mt('Note (optional)');
  const sel = $('#tc-reason');
  const v = sel.value;
  sel.replaceChildren(
    new Option(mt('Choose…'), ''),
    ...reasons()
      .filter((r) => r !== LATER || !cur || cur.onlyFlag)
      .map((r) => new Option(word(r.label), r.id))
  );
  sel.value = v;
}

const unedited = (old) => old.map((t, i) => ({ t: t, from: [i], changed: false }));
const copyOf = (v) => JSON.parse(JSON.stringify(v));
// the window for a record (or a new one of el). onlyFlag: a flag's details, the text field holds the text as it is
function editWindow(x, onlyFlag, el, at) {
  el = el || state[x.id].el;
  if (!el) return;
  if (!dlg) build();
  cur = { x: x, el: el, onlyFlag: !!onlyFlag || !canEdit, i: 0, parts: null };
  if (cfg.parts && !cur.onlyFlag) {
    const old = x.parts ? x.parts.old : sentencesOf(el).map((s) => s.text);
    if (old.length) {
      cur.parts = { old: old, new: x.parts ? copyOf(x.parts.new) : unedited(old) };
      if (x.kind === 'edit' && !x.parts) cur.parts = null;
      else if (at != null) cur.i = Math.min(at, Math.max(0, cur.parts.new.length - 1));
    }
  }
  const line = cur.parts ? (cur.parts.new[cur.i] ? cur.parts.new[cur.i].t : '') : x.kind === 'edit' ? x.new : x.old;
  cur.line = clean(line);
  label();
  $('#tc-text').value = line;
  $('#tc-text').lang = x.lang || '';
  $('#tc-text').hidden = $('[for="tc-text"]').hidden = $('#tc-hint').hidden = !canEdit;
  $('#tc-reason').value = x.reason || '';
  $('#tc-note').value = x.note || '';
  $('.tc-sent').hidden = !cur.parts;
  $('.tc-before').hidden = canEdit;
  $('.tc-before').textContent = short(x.quote || x.old, 300);
  $('[data-do="merge"]').disabled = !cur.parts || cur.i >= cur.parts.new.length - 1;
  dlg.showModal();
  (cur.onlyFlag ? $('#tc-reason') : $('#tc-text')).focus();
}
