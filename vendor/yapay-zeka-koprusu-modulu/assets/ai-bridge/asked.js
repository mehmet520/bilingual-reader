// asked.js - the questions and styles on offer, and what one means

// a style as the AI is told it: "Briefly: State the core idea …"
function styleLine(q) {
  return q.text.indexOf(q.name) === 0 ? q.text : q.name + ': ' + q.text;
}
var styles = function () {
  return shown('styles').map(styleLine);
};
B.styles = styles;
// the ready questions the reader sees for a target; AI.save, send, copyOnly, record and chatText take one in place of a text. suits: why it is
// recommended for this place ('': not marked)
B.questions = function (x) {
  x = x || target();
  var qs = shown('questions', x),
    why = x ? recommended(qs, x) : {};
  return qs.map(function (q) {
    return { id: q.id, name: q.name, text: q.text, chatOnly: !!q.chatOnly, suits: why[q.id] || '' };
  });
};
// the default question (nothing typed, no style): the tool's own, the set's, else the ready question "explain" as the reader has it
function defText(x) {
  var own = hostPrompt('def', lang());
  if (own) return word(own, x, lang());
  own = setText((SETS[setName] || {}).default, x, lang());
  if (own) return own;
  var q =
    items('questions', x).filter(function (i) {
      return i.id === 'explain' && i.text;
    })[0] || 0;
  return q ? q.text : setText((common('questions', 'explain') || {}).text, x, lang());
}
// a question of any form -> {text, id, name, chatOnly}: a text, or a ready question
function asked(q) {
  return q && typeof q === 'object' ? q : { text: String(q == null ? '' : q) };
}
