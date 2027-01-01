// draw.js - the panel drawn

// the language of a row's name: the host's (lang), its heading's; a name the host gives in every language, or one of no place in the page, is in the panel's own
function langOf(x) {
  var l = x.lang || (typeof x.title === 'string' ? PC.nameLang(x.id) : '');
  return l ? ' lang="' + esc(l) + '"' : '';
}
function countHtml(x) {
  var own = x.count != null,
    n = own ? (typeof x.count === 'function' ? x.count() : x.count) : cfg.count ? cfg.count(x.id, x) : null,
    lab = own ? x.countLabel : cfg.countLabel;
  if (n == null || n === '' || n === 0) return '';
  // the number is seen; a screen reader hears it with its label ("Widerstand, 5 found")
  return (
    '<span class="cpm-n"><span aria-hidden="true">' +
    esc(n) +
    '</span><span class="cpm-sr">, ' +
    esc(lab ? ht(lab, { n: n }) : n) +
    '</span></span>'
  );
}
function rowsHtml(list, depth) {
  return list
    .map(function (x) {
      var kids = x.children && x.children.length,
        f = kids && folded[x.id],
        read = !x.module && cfg.read && cfg.read(x.id, x);
      return (
        '<li class="cpm-li' +
        (depth ? '' : ' cpm-top') +
        (x.module ? ' cpm-mod' : '') +
        '" data-id="' +
        esc(x.id) +
        '"><div class="cpm-row">' +
        '<a class="cpm-a" href="#' +
        esc(x.id) +
        '" data-id="' +
        esc(x.id) +
        '"><span class="cpm-t pc-name"' +
        langOf(x) +
        '>' +
        esc(ht(x.title)) +
        '</span>' +
        (read
          ? '<span class="cpm-read" title="' +
            esc(mt('Already read')) +
            '">✓<span class="cpm-sr"> ' +
            esc(mt('read')) +
            '</span></span>'
          : '') +
        countHtml(x) +
        '</a>' +
        (kids
          ? '<button type="button" class="cpm-fold" tabindex="-1" data-id="' +
            esc(x.id) +
            '" aria-expanded="' +
            (f ? 'false' : 'true') +
            '" aria-controls="' +
            uid +
            '-c-' +
            esc(x.id) +
            '" aria-label="' +
            esc(mt(f ? 'Expand: {name}' : 'Collapse: {name}', { name: ht(x.title) })) +
            '">' +
            icon('down') +
            '</button>'
          : '') +
        '</div>' +
        (kids
          ? '<ol class="cpm-sub" id="' +
            uid +
            '-c-' +
            esc(x.id) +
            '"' +
            (f ? ' hidden' : '') +
            '>' +
            rowsHtml(x.children, depth + 1) +
            '</ol>'
          : '') +
        '</li>'
      );
    })
    .join('');
}
// every part with sub-parts, at any depth (Collapse All folds them all, Codex 31); the button shows with two or more top-level ones
function foldable() {
  var out = [];
  (function walk(list) {
    list.forEach(function (x) {
      if (x.children && x.children.length) {
        out.push(x);
        walk(x.children);
      }
    });
  })(tree);
  return out;
}
function topFoldable() {
  return tree.filter(function (x) {
    return x.children && x.children.length;
  });
}
function head() {
  var v = views[view],
    toc = view === 'toc',
    narrow = isNarrow();
  return (
    '<div class="cpm-hd">' +
    (toc
      ? ''
      : '<button type="button" class="cpm-back" title="' +
        esc(mt('Goes back to the contents')) +
        '">‹ ' +
        esc(mt('Contents')) +
        '</button>') +
    '<div class="cpm-hrow"><h2 id="' +
    uid +
    '-h" tabindex="-1">' +
    esc(toc ? mt('Contents') : ht(v && v.title)) +
    '</h2>' +
    (toc && topFoldable().length >= 2 ? '<button type="button" class="cpm-btn cpm-all"></button>' : '') +
    '<span class="cpm-right">' +
    (narrow
      ? ''
      : '<button type="button" class="cpm-btn cpm-keep" aria-pressed="' +
        (state === 'kept') +
        '" title="' +
        esc(
          mt('Keeps the contents beside the text while you read; pressed again, they show only for a moment ({k})', {
            k: KS,
          })
        ) +
        '">' +
        icon('pin') +
        '<span>' +
        esc(mt('Keep Sidebar Open')) +
        '</span></button>') +
    '<button type="button" class="cpm-btn cpm-x" title="' +
    esc(mt('Closes the panel (Esc)')) +
    '">' +
    icon('close') +
    '<span>' +
    esc(mt('Close')) +
    '</span></button></span></div></div>'
  );
}
// drawn again (the language, a list, a view, another part opened): the tree comes back at its scroll place; the row of the part being read comes into view unless
// the reader scrolled the panel away from it (byReader, until another part is read), as an outline that follows the cursor does (VS Code, Word's Navigation pane)
var tocTop = 0,
  drawn = '',
  setAt = 0,
  byReader = false;
function scrollPanel(y) {
  el.scrollTop = y;
  setAt = el.scrollTop;
}
function render() {
  if (!el) return;
  if (drawn === 'toc') tocTop = el.scrollTop;
  var inside = el.contains(document.activeElement); // the keyboard is in the panel: it is not moved under the reader
  el.setAttribute('lang', lang());
  if (view === 'toc') build_tree(); // the tree first: the head's Collapse All depends on it (Codex 43)
  el.innerHTML = head() + '<div class="cpm-body"></div>';
  body = el.querySelector('.cpm-body');
  if (view === 'toc') {
    body.innerHTML = '<ol class="cpm-list">' + rowsHtml(tree, 0) + '</ol>';
    scrollPanel(tocTop);
    mark(true, inside);
    allLabel();
  } else {
    var v = views[view];
    try {
      if (v && v.render) v.render(body, api);
    } catch (e) {
      console.error(e);
    }
    scrollPanel(0);
  }
  drawn = view;
  tight();
}
// the head on one line: where the names do not fit beside the title (a longer title, German, a narrow panel), 📌 shows without its name, then Collapse All, then ✕
// (tooltip and accessible name stay); where even that is too wide, all names stay, on two lines
var TIGHT = ['cpm-tight', 'cpm-tight2', 'cpm-tight3'];
function tight() {
  var r = el && el.querySelector('.cpm-hrow');
  if (!r) return;
  var none = function () {
    TIGHT.forEach(function (c) {
      r.classList.remove(c);
    });
  };
  none();
  var h = r.querySelector('h2'),
    x = r.querySelector('.cpm-right'),
    two = function () {
      return !!h && !!x && h.offsetHeight > 0 && x.offsetTop >= h.offsetTop + h.offsetHeight - 4;
    };
  for (var i = 0; i < TIGHT.length && two(); i++) r.classList.add(TIGHT[i]);
  if (two()) none();
}
function allLabel() {
  var b = el && el.querySelector('.cpm-all');
  if (!b) return;
  var open = [].some.call(el.querySelectorAll('.cpm-fold'), function (f) {
    return f.getAttribute('aria-expanded') === 'true';
  });
  b.innerHTML =
    icon(open ? 'collapse' : 'expand') + '<span>' + esc(mt(open ? 'Collapse All' : 'Expand All')) + '</span>';
  b.title = mt(open ? 'Hides the sub-headings of every part' : 'Shows the sub-headings of every part');
  tight();
}
function fold(id, close) {
  var f = el.querySelector('.cpm-fold[data-id="' + cssq(id) + '"]');
  if (!f) return;
  var ol = document.getElementById(f.getAttribute('aria-controls')),
    it = flat(null, []).filter(function (x) {
      return x.id === id;
    })[0];
  if (ol) ol.hidden = close;
  f.setAttribute('aria-expanded', String(!close));
  f.setAttribute('aria-label', mt(close ? 'Expand: {name}' : 'Collapse: {name}', { name: it ? ht(it.title) : id }));
  if (close) folded[id] = 1;
  else delete folded[id];
  store.set(FOLDK, JSON.stringify(Object.keys(folded)));
  mark(true);
}
function cssq(s) {
  return String(s).replace(/["\\]/g, '\\$&');
}
// the part being read: its row (or its folded part's row) in the accent colour; in a kept panel it stays in view
function mark(force, still) {
  // still: only the mark, the panel does not move
  if (!el || view !== 'toc') return;
  var id = currentId(),
    path = chain(id);
  if (!force && id === cur) return;
  if (id !== cur) byReader = false;
  cur = id;
  el.querySelectorAll('.cpm-a.cur').forEach(function (a) {
    a.classList.remove('cur');
    a.removeAttribute('aria-current');
  });
  for (var i = path.length - 1; i >= 0; i--) {
    var a = el.querySelector('.cpm-a[data-id="' + cssq(path[i]) + '"]');
    if (a && a.offsetParent !== null) {
      a.classList.add('cur');
      a.setAttribute('aria-current', 'location');
      if (state && !still && !byReader && !el.contains(document.activeElement)) reveal(a);
      break;
    }
  }
}
function reveal(a) {
  var r = a.getBoundingClientRect(),
    b = el.getBoundingClientRect();
  if (r.top < b.top + 60 || r.bottom > b.bottom - 30) scrollPanel(el.scrollTop + r.top - b.top - b.height / 3);
}
