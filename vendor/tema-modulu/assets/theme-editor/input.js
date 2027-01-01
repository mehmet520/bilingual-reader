// input.js - what the reader does in the window

// dragging in the colour picker or the slider fires many input events: at most one solve per 16 ms
var pend = null,
  raf = function (f) {
    return setTimeout(f, 16);
  };
function flush() {
  var p = pend;
  pend = null;
  if (!p) return;
  act(p.k || 'gap', function (E) {
    if (p.k) E.set(p.k, p.v);
    else E.setGap(p.v);
  });
}
function semantic(v) {
  act('semantic', function (E) {
    E.setSemantic(v);
  });
}
var HS = [],
  on = function (t, f) {
    el.addEventListener(t, f);
    HS.push([t, f]);
  };
on('input', function (e) {
  var k = e.target.dataset.k,
    first = !pend;
  if (e.target.type === 'color' && k) pend = { k: k, v: e.target.value };
  else if (e.target.type === 'range') pend = { v: +e.target.value };
  else return;
  if (first) raf(flush);
});
// the radio group: one tab stop, arrows move and choose (WAI-ARIA APG radio group; Codex 24)
on('keydown', function (e) {
  var b = e.target;
  if (!b.closest || !b.closest('.te-seg') || b.getAttribute('role') !== 'radio') return;
  var d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
  if (!d) return;
  e.preventDefault();
  e.stopPropagation();
  var bs = qa('.te-seg [role=radio]'),
    n = bs[(bs.indexOf(b) + d + bs.length) % bs.length];
  semantic(n.dataset.sem);
  var f = q('.te-seg [data-sem="' + n.dataset.sem + '"]');
  if (f) f.focus();
});
on('change', function (e) {
  if (e.target.classList.contains('te-hex')) {
    var v = e.target.value.trim();
    if (/^[0-9a-f]{6}$/i.test(v)) v = '#' + v;
    var k = e.target.dataset.k;
    act(k, function (E) {
      E.set(k, v);
    });
  }
});
on('click', function (e) {
  var b = e.target.closest('button');
  if (!b || !el.contains(b)) return;
  if (b.classList.contains('te-lock')) {
    var k = b.dataset.k,
      shut = b.getAttribute('aria-pressed') !== 'true';
    act('lock ' + k, function (E) {
      E.lock(k, shut);
    });
  } else if (b.parentNode.classList.contains('te-seg')) {
    semantic(b.dataset.sem);
  } else if (b.classList.contains('te-apply')) {
    act('suggestion', function (E) {
      E.applySuggestion();
    });
  } else if (b.classList.contains('te-reset')) {
    if (PERM) q('.te-savebox').hidden = true;
    act('reset', function (E) {
      E.reset();
    });
  } else if (b.classList.contains('te-done')) cfg.onDone();
  else if (b.classList.contains('te-save')) saveBox(true);
  else if (b.classList.contains('te-copy')) saveBox(true);
  else if (b.classList.contains('te-x')) {
    q('.te-savebox').hidden = true;
    q('.te-save').focus();
  }
});
paint();
