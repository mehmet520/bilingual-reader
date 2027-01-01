// ask-question.js - its question box and the ready questions

function dq() {
  return dlg.querySelector('textarea');
}
// what an empty box means: with an answer style alone the AI explains the place in that style (question_source preset)
function hint() {
  dq().placeholder = chosenStyle()
    ? T('Your question (empty: the AI explains the place in this style) …')
    : T('Your question (empty: the AI explains the place) …');
}
// the box's new text as one edit the browser can take back (⌘ Z); by touch without the focus, so that no keyboard covers the window
function fillBox(v, ta) {
  ta = ta || dq();
  if (window.matchMedia && matchMedia('(pointer:coarse)').matches) {
    ta.value = v;
    return;
  }
  ta.focus();
  ta.select();
  var ok = false;
  try {
    ok = document.execCommand(v ? 'insertText' : 'delete', false, v);
  } catch (e) {}
  if (!ok || ta.value !== v) {
    ta.value = v;
    ta.setSelectionRange(v.length, v.length);
  }
}
// a ready question goes above what the reader typed (nothing typed is lost); another one takes the place of the first. Pressed again it
// goes; one the reader changed stays as typed text
function pressQuestion(id) {
  var ta = dq(),
    q = shown('questions', cur).filter(function (o) {
      return o.id === id;
    })[0],
    v = ta.value;
  if (!q) return;
  var at = rq ? v.indexOf(rq.text) : -1,
    mine = (at < 0 ? v : v.slice(0, at) + v.slice(at + rq.text.length)).replace(/^\s+|\s+$/g, '');
  var same = rq && rq.id === id;
  rq = null;
  if (same) {
    if (at >= 0) fillBox(mine);
  } else {
    fillBox(q.text + (mine ? '\n' + mine : ''));
    rq = { id: q.id, name: q.name, text: q.text, chatOnly: q.chatOnly, before: v };
  }
  markQuestion();
}
function markQuestion() {
  dlg.querySelectorAll('.aib-q').forEach(function (b) {
    b.setAttribute('aria-pressed', rq && b.dataset.q === rq.id ? 'true' : 'false');
  });
  var n = dlg.querySelector('.aib-only'),
    on = !!(rq && rq.chatOnly && mode() !== 'chat');
  n.hidden = !on;
  n.textContent = on ? T('The AI answers this question in the chat, not in the answer file.') : '';
}
// what is asked: a ready question as it stands in the list is 'ready'; with the reader's own words it is a typed one (its chatOnly stays)
function boxQuestion() {
  var v = dq().value.trim();
  return !v ? '' : !rq ? v : rq.text === v ? rq : { text: v, chatOnly: rq.chatOnly };
}
function chosenItem() {
  var b = dlg.querySelector('.aib-chip[aria-pressed="true"]');
  return b ? shown('styles')[+b.dataset.i] || null : null;
}
function oneLine(t) {
  return String(t == null ? '' : t)
    .replace(/\s+/g, ' ')
    .trim();
}
// the box and the line under it in sight, above the window's buttons (they stay while it scrolls)
function showText() {
  var b = dlg.querySelector('.aib-tx');
  b.style.scrollMarginBottom = dlg.querySelector('.aib-row').offsetHeight + 'px';
  b.scrollIntoView({ block: 'nearest' });
}
