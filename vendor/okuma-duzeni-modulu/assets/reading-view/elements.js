// elements.js - small questions to an element

function one(x) {
  return typeof x === 'string' ? document.querySelector(x) : x || null;
}
function make(tag, cls) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (tag === 'button') e.type = 'button';
  return e;
}
function drawn(e) {
  return !!e && e.getClientRects().length > 0;
}
