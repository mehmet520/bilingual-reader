// name-lang.js - the language of a name that stands in another place than its heading

// nameLang(x): an element, or the id of one: the language of its heading, else its own; '' when there is none. A name repeated in a list or a
// link gets it as its lang, so that the browser breaks a long word where that language does (.pc-name) and a screen reader says it right
function nameLang(x) {
  var e = typeof x === 'string' ? document.getElementById(x) : x;
  if (!e || e.nodeType !== 1) return '';
  var h = /^H[1-6]$/.test(e.tagName) ? e : e.querySelector('h1,h2,h3,h4,h5,h6') || e;
  return (h.closest('[lang]') || e).lang || '';
}
