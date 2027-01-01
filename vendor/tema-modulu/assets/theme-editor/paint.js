// paint.js - the window shows the theme as it stands

// taken: the state came from the storage, there is nothing to store
function paint(taken) {
  var st = E.state(),
    t = E.tokens(),
    m = E.measure();
  LY.forEach(function (k) {
    var v = st.seeds[k],
      c = q('#' + uid + '-c-' + k),
      h = q('#' + uid + '-h-' + k),
      b = q('.te-lock[data-k="' + k + '"]');
    c.value = v;
    if (document.activeElement !== h) h.value = v;
    b.setAttribute('aria-pressed', String(st.locks[k]));
    b.innerHTML = st.locks[k] ? LOCK : UNLOCK;
    b.title = st.locks[k] ? L.unlockTip : L.lockTip;
  }); // what locking does, not its name again (Gemini 40)
  qa('.te-seg button').forEach(function (b) {
    var on = b.dataset.sem === st.semantic;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  var g = q('#' + uid + '-gap');
  g.disabled = st.locks.card;
  g.value = String(Math.round(st.gap * 200) / 2);
  var gv = nf(st.gap * 100, 1);
  q('.te-gapv').textContent = cfg.lang === 'tr' ? '%' + gv : cfg.lang === 'de' ? gv + ' %' : gv + '%';
  q('.te-gap').classList.toggle('te-off', st.locks.card);
  q('.te-gaphint').hidden = !st.locks.card;
  // the weakest pair named with the reader's words (page, card, box), not the theme's token names (Claude L12)
  var where = function (r, both) {
    var pq = String(r[1]).split(' / ');
    if (pq.length < 2) return '';
    var a = L.layers[layerOf(pq[0])] || '',
      b = L.layers[layerOf(pq[1])] || '';
    return '; ' + L.weakest + ' ' + (both ? a + ' / ' + b : b);
  };
  var li = function (lab, r, need, both) {
    if (!r[1]) return '';
    return (
      '<li><span>' +
      lab +
      ' <span class="te-w">(' +
      L.atLeast +
      ' ' +
      nf(need, need % 1 ? ((need * 10) % 1 ? 2 : 1) : 0) +
      ':1' +
      esc(where(r, both)) +
      ')</span></span><span class="te-v ' +
      (r[0] < need ? 'te-bad' : 'te-ok') +
      '">' +
      nf(r[0], 2) +
      ':1</span></li>'
    );
  };
  q('.te-cr').innerHTML =
    li(L.cText, m.text, m.text[2]) +
    li(L.cLine, m.line, m.line[2]) +
    li(L.cSep, m.sep, m.sep[2], true) +
    li(L.cFocus, m.focus, m.focus[2]) +
    '<li><span>' +
    L.cCard +
    ' <span class="te-w">(' +
    L.info +
    ')</span></span><span class="te-v">' +
    nf(m.cardPage, 2) +
    ':1</span></li>';
  var p = st.problem,
    nm = function (k) {
      return cfg.lang === 'de' ? L[k] : L[k].toLowerCase();
    };
  q('.te-note').innerHTML = p
    ? '<div class="te-alert" role="alert"><b>' +
      L.bad.replace('{t}', nf(T.text)) +
      '</b> ' +
      (p.layer === 'text' ? L.badText : L.badLayer.replace('{l}', L[p.layer])) +
      ' ' +
      (p.locked.length ? L.withLocked.replace('{l}', p.locked.map(nm).join(', ')) : L.withOthers) +
      ' ' +
      L.badRest.replace('{t}', nf(T.text)).replace('{r}', nf(p.r)) +
      (p.sug
        ? '<div class="te-sug"><span class="te-chip" style="background:' +
          p.sug +
          '"></span><span>' +
          L.nearest +
          ' <code>' +
          p.sug +
          '</code></span><button type="button" class="te-btn te-pri te-apply">' +
          L.apply +
          '</button></div>'
        : '<div>' + (p.locked.length ? L.unlockOne : L.fixedClash) + '</div>') +
      '</div>'
    : '';
  if (PERM) q('.te-save').disabled = !!p;
  q('.te-stored').hidden = !Object.keys(E.changed()).length || !!p;
  if (PERM && !q('.te-savebox').hidden) saveBox(false);
  if (!taken) persist();
  q('.te-stored').textContent = kept ? L.stored : L.notKept + (PERM ? ' ' + L.savedAnyway : '');
  if (cfg.onChange) cfg.onChange(Object.keys(E.changed()).length || p ? t : null, { problem: p, measure: m });
}
function layerOf(n) {
  return n === 'paper'
    ? 'page'
    : E.spec.card.indexOf(n) >= 0
      ? 'card'
      : E.spec.box.indexOf(n) >= 0
        ? 'box'
        : n === 'ink'
          ? 'text'
          : 'other';
}
