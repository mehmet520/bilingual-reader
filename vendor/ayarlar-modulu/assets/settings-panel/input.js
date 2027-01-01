// input.js - what the reader does in the panel

function rowOf(n) {
  var it = n.closest && n.closest('.spm-item');
  return it ? byKey[it.dataset.key] : null;
}
function numberFrom(r, c) {
  var e = document.getElementById(rid(r) + '-e'),
    v = clamp(r, c.value);
  if (!isFinite(v) || (r.min != null && v < r.min) || (r.max != null && v > r.max)) {
    e.textContent =
      r.min != null && r.max != null
        ? mt('Enter a number from {min} to {max}', { min: fmt(r, r.min), max: fmt(r, r.max) }) // only the bounds there are (Claude L6)
        : r.min != null
          ? mt('Enter a number of at least {min}', { min: fmt(r, r.min) })
          : r.max != null
            ? mt('Enter a number of at most {max}', { max: fmt(r, r.max) })
            : mt('Enter a number');
    e.hidden = false;
    c.setAttribute('aria-invalid', 'true');
    return;
  }
  e.hidden = true;
  c.removeAttribute('aria-invalid');
  set(r.key, v, 'user');
  syncRow(r);
}
function wire() {
  el.addEventListener('click', function (e) {
    var t = e.target,
      b;
    if ((b = t.closest('[role=tab]')) && el.contains(b)) {
      setTab(b.dataset.tab);
      keepTab();
      return;
    }
    if (t.closest('.spm-x')) {
      close(true);
      return;
    }
    if (t.closest('.spm-ib')) {
      var x = el.querySelector('.spm-ibox');
      infoOpen(x.hidden);
      return;
    }
    if (t.closest('.spm-ibx')) {
      infoOpen(false);
      return;
    }
    if (t.closest('.spm-reset')) {
      confirmReset();
      return;
    }
    var r = rowOf(t);
    if (!r) return;
    if (r.type === 'segmented' && (b = t.closest('[role=radio]'))) {
      set(r.key, opts(r)[+b.dataset.i][0], 'user');
      return;
    }
    if (r.type === 'theme') {
      var v = get(r.key);
      if ((b = t.closest('[data-mode]'))) {
        v.mode = b.dataset.mode;
        set(r.key, v, 'user');
        refreshEditor();
        return;
      }
      if ((b = t.closest('.spm-tile'))) {
        if (darkNow(v)) v.dark = b.dataset.v;
        else v.light = b.dataset.v;
        set(r.key, v, 'user');
        refreshEditor();
        return;
      }
      if ((b = t.closest('.spm-tedit'))) {
        var ed = el.querySelector('.spm-teditor');
        if (ed.hidden) {
          openEditor(ed);
          var f = ed.querySelector('input');
          if (f) f.focus();
        } else closeEditor(ed);
        return;
      }
    }
    if (r.type === 'number' && (b = t.closest('[data-act]'))) {
      var cv = get(r.key),
        st = r.step || 1;
      if (b.dataset.act === 'dec') set(r.key, cv - st, 'user');
      else if (b.dataset.act === 'inc') set(r.key, cv + st, 'user');
      else {
        set(r.key, dflt(r), 'user');
        var inc = b.parentNode.querySelector('[data-act=inc]');
        if (inc) inc.focus();
      }
      return;
    }
    if (r.type === 'button' && t.closest('.spm-btn')) {
      try {
        r.onClick(api);
      } catch (er) {
        console.error(er);
      }
    }
  });
  el.addEventListener('change', function (e) {
    var t = e.target,
      r = rowOf(t);
    if (!r) return;
    if (r.type === 'switch') set(r.key, t.checked, 'user');
    else if (r.type === 'select') set(r.key, opts(r)[+t.value][0], 'user');
    else if (r.type === 'number') numberFrom(r, t);
    else if (r.type === 'range' && t.dataset.act === 'box') numberFrom(r, t);
    else if (r.type === 'text') {
      var msg = r.validate ? r.validate(t.value.trim()) : '',
        er = document.getElementById(rid(r) + '-e');
      er.textContent = msg ? ht(msg) : '';
      er.hidden = !msg;
      if (msg) t.setAttribute('aria-invalid', 'true');
      else {
        t.removeAttribute('aria-invalid');
        set(r.key, t.value.trim(), 'user');
      }
    }
  });
  el.addEventListener('input', function (e) {
    var t = e.target,
      r = rowOf(t);
    if (!r) return;
    if (r.type === 'range' && t.type === 'range') set(r.key, parseFloat(t.value), 'user');
    else if (r.type === 'colour') set(r.key, t.value, 'user');
  });
  el.addEventListener('keydown', function (e) {
    var t = e.target,
      d;
    if (t.getAttribute('role') === 'tab') {
      d = { ArrowLeft: -1, ArrowRight: 1, Home: -99, End: 99 }[e.key];
      if (!d) return;
      var all = Array.prototype.slice.call(el.querySelectorAll('.spm-tabs [role=tab]')),
        i = all.indexOf(t);
      e.preventDefault();
      e.stopPropagation();
      setTab(all[d === -99 ? 0 : d === 99 ? all.length - 1 : (i + d + all.length) % all.length].dataset.tab, true);
      keepTab();
      return;
    }
    if (t.getAttribute('role') === 'radio' && !t.closest('.te') && (rowOf(t) || t.closest('.spm-theme'))) {
      // a radio group of its own rows (a mounted module's radios keep their own keys, Codex 24): arrows move and choose
      d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
      if (!d) return;
      var g = t.closest('[role=radiogroup]'),
        rs = Array.prototype.slice.call(g.querySelectorAll('[role=radio]')),
        n = rs[(rs.indexOf(t) + d + rs.length) % rs.length];
      e.preventDefault();
      e.stopPropagation();
      n.click();
      var again = g.isConnected ? g : null,
        sel = n.dataset.v
          ? '[data-v="' + n.dataset.v + '"]'
          : n.dataset.mode
            ? '[data-mode="' + n.dataset.mode + '"]'
            : '[data-i="' + n.dataset.i + '"]';
      var f = (again || el).querySelector(sel);
      if (f) f.focus();
      return;
    }
    var r = rowOf(t);
    if (r && r.type === 'number' && t.tagName === 'INPUT' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      set(r.key, get(r.key) + (e.key === 'ArrowUp' ? 1 : -1) * (r.step || 1), 'user');
      t.value = fmt(r, get(r.key));
      return;
    }
    if (r && (r.type === 'number' || r.type === 'text') && e.key === 'Enter') {
      t.blur();
      t.focus();
    }
    var ib = el.querySelector('.spm-ibox'),
      ibOpen = ib && !ib.hidden && ib.contains(document.activeElement);
    if (e.key === 'Tab' && (narrow() || ibOpen)) {
      // the sheet is modal, and so is the open ⓘ box: Tab goes round inside it (Gemini 27)
      PC.trapTab(ibOpen ? ib : el, e); // the core's Tab trap (ÖNERİ-523)
    }
  });
  // Tab out of the panel closes it (not on a phone, where the sheet is modal)
  el.addEventListener('focusout', function (e) {
    var to = e.relatedTarget;
    if (!narrow() && isOpen && to && !el.contains(to) && to !== btn && !(to.closest && to.closest('dialog, .pc-ns')))
      close(false);
  });
  scrim.addEventListener('click', function () {
    close(true);
  });
  addEventListener('resize', function () {
    if (isOpen) {
      scrim.hidden = !narrow();
      modal(narrow());
      place();
    }
  });
}
function refreshEditor() {
  var ed = el.querySelector('.spm-teditor');
  if (ed && !ed.hidden) openEditor(ed);
}
