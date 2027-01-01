// lines.js - the lines of a note: items, text lines, the caret in them

// lists and checklists as in Apple Notes (the user's test, 27.12.2026; Claude H4): built here, not with execCommand (Chromium put
// the list inside the paragraph and the Markdown lost it)
function rangeIn() {
  var s = getSelection();
  if (!s || !s.rangeCount || !ed) return null;
  var r = s.getRangeAt(0);
  return ed.contains(r.commonAncestorContainer) || r.commonAncestorContainer === ed ? r : null;
}
function itemOf(n) {
  // the line the node is in: a list item, else the editor's block
  var e = n && (n.nodeType === 1 ? n : n.parentElement);
  if (!e || !ed || !ed.contains(e) || e === ed) return null;
  var li = e.closest('li');
  if (li && ed.contains(li)) return li;
  while (e.parentElement && e.parentElement !== ed) e = e.parentElement;
  return e;
}
function lines(r) {
  // every line the selection touches, in order
  if (!r) return [];
  var a = itemOf(
    r.startContainer === ed ? ed.childNodes[Math.min(r.startOffset, ed.childNodes.length - 1)] : r.startContainer
  );
  if (r.collapsed) return a ? [a] : [];
  var out = [];
  Array.prototype.forEach.call(ed.children, function (c) {
    if (c.tagName === 'UL' || c.tagName === 'OL')
      c.querySelectorAll(':scope > li').forEach(function (li) {
        if (r.intersectsNode(li)) out.push(li);
      });
    else if (r.intersectsNode(c)) out.push(c);
  });
  return out.length ? out : a ? [a] : [];
}
function kindOf(x) {
  if (x.tagName !== 'LI') return 'p';
  var l = x.parentElement;
  return l.tagName === 'OL' ? 'ol' : l.classList.contains('psc-ck') ? 'ck' : 'ul';
}
function textOf(x) {
  var s = '';
  x.childNodes.forEach(function (n) {
    if (!(n.nodeType === 1 && n.classList.contains('psc-box'))) s += n.textContent;
  });
  return s;
}
function caretOffset(x, r) {
  // characters of the line's text before the caret
  var t = document.createRange();
  t.selectNodeContents(x);
  try {
    t.setEnd(r.startContainer, r.startOffset);
  } catch (e) {
    return 0;
  }
  var f = t.cloneContents();
  f.querySelectorAll('.psc-box').forEach(function (b) {
    b.remove();
  });
  return f.textContent.length;
}
function placeAt(x, off) {
  // the caret at a character offset of a line's text (after its checkbox)
  var s = getSelection(),
    r = document.createRange(),
    w = document.createTreeWalker(x, NodeFilter.SHOW_TEXT, {
      acceptNode: function (t) {
        return t.parentElement.closest('.psc-box') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      },
    }),
    t,
    left = off || 0,
    lastT = null,
    found = false;
  while ((t = w.nextNode())) {
    lastT = t;
    if (left <= t.nodeValue.length) {
      r.setStart(t, left);
      found = true;
      break;
    }
    left -= t.nodeValue.length;
  }
  if (!found) {
    var bx = x.querySelector(':scope > .psc-box');
    if (lastT) r.setStart(lastT, lastT.nodeValue.length);
    else if (bx) r.setStartAfter(bx);
    else r.setStart(x, 0);
  }
  r.collapse(true);
  s.removeAllRanges();
  s.addRange(r);
}
function makeLine(kind, from) {
  // a new line of a kind with the content (not the checkbox) of another
  var x = document.createElement(kind === 'p' ? 'p' : 'li');
  if (kind === 'ck') {
    x.dataset.checked = from && from.dataset && from.dataset.checked === 'true' ? 'true' : 'false';
    x.insertAdjacentHTML('beforeend', boxHtml(x.dataset.checked === 'true', mt('Done')));
  }
  if (from)
    Array.prototype.slice.call(from.childNodes).forEach(function (n) {
      if (!(n.nodeType === 1 && n.classList.contains('psc-box'))) x.appendChild(n);
    });
  if (!textOf(x) && !x.querySelector('br')) x.appendChild(document.createElement('br'));
  return x;
}
function newList(kind) {
  var l = document.createElement(kind === 'ol' ? 'ol' : 'ul');
  if (kind === 'ck') l.className = 'psc-ck';
  return l;
}
// a line becomes another kind: a list item leaves its list there (the list splits around it), a text line goes into a list
function convert(x, kind) {
  var k = kindOf(x);
  if (k === kind) return x;
  var nx = makeLine(kind, x),
    holder = kind === 'p' ? nx : newList(kind);
  if (holder !== nx) holder.appendChild(nx);
  if (x.tagName === 'LI') {
    var list = x.parentElement,
      rest = [],
      n = x.nextElementSibling;
    while (n) {
      rest.push(n);
      n = n.nextElementSibling;
    }
    list.after(holder);
    if (rest.length) {
      var tail = newList(kindOf(x));
      rest.forEach(function (r) {
        tail.appendChild(r);
      });
      holder.after(tail);
    }
    x.remove();
    if (!list.children.length) list.remove();
  } else x.replaceWith(holder);
  return nx;
}
function tidy() {
  // neighbour lists of one kind join; every checklist item has its checkbox, nothing else has one
  if (!ed) return;
  var c = ed.firstElementChild;
  while (c) {
    var nx = c.nextElementSibling;
    if (
      nx &&
      (c.tagName === 'UL' || c.tagName === 'OL') &&
      nx.tagName === c.tagName &&
      c.classList.contains('psc-ck') === nx.classList.contains('psc-ck')
    ) {
      while (nx.firstChild) c.appendChild(nx.firstChild);
      nx.remove();
      continue;
    }
    c = nx;
  }
  ed.querySelectorAll('ul.psc-ck > li').forEach(function (li) {
    li.querySelectorAll('.psc-box').forEach(function (b) {
      if (b !== li.firstChild) b.remove();
    });
    var b = li.firstChild;
    if (!(b && b.nodeType === 1 && b.classList.contains('psc-box'))) {
      li.insertAdjacentHTML('afterbegin', boxHtml(li.dataset.checked === 'true', mt('Done')));
      b = li.firstChild;
    }
    if (!li.dataset.checked) li.dataset.checked = 'false';
    b.setAttribute('aria-checked', li.dataset.checked);
  });
  ed.querySelectorAll('.psc-box').forEach(function (b) {
    if (!b.parentElement.matches('ul.psc-ck > li')) b.remove();
  });
}
