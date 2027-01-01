// player.js - the player drawn, opened, closed

function backTo() {
  S.follow = true;
  const x = cur();
  if (x && x.range) {
    if (!rectOf(x) && cfg.reveal) cfg.reveal(elementOf(x.range.startContainer));
    follow(x);
  }
  ui();
}
function ui() {
  const on = S.st !== 'idle',
    s = S.src,
    x = cur(),
    playing = S.st === 'play';
  if (navigator.mediaSession && recorded)
    navigator.mediaSession.playbackState = playing ? 'playing' : on ? 'paused' : 'none';
  if (button) button.setAttribute('aria-expanded', String(!B.hidden));
  if (B.hidden) return;
  const n = repN() - 1,
    q = on ? progress() : null,
    show = (id, v) => {
      BT[id].el.hidden = !v;
    };
  BT.play.icon = playing ? 'pause' : 'play';
  BT.play.label = playing ? 'Pause' : 'Play';
  BT.play.title = playing
    ? 'Pauses; Play goes on from here, also after scrolling{key:readAloud}'
    : on
      ? 'Goes on where it paused{key:readAloud}'
      : 'Reads from the sentence on the screen{key:readAloud}';
  show('prev', on);
  show('next', on);
  show('again', !on && !!S.ended);
  const to = on && !!cfg.pair && !!s && !s.L ? (across(s, x) || {}).lang || '' : '';
  show('other', !!to);
  show('sel', !playing && !!selection());
  show('back', on && !S.follow && !!x && !!x.range);
  show('rep', on && n > 0);
  show('set', !!SP);
  Object.values(BT).forEach((b) => {
    const e = b.el,
      l = b.own ? mt.host(b.label) : mt(b.label),
      t = b.own ? mt.host(b.title) : tip(b.title),
      extra =
        b === BT.rate
          ? num(rateOf(langNow())) + '×'
          : b === BT.rep
            ? (s ? s.rep : 0) + ' / ' + n
            : b === BT.other
              ? to.toUpperCase()
              : '';
    if (b.own) e.hidden = !on || (!!b.own.shown && !b.own.shown(x));
    const h = b.own
      ? b.own.icon || ''
      : (b.icon ? svg(b.icon) : '') + (b.wide ? '<span>' + PC.esc(extra || l) + '</span>' : '');
    if (e._h !== h) {
      e.innerHTML = h;
      e._h = h;
    }
    e.setAttribute('aria-label', !extra ? l : l + ': ' + (b === BT.other ? langName(to) : extra));
    e.title = t || l;
  });
  BT.rate.el.setAttribute('aria-expanded', String(!speed.hidden));
  line.hidden = !q;
  const c = q
    ? q.i + 1 + ' / ' + q.n + (q.left != null ? ' · −' + mmss(q.left) : '')
    : !on && S.ended
      ? mt(S.ended.end ? 'End of the section' : 'End of the text')
      : '';
  count.textContent = c;
  if (q) {
    line.firstChild.style.width = ((q.i + 1) / q.n) * 100 + '%';
    line.setAttribute('aria-valuemax', q.n);
    line.setAttribute('aria-valuenow', q.i + 1);
    line.setAttribute('aria-valuetext', c);
  }
  B.lang = speed.lang = mt.lang();
  B.setAttribute('aria-label', mt('Read-aloud player'));
  line.setAttribute('aria-label', mt('Place in the text'));
  line.title = mt('Goes to a sentence of this section');
}
function again() {
  const s = S.ended;
  if (!s) return;
  if (s.L) {
    begin({ L: s.L, i: s.st.i, k: 0, lim: null, from: s.from });
    return;
  }
  if (s.st.b.isConnected) begin({ b: s.st.b, k: s.st.k, lim: s.lim });
  else start();
}
let free = null;
function open() {
  if (!B.hidden) return;
  B.hidden = false;
  if (!B.isConnected) document.body.appendChild(B);
  free = PC.bottomBar(B, { order: cfg.barOrder || 0 });
  document.documentElement.classList.add('ra-open');
  ui();
  emit('bar', { open: true });
}
function close() {
  const had = B.contains(document.activeElement);
  speedClose();
  if (S.st !== 'idle') stop();
  S.ended = null;
  if (B.hidden) return;
  B.hidden = true;
  if (free) free();
  free = null;
  document.documentElement.classList.remove('ra-open');
  if (had && button) button.focus();
  ui();
  emit('bar', { open: false });
}
