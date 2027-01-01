// lists.js - the buttons List and To-Do; a quote left

// List: a bullet line back to text, anything else to bullets (a checklist line becomes a bullet); To-Do: a checklist line back to text,
// anything else to a checklist item. The caret stays at its place in the text
function listButton(kind) {
  var r = rangeIn();
  if (!r) {
    ed.focus();
    r = rangeIn();
  }
  var ls = lines(r);
  if (!ls.length) return;
  var all = ls.every(function (x) {
      return kindOf(x) === kind;
    }),
    to = all ? 'p' : kind;
  var off = r ? caretOffset(ls[0], r) : 0,
    first = null;
  ls.forEach(function (x) {
    var y = convert(x, to);
    if (!first) first = y;
  });
  tidy();
  if (first) placeAt(first, off);
}
function toggleCheck(li) {
  li.dataset.checked = li.dataset.checked === 'true' ? 'false' : 'true';
  var b = li.querySelector(':scope > .psc-box');
  if (b) b.setAttribute('aria-checked', li.dataset.checked);
}
// a quote goes on as a list does (ÖNERİ-526 h): Enter in a quote line with text starts the next quote line; Enter on an empty quote
// line, or ⌫ at the start of one, leaves the quote (a paragraph)
function unquote(x) {
  var p = document.createElement('p');
  while (x.firstChild) p.appendChild(x.firstChild);
  if (!p.textContent && !p.querySelector('br')) p.appendChild(document.createElement('br'));
  x.replaceWith(p);
  return p;
}
