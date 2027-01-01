// list-actions.js - selecting in a list, and the actions of other modules

// selectable lists (ui-template.md 10.5 "Seçilebilir liste"): another module adds an action on the selected entries of the
// marked lists (wm.addListAction; the word cards module: Add 12 to Word Cards). Then each row of those lists has a checkbox, the
// list starts with "Select All" (mixed while some are chosen; ⌘A / Ctrl+A in the list) and the action's button with the count
var LACT = [],
  SEL = {};
// a: {id, kinds (default ["word", "term"]), label: English text with {n} (or a function n -> text), empty: the text with none chosen, title,
// item(row) -> what run gets (default wm.rowItem), run(items, kind)}
wm.addListAction = function (a) {
  if (
    !a ||
    !a.id ||
    LACT.some(function (x) {
      return x.id === a.id;
    })
  )
    return wm;
  LACT.push(a);
  if (listsEl) wm.buildLists();
  return wm;
};
// An action on one row of a marked list, a small button at its right (the word cards module's +): a: {id, kinds (default word, term), text (the sign on
// the button), label (its name), title, run(item, row), item(row) (default wm.rowItem)}
var RACT = [];
wm.addRowAction = function (a) {
  if (
    !a ||
    !a.id ||
    RACT.some(function (x) {
      return x.id === a.id;
    })
  )
    return wm;
  RACT.push(a);
  if (listsEl) wm.buildLists();
  return wm;
};
var actsFor = function (kind) {
  return LACT.filter(function (a) {
    return (a.kinds || ['word', 'term']).indexOf(kind) >= 0;
  });
};
var selOf = function (kind) {
  return (SEL[kind] = SEL[kind] || new Set());
};
wm.selected = function (kind) {
  var S = selOf(kind);
  return wm.marked(kind).filter(function (x) {
    return S.has(x.id);
  });
};
// a row as an item for another module: the word, its language, dictionary form, meaning, kind, example and the sentence of the
// text it stands in
wm.rowItem = function (x) {
  var e = x.e,
    w = e.w,
    lang = (segLang(x.k) || D.src || '').slice(0, 2),
    t = e.s && !hasWord(textOf(x.k), w) ? e.s : textOf(x.k),
    p = elOf(x.k),
    S = p && !(e.s && t === e.s) ? sentence(p, w) || [] : [];
  var it = {
    w: w,
    lang: lang,
    s: clean(S[0]) || sentIn(t, w, lang) || clean(t).replace(/\s+/g, ' ').slice(0, 300),
  };
  if (S[1]) {
    it.t = clean(S[1]);
    if (S[2]) it.tl = String(S[2]).slice(0, 2);
  } // the sentence's translation: the host's (cfg.sentence) or the data's ("sents")
  if (e.l) it.l = e.l;
  if (e.k === 'term') it.k = 'term';
  if (e.x) it.x = clean(e.x);
  var m = wm.meaningText(e, lang);
  if (m) it.m = m;
  return it;
};
function syncSel(kind, root) {
  // root: a panel not yet in the page (being built)
  var ps = [].slice.call(document.querySelectorAll('.wpan[data-list="' + kind + '"]'));
  if (root && ps.indexOf(root) < 0) ps.push(root);
  ps.forEach(function (p) {
    if (!mine.has(p)) return;
    var rows = p.querySelectorAll('.wselrow'),
      S = selOf(kind),
      n = 0;
    rows.forEach(function (c) {
      c.checked = S.has(c.closest('li').dataset.id);
      if (c.checked) n++;
    });
    var all = p.querySelector('.wselall');
    if (all) {
      all.checked = rows.length > 0 && n === rows.length;
      all.indeterminate = n > 0 && n < rows.length;
    }
    p.querySelectorAll('.wselact').forEach(function (b) {
      var a = LACT.filter(function (x) {
        return x.id === b.dataset.act;
      })[0];
      if (!a) return;
      b.textContent = n
        ? typeof a.label === 'function'
          ? a.label(n)
          : T(a.label, { n: n })
        : T(a.empty || a.label, { n: n });
      b.disabled = !n;
    });
  });
}
function selBar(kind) {
  var A = actsFor(kind);
  if (!A.length) return null;
  var bar = document.createElement('div');
  bar.className = 'wsel';
  var lab = document.createElement('label');
  lab.className = 'wsela';
  var all = document.createElement('input');
  all.type = 'checkbox';
  all.className = 'wselall';
  var sp = document.createElement('span');
  sp.textContent = T('Select All');
  lab.append(all, sp);
  lab.title = T('Chooses every entry of this list ({k}); pressed again, none', { k: MAC ? '⌘A' : 'Ctrl+A' });
  bar.append(lab);
  A.forEach(function (a) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'wselact';
    b.dataset.act = a.id;
    if (a.title) b.title = T(a.title);
    bar.append(b);
  });
  return bar;
}
function runAct(id, kind) {
  var a = LACT.filter(function (x) {
    return x.id === id;
  })[0];
  if (!a) return;
  var rows = wm.selected(kind);
  if (!rows.length) return;
  var items = rows.map(function (x) {
    return a.item ? a.item(x) : wm.rowItem(x);
  });
  try {
    a.run(items, kind);
  } catch (e) {
    console.error(e);
  }
  selOf(kind).clear();
  syncSel(kind);
}
