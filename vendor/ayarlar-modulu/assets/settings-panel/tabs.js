// tabs.js - tabs, the ⓘ box, where the panel stands

// the last tab opened comes back (§3): stored when it is opened, not when the panel is drawn again (another page may have cleared the storage just now)
function keepTab() {
  if (cur && store.get(P + '.tab') !== cur) store.set(P + '.tab', cur);
}
function setTab(t, focus) {
  if (!el) return;
  infoOpen(false, true);
  cur = t;
  el.querySelectorAll('.spm-tabs [role=tab]').forEach(function (b) {
    var x = b.dataset.tab === t;
    b.setAttribute('aria-selected', String(x));
    b.tabIndex = x ? 0 : -1;
    if (x) {
      if (focus) b.focus();
      if (b.scrollIntoView && isOpen) {
        b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }
  });
  el.querySelectorAll('.spm-tp').forEach(function (p) {
    p.hidden = p.id !== uid + '-p-' + t;
  });
  edges();
  el.querySelector('.spm-ib').hidden = !topics(find(tabs, t)).topics.length;
  sheet();
}
// a tab strip wider than the panel scrolls (its wrapper, whose padding keeps the tabs' 44 px touch areas unclipped; Gemini 4); a faded
// edge shows that more tabs lie beyond it (§10.15)
function edges() {
  var s = el && el.querySelector('.spm-tabsw');
  if (!s) return;
  s.parentNode.classList.toggle('fl', s.scrollLeft > 1);
  s.parentNode.classList.toggle('fr', s.scrollLeft + s.clientWidth < s.scrollWidth - 1);
  s.classList.toggle('fl', s.scrollLeft > 1);
  s.classList.toggle('fr', s.scrollLeft + s.clientWidth < s.scrollWidth - 1);
}
function topics(t) {
  var out = [],
    note = '';
  if (!t) return { topics: out, note: note };
  var inf = typeof t.info === 'function' ? t.info() : t.info;
  if (inf) {
    if (Array.isArray(inf))
      inf.forEach(function (x) {
        out.push([ht(x[0]), ht(x[1])]);
      });
    else {
      if (inf.note) note = ht(inf.note);
      (inf.topics || []).forEach(function (x) {
        out.push([ht(x[0]), ht(x[1])]);
      });
    }
  }
  groups
    .filter(function (g) {
      return g.tab === t.id;
    })
    .sort(function (a, b) {
      return (a.pos || 0) - (b.pos || 0) || a.seq - b.seq;
    })
    .forEach(function (g) {
      g.rows.forEach(function (r) {
        if (!r.info) return;
        var ok = true;
        if (r.showIf)
          try {
            ok = !!r.showIf(get, values());
          } catch (e) {}
        if (ok) out.push([ht(r.label), ht(r.info)]);
      });
    });
  return { topics: out, note: note };
}
function infoOpen(o, quiet) {
  if (!el) return;
  var x = el.querySelector('.spm-ibox'),
    b = el.querySelector('.spm-ib');
  if (!x || o === !x.hidden) return;
  if (o) {
    var t = find(tabs, cur),
      tp = topics(t);
    if (!tp.topics.length) return;
    x.querySelector('h3').textContent = tabLabel(t);
    x.classList.toggle('lined', tp.topics.length >= 4);
    x.querySelector('.spm-ibb').innerHTML =
      (tp.note ? '<p class="spm-inote">' + rich(tp.note) + '</p>' : '') +
      tp.topics
        .map(function (p) {
          return '<p class="spm-it"><b>' + esc(p[0]) + '</b> — ' + rich(p[1]) + '</p>';
        })
        .join('');
    var hd = el.querySelector('.spm-hd'); // under the title bar and the tab strip, which stay usable (§10.8)
    x.style.top =
      Math.round(el.scrollTop + hd.getBoundingClientRect().bottom - el.getBoundingClientRect().top + 4) + 'px';
  }
  x.hidden = !o;
  b.setAttribute('aria-expanded', String(!!o));
  // a short tab: the panel grows to hold the box (else the box is cut off at the panel's lower edge)
  el.style.minHeight = o
    ? Math.min(x.offsetTop + x.offsetHeight + 12, parseFloat(el.style.maxHeight) || innerHeight * 0.78) + 'px'
    : '';
  if (o) x.querySelector('h3').focus();
  else if (!quiet) b.focus();
}
// phone: a bottom sheet of one height on every tab (the tallest, at most 78 % of the screen); wider: a panel under the bar
function sheet() {
  if (!el) return;
  el.style.height = '';
  if (el.hidden || !narrow()) return;
  var ps = Array.prototype.slice.call(el.querySelectorAll('.spm-tp')),
    was = ps.map(function (x) {
      return x.hidden;
    }),
    top = el.scrollTop,
    h = 0;
  ps.forEach(function (x) {
    ps.forEach(function (y) {
      y.hidden = y !== x;
    });
    h = Math.max(h, el.scrollHeight);
  });
  ps.forEach(function (x, i) {
    x.hidden = was[i];
  });
  el.style.height = Math.min(h + el.offsetHeight - el.clientHeight, innerHeight * 0.78) + 'px';
  el.scrollTop = top;
}
function anchorEl() {
  var a = typeof cfg.anchor === 'string' ? document.querySelector(cfg.anchor) : cfg.anchor;
  return a || (btn && (btn.closest('header') || btn));
}
function place() {
  if (!el || el.hidden) return;
  if (narrow()) {
    el.style.top = '';
    el.style.maxHeight = '';
    sheet();
    return;
  }
  var a = anchorEl(),
    t = (a ? Math.max(0, a.getBoundingClientRect().bottom) : 0) + 6;
  if (innerHeight - t - 12 < 220) t = 6; // a low window: the panel covers the bar instead of running off the screen
  el.style.top = t + 'px';
  el.style.maxHeight = 'calc(' + (innerHeight - t - 12) + 'px - var(--bar-bottom,0px))';
  edges();
}
// phone: the sheet is a modal dialog (aria-modal, the page behind it inert); the notices stay usable
function modal(m) {
  // the core's helper (ÖNERİ-523)
  el.setAttribute('aria-modal', m ? 'true' : 'false');
  PC.inertOthers(uid, m, [el, scrim]);
}
