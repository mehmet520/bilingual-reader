// list-draw.js - a list on the page; Go to the Sentence

// A marked list into ul: one li per entry (data-k: its segment, data-w: the word), the host's controls on the right
// (cfg.rowControls(kind, {k, e}) -> HTML), then the module's own: ↩ Go to the Sentence, the row actions, ↓, 🗑
// A panel shown (a chip, a host's tab, printing): its marked list drawn if it was left for later
wm.open_ = function (p) {
  var u = p && p.querySelector('ul.wrows[data-lazy]');
  if (u) {
    delete u.dataset.lazy;
    wm.renderList(u, u.dataset.list);
  }
};
wm.renderList = function (ul, kind) {
  ul.textContent = '';
  var sel = actsFor(kind).length > 0;
  var f = document.createDocumentFragment();
  wm.marked(kind).forEach(function (x) {
    var li = document.createElement('li');
    li.dataset.k = x.k;
    li.dataset.w = x.e.w;
    li.dataset.id = x.id;
    if (sel) {
      var c = document.createElement('input');
      c.type = 'checkbox';
      c.className = 'wselrow';
      c.setAttribute('aria-label', T('Select “{w}”', { w: x.e.l || x.e.w }));
      var ch = document.createElement('label');
      ch.className = 'wselh';
      ch.append(c);
      li.append(ch);
    }
    li.append(wm.row(x.e, false, segLang(x.k)));
    var s = document.createElement('span');
    s.className = 'wlb';
    if (cfg.rowControls) s.innerHTML = cfg.rowControls(kind, x);
    var go = document.createElement('button');
    go.type = 'button';
    go.className = 'wgo';
    go.textContent = '↩';
    go.title = T('Goes to the sentence of the text this word comes from');
    go.setAttribute('aria-label', T('Go to the Sentence') + ': ' + (x.e.l || x.e.w));
    if (placeOf(x.k, x.e.w)) s.append(go); // no place on the page (an AI's answer): no button
    RACT.forEach(function (a) {
      if ((a.kinds || ['word', 'term']).indexOf(kind) < 0) return;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'wract';
      b.dataset.act = a.id;
      b.textContent = a.text;
      if (a.title) b.title = T(a.title);
      b.setAttribute('aria-label', T(a.label) + ': ' + (x.e.l || x.e.w));
      s.append(b);
    });
    if (kind !== 'abbr') s.append(moveBtn(x, true));
    s.append(delBtn(x));
    li.append(s);
    f.append(li);
  });
  ul.append(f);
  if (sel) {
    var S = selOf(kind),
      ids = new Set(
        wm.marked(kind).map(function (x) {
          return x.id;
        })
      );
    S.forEach(function (id) {
      if (!ids.has(id)) S.delete(id);
    });
    syncSel(kind, ul.closest('.wpan'));
  }
  return ul.children.length;
};

// ↩ Go to the Sentence of a list row: the place in the text comes into view and is marked for a moment. The host shows a text that is hidden first
// (cfg.reveal(segment element, word)), may name the sentence's own element (cfg.place(segment element, word)) and its own class for the
// mark (cfg.foundClass; the class is taken away again when its animation ends, else after 2 s)
// the element an entry stands in: its segment; an entry with a sentence of its own, the caption or segment with that sentence, near its id
var placeOf = function (k, w) {
  var p = elOf(k),
    e = ((D.items || {})[k] || []).filter(function (x) {
      return x && x.w === w && x.s;
    })[0];
  if (!e || (p && hasWord(textOf(k), w))) return p;
  var near = k[0] === '~' && k.length > 1 ? byId(k.slice(1)) : p,
    s = letters(e.s);
  if (!near) return null;
  return (
    (near.matches(CAPTION) ? [near] : [].slice.call(near.querySelectorAll(CAPTION)))
      .concat(p || [])
      .filter(function (x) {
        return letters(window.PageCore.readText(x)).indexOf(s) >= 0;
      })[0] || p
  );
};
wm.goTo = function (k, w, kb) {
  var p = placeOf(k, w);
  if (!p) return false;
  if (cfg.reveal) cfg.reveal(p, w);
  var el =
      (cfg.place && cfg.place(p, w)) ||
      [].filter.call(p.querySelectorAll('.wm'), function (m) {
        return m.dataset.id === k + '|' + w;
      })[0] ||
      p,
    cl = cfg.foundClass || 'wm-found';
  window.PageCore.places.ownScroll(900);
  el.scrollIntoView({ block: 'center' });
  el.classList.remove(cl);
  void el.offsetWidth;
  el.classList.add(cl);
  var off = function () {
      el.classList.remove(cl);
      clearTimeout(t);
    },
    t = setTimeout(off, 2000);
  el.addEventListener('animationend', off, { once: true });
  if (kb) {
    if (!p.hasAttribute('tabindex')) p.tabIndex = -1;
    p.focus({ preventScroll: true });
  } // from the keyboard the reading goes on there
  return true;
};
