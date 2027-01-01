// speed.js - the speed and its box

// Speed: kept for each language; a recording changes at once, the browser's voice goes on from the word reached
const speed = document.createElement('div');
speed.className = 'ra-speed';
speed.hidden = true;
speed.setAttribute('role', 'dialog');
function speedDraw() {
  const l = langNow(),
    r = rateOf(l),
    e = (t) => PC.esc(t),
    b = (d, n, t, s) =>
      '<button type="button" class="pc-hit" data-d="' +
      d +
      '" aria-label="' +
      e(mt(n)) +
      '" title="' +
      e(tip(t)) +
      '">' +
      s +
      '</button>';
  speed.setAttribute('aria-label', mt('Speed'));
  speed.innerHTML =
    '<p class="ra-h">' +
    e(mt('Speed')) +
    ' · ' +
    e(langName(l)) +
    '</p><div class="ra-rates">' +
    rates
      .map(
        (x) =>
          '<button type="button" class="pc-hit" data-r="' +
          x +
          '" aria-pressed="' +
          (Math.abs(x - r) < 0.001) +
          '">' +
          num(x) +
          '×</button>'
      )
      .join('') +
    '</div><div class="ra-own">' +
    b(-0.05, 'Slower', 'Reads a little slower{key:readAloud.slower}', '−') +
    '<input type="number" min="0.1" max="10" step="any" inputmode="decimal" value="' +
    r +
    '" aria-label="' +
    e(mt('Speed')) +
    '"><span aria-hidden="true">×</span>' +
    b(0.05, 'Faster', 'Reads a little faster{key:readAloud.faster}', '+') +
    '</div>';
}
speed.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const f = b.dataset.r ? 'r' : 'd',
    v = b.dataset[f];
  setRate(f === 'r' ? +v : rateOf(langNow()) + +v);
  const n = speed.querySelector('[data-' + f + '="' + v + '"]');
  if (n) n.focus();
});
speed.addEventListener('change', (e) => {
  if (e.target.localName === 'input') {
    setRate(parseFloat(e.target.value));
    const i = speed.querySelector('input');
    if (i) i.focus();
  }
});
speed.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    speedClose();
  }
});
function speedOpen() {
  PC.panels.closeOthers(speedClose);
  speedDraw();
  if (!speed.isConnected) document.body.appendChild(speed);
  speed.hidden = false;
  speedPlace();
  speed.querySelector('[aria-pressed="true"], input').focus();
  ui();
}
function speedPlace() {
  const r = BT.rate.el.getBoundingClientRect(),
    w = speed.offsetWidth;
  speed.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
}
function speedClose() {
  if (speed.hidden) return;
  const had = speed.contains(document.activeElement);
  speed.hidden = true;
  if (had) BT.rate.el.focus();
  ui();
}
PC.panels.add(speedClose);
PC.lightDismiss(speed, speedClose, { inside: [BT.rate.el], when: () => !speed.hidden });
addEventListener('resize', () => {
  if (!speed.hidden) speedPlace();
}); // (a phone's keyboard resizes the window: the field stays)
function setRate(r) {
  r = Math.round(r * 100) / 100;
  if (!(r > 0)) {
    if (!speed.hidden) speedDraw();
    return;
  }
  r = Math.min(10, Math.max(0.1, r)); // the Web Speech API's own limits
  const l = langNow(),
    a = AU.el;
  CHOICE[l] = Object.assign({}, CHOICE[l], { rate: r });
  keepChoice();
  if (!speed.hidden) speedDraw();
  ui();
  PC.say(mt('Speed') + ' ' + num(r) + '×');
  if (a && ours()) {
    try {
      a.playbackRate = r;
    } catch (e) {}
    if (S.st === 'play') audArm();
    return;
  }
  if (S.st !== 'play' || !S.u) return;
  const from = S.boff + S.bi;
  S.gen++;
  S.u = null;
  clearTimeout(S.vt);
  cancel();
  clearTimeout(S.timer);
  S.timer = setTimeout(() => {
    if (S.st === 'play') sayCur(from);
  }, 80);
}
