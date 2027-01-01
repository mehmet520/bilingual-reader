// ask-style.js - its answer styles and menu

// the chosen style as the AI is told it: with the reader's text for this question; an emptied box means the style's own text
function chosenStyle() {
  var q = chosenItem(),
    t = q && oneLine(styleText[q.id]);
  return !q ? '' : styleLine(t ? { name: q.name, text: t } : q);
}
// Show Text: shown while a style is chosen; the box under the styles holds its text. "changed" stands beside the closed button, so that a
// changed text that goes to the AI is not forgotten (user, 31.12.2026)
function syncText(typed) {
  var g = dlg.querySelector('.aib-tg');
  if (!g) return;
  var q = chosenItem(),
    b = g.querySelector('button'),
    box = dlg.querySelector('.aib-tx'),
    ta = box.querySelector('textarea'),
    on = !!q && textOpen;
  g.hidden = !q;
  box.hidden = !on;
  if (!q) return;
  var own = styleText[q.id],
    line = oneLine(own),
    diff = !!line && line !== oneLine(q.text),
    say = on ? T('Hide Text') : T('Show Text');
  b.setAttribute('aria-expanded', on ? 'true' : 'false');
  b.querySelector('span').textContent = say;
  b.setAttribute('aria-label', say + ': ' + q.name);
  b.title = on
    ? T('Hides the text of this answer style')
    : T('Shows the text this answer style tells the AI; you can change it for this question');
  var c = g.querySelector('.aib-tc');
  c.textContent = diff && !on ? T('changed') : '';
  if (diff && !on) b.setAttribute('aria-describedby', c.id);
  else b.removeAttribute('aria-describedby');
  if (!typed) {
    ta.value = own != null ? own : q.text;
    ta.placeholder = q.text;
    ta.setAttribute('aria-label', T('Instruction to the AI') + ': ' + q.name);
  }
  box.querySelector('[role="status"]').textContent = diff ? T('This change is for this question only.') : '';
  box.querySelector('.aib-tr').hidden = own == null || own === q.text;
}
function menu(open, keepFocus) {
  // keepFocus: closed because the focus went elsewhere (Tab, a click): it stays there
  var m = dlg.querySelector('.aib-menu'),
    mb = dlg.querySelector('.aib-more');
  m.hidden = !open;
  mb.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open) {
    var f = m.querySelector('button');
    if (f) f.focus();
  } else if (!keepFocus) mb.focus();
}
var menuOff = null;
function enter(e) {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    doAct(act);
  }
}
