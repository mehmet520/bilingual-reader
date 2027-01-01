// list.js - the Word Cards list

// the Word Cards list (ui-template §10.5, §10.11): each picked word with its language and sentence, its Remove
// (Undo in the notice), then the host's buttons, Copy for an AI and Clear List… (the page core's dialog, the action's name on its
// button). o: {buttons: [{id, label, title, run(items), disabled(items)}], empty: the text of the empty list}
wc.label = function () {
  return T('Word Cards ({n})', { n: items.length });
};
wc.list = function (el, o) {
  if (!el) return wc;
  var l = null;
  lists.forEach(function (x) {
    if (x.el === el) l = x;
  });
  if (!l) {
    l = { el: el };
    lists.push(l);
  }
  l.o = o || l.o || {};
  draw(l);
  live();
  return wc;
};
// the list is drawn again, also for a word picked in another tab: the focus goes back to the same word's Remove or the same button; the word is gone: to
// the one that stands in its place. null: the focus is not in the list
function focusOf(el) {
  var a = document.activeElement,
    li = a && el.contains(a) && a.closest('li'),
    bar = el.querySelector('.wcl-b'),
    word = li && li._word,
    at = word ? [].indexOf.call(li.parentNode.children, li) : bar ? [].indexOf.call(bar.children, a) : -1;
  if (!a || a === el || !el.contains(a)) return null;
  return function () {
    var rows = [].slice.call(el.querySelectorAll('.wcl-x')),
      b = word
        ? rows.filter(function (x) {
            return same(x.closest('li')._word, word.w, word.lang);
          })[0] || rows[Math.min(at, rows.length - 1)]
        : el.querySelector('.wcl-b').children[at];
    if (!b || b.disabled) b = el.querySelector('.wcl-l');
    b.focus({ preventScroll: true });
  };
}
function draw(l) {
  var el = l.el,
    o = l.o,
    n = items.length;
  el.classList.add('wcl');
  var back = focusOf(el);
  el.innerHTML = '<ol class="wcl-l" tabindex="-1"></ol><div class="wcl-b"></div>';
  var ol = el.firstChild,
    bar = el.lastChild;
  items.forEach(function (c, i) {
    var li = document.createElement('li'),
      lg = (c.lang || '').toUpperCase();
    li.innerHTML =
      '<span class="wcl-t"><span class="wcl-w"></span>' +
      (lg ? ' <span class="wcl-g">(' + esc(lg) + ')</span>' : '') +
      (c.s ? '<span class="wcl-s"></span>' : '') +
      '</span>' +
      '<button type="button" class="wcl-x pc-hit">' +
      TRASH +
      '</button>';
    var w = li.querySelector('.wcl-w');
    w.textContent = c.l || c.w;
    if (c.lang) w.setAttribute('lang', c.lang);
    var s = li.querySelector('.wcl-s');
    if (s) {
      sentenceIn(s, c);
      if (c.lang) s.setAttribute('lang', c.lang);
    }
    var x = li.querySelector('.wcl-x');
    x.title = T('Remove');
    x.setAttribute('aria-label', T('Remove {w}', { w: c.w }));
    x.addEventListener('click', function () {
      removeAt(i, el);
    });
    li._word = c;
    ol.appendChild(li);
  });
  if (!n) {
    var e = document.createElement('li');
    e.className = 'wcl-e';
    e.textContent = o.empty || T('No words yet: open a word’s meaning and choose Add to Word Cards.');
    ol.appendChild(e);
  }
  (o.buttons || []).forEach(function (b) {
    var bt = button(b.label, b.title);
    bt.id = b.id || '';
    bt.disabled = !n || (b.disabled ? !!b.disabled(items) : false);
    bt.addEventListener('click', function () {
      b.run(items.slice());
    });
    bar.appendChild(bt);
  });
  var cp = button(
    T('Copy for an AI'),
    T(
      'Copies the words and the request for cards, to paste into an AI chat; save its answer as a .md file and open it in Kelime Kartı'
    )
  );
  cp.classList.add('wcl-copy');
  cp.disabled = !n;
  cp.addEventListener('click', copyAll);
  var cl = button(T('Clear List…'), T('Removes every word from this list'));
  cl.classList.add('wcl-clear');
  cl.disabled = !n;
  cl.addEventListener('click', function () {
    clearAsk();
  });
  bar.appendChild(cp);
  bar.appendChild(cl);
  fit(el);
  if (back) back();
  if (!l.ro && window.ResizeObserver) {
    var w0 = 0;
    l.ro = new ResizeObserver(function () {
      var w = el.clientWidth;
      if (w && w !== w0) {
        w0 = w;
        fit(el);
      }
    });
    l.ro.observe(el);
  } // another width, or shown now
}
