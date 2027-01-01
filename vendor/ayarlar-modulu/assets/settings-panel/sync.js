// sync.js - a control follows its value; rows that others hide; explanations on a touch screen

function fmt(r, v) {
  var d = decimals(r);
  try {
    return new Intl.NumberFormat(lang(), {
      minimumFractionDigits: d,
      maximumFractionDigits: d,
      useGrouping: false,
    }).format(v);
  } catch (e) {
    return v.toFixed(d);
  }
}
function syncRow(r) {
  if (!el) return;
  var id = rid(r),
    c = document.getElementById(id),
    v = get(r.key);
  if (!c) return;
  switch (r.type) {
    case 'switch':
      c.checked = !!v;
      break;
    case 'select': {
      var sv = r.display ? r.display(v) : v;
      opts(r).forEach(function (x, i) {
        if (x[0] === sv) c.selectedIndex = i;
      });
      break;
    } // display: what is in use now when the page cannot follow the choice
    case 'segmented':
      radios(c, function (b) {
        return opts(r)[+b.dataset.i][0] === v;
      });
      break;
    case 'number':
      if (document.activeElement !== c) c.value = fmt(r, v);
      var item = c.closest('.spm-item'),
        rs = item.querySelector('.spm-rst');
      item.querySelector('[data-act=dec]').disabled = r.min != null && v <= r.min;
      item.querySelector('[data-act=inc]').disabled = r.max != null && v >= r.max;
      if (rs) {
        rs.hidden = same(v, dflt(r));
        var rl =
          typeof r.reset === 'object' || typeof r.reset === 'function'
            ? ht(r.reset)
            : mt('Reset to {value}', { value: fmt(r, dflt(r)) + (r.unit ? ' ' + ht(r.unit) : '') });
        rs.setAttribute('aria-label', rl);
        rs.title = rl;
      }
      c.setAttribute('aria-valuenow', String(v));
      c.setAttribute('aria-valuetext', fmt(r, v) + (r.unit ? ' ' + ht(r.unit) : '')); // a spin button (APG; Claude L6)
      break;
    case 'range':
      c.value = v;
      var bx = c.parentNode.querySelector('[data-act=box]');
      if (document.activeElement !== bx) bx.value = fmt(r, v);
      c.setAttribute('aria-valuetext', fmt(r, v) + (r.unit ? ' ' + ht(r.unit) : ''));
      break;
    case 'colour':
      c.value = v;
      c.parentNode.querySelector('.spm-hex').textContent = v;
      break;
    case 'text':
      if (document.activeElement !== c) c.value = v;
      break;
    case 'theme':
      radios(c, function (b) {
        return b.dataset.mode === v.mode;
      });
      var tl = c.closest('.spm-theme').querySelector('.spm-tiles');
      if (!tl) break;
      var dk = darkNow(v),
        want = THEMES[dk ? 'dark' : 'light'];
      if (
        want.indexOf(tl.querySelector('.spm-tile') && tl.querySelector('.spm-tile').dataset.v) < 0 ||
        tl.dataset.paint !== String(paintN)
      ) {
        tl.innerHTML = tilesHtml(r);
        tl.dataset.paint = String(paintN);
      }
      radios(tl, function (b) {
        return b.dataset.v === (dk ? v.dark : v.light);
      });
      break;
  }
}
function radios(box, on) {
  var any = false,
    all = box.querySelectorAll('[role=radio]');
  Array.prototype.forEach.call(all, function (b) {
    var x = !!on(b);
    any = any || x;
    b.setAttribute('aria-checked', x ? 'true' : 'false');
    b.tabIndex = x ? 0 : -1;
  });
  if (!any && all[0]) all[0].tabIndex = 0;
}
// a row bound to another one is hidden while that one is off (web-uygulama-standartlari.md §4)
function shown() {
  if (!el) return;
  rows.forEach(function (r) {
    if (!r.showIf) return;
    var it = el.querySelector('.spm-item[data-key="' + r.key + '"]');
    if (!it) return;
    var ok = true;
    try {
      ok = !!r.showIf(get, values());
    } catch (e) {}
    it.hidden = !ok;
  });
  el.querySelectorAll('.spm-g').forEach(function (g) {
    g.hidden = !g.querySelector('.spm-item:not([hidden])');
  });
}
// touch: no tooltips; a row with an explanation gets ⓘ, which shows it under the row (§10.16)
function touchTips() {
  if (!coarse()) return;
  el.querySelectorAll('.spm-row[title]').forEach(function (row, k) {
    var t = row.getAttribute('title');
    row.removeAttribute('title');
    var lab = (row.querySelector('.spm-l') || row).textContent.trim(),
      id = uid + '-tip' + k;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'spm-tipb';
    b.innerHTML = icon('info');
    b.setAttribute('aria-label', mt('About {name}', { name: lab }));
    b.setAttribute('aria-expanded', 'false');
    b.setAttribute('aria-controls', id);
    var p = document.createElement('p');
    p.className = 'spm-tip';
    p.id = id;
    p.hidden = true;
    p.textContent = t;
    // the label and its ⓘ stay on one line; the control wraps after them (Claude L24)
    row.after(p);
    var l = row.querySelector('.spm-l');
    if (l) {
      var lw = document.createElement('span');
      lw.className = 'spm-lw';
      l.before(lw);
      lw.appendChild(l);
      lw.appendChild(b);
    } else row.prepend(b);
    b.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      p.hidden = !p.hidden;
      b.setAttribute('aria-expanded', String(!p.hidden));
      sheet();
    });
  });
}
