// click-and-keys.js - a click on a sentence, the keys

let clickT = 0;
const PRESS =
  'a, button, input, select, textarea, label, summary, [contenteditable=""], [contenteditable=true], [role=button], [role=slider], .ra-bar, .ra-speed';
document.addEventListener('click', (e) => {
  const how = cfg.click || 'open',
    t = e.target;
  if (e.detail > 1) {
    clearTimeout(clickT);
    return;
  } // a double-click is another command (a word's box): the first click does not read
  if (
    how === 'none' ||
    e.defaultPrevented ||
    e.button ||
    e.metaKey ||
    e.ctrlKey ||
    e.shiftKey ||
    (!e.altKey && (!get('readAloud') || (how === 'open' && B.hidden)))
  )
    return;
  if (
    !t.closest ||
    !scope().contains(t) ||
    t.closest(PRESS) ||
    String(getSelection()).trim() ||
    (cfg.canClick && !cfg.canClick(e))
  )
    return;
  const b = t.closest(selBlocks) && blockOf(t),
    x = e.clientX,
    y = e.clientY,
    alt = e.altKey;
  if (!b || !readable(b) || !itemsOf(b).length) return;
  const go = () => {
    if (!b.isConnected || !itemsOf(b).length) return;
    const k = atPoint(b, x, y),
      at = k < 0 ? 0 : sentenceStart(itemsOf(b), k),
      c = cur();
    if (k >= 0 && c && c.range === itemsOf(b)[at].range && !alt) {
      toggle();
      return;
    } // the sentence being read: pause, go on
    // a line under the text (the other language's) is read on its own; ⌥ click goes on from its counterpart
    const own = cfg.alone && cfg.alone(b);
    if (own && alt) {
      const P = pairItems(pairOf(itemsOf(b)[at]) || {});
      if (P.length && P[0].b) {
        begin({ b: P[0].b, k: Math.max(0, itemsOf(P[0].b).indexOf(P[0])), lim: null });
        return;
      }
    }
    begin({
      b,
      k: at,
      lim: alt ? null : own ? (own === true ? 'b' : own) : get('continuous') ? null : k >= 0 ? 's' : 'b',
    });
  };
  clearTimeout(clickT);
  const wait = alt ? 0 : (typeof cfg.wait === 'function' ? cfg.wait() : cfg.wait) || 0;
  if (wait) clickT = setTimeout(go, wait);
  else go();
});
// while reading is on (playing or paused) the page's Space, ← → and, playing, ↑ ↓ are the player's; Esc closes it when nothing else is open
const BUSY =
  '[role=dialog], [role=menu], [role=radiogroup], [role=slider], [role=tablist], [role=listbox], [role=tree], select, dialog, .spm-panel';
document.addEventListener('keydown', (e) => {
  if (B.hidden || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.isComposing) return;
  const a = document.activeElement || document.body,
    t = e.target.closest ? e.target : document.body;
  if (PC.editable(a) || PC.modalOpen() || (cfg.busy && cfg.busy())) return;
  if (e.key === 'Escape') {
    if (t.closest('.spm-panel, .cpm-panel, .ptm-panel, [role=dialog], [role=menu]') || (SP && SP.isOpen())) return;
    e.preventDefault();
    close();
    return;
  }
  if (S.st === 'idle' || t.closest(BUSY)) return;
  if (e.key === ' ') {
    if (t.closest('button, summary, a, [role=button]')) return;
    e.preventDefault();
    toggle();
    return;
  }
  const n = { ArrowLeft: [-1], ArrowRight: [1], ArrowUp: [-1, 'block'], ArrowDown: [1, 'block'] }[e.key];
  if (!n || (n[1] && S.st !== 'play')) return;
  e.preventDefault();
  nav(!n[1] && getComputedStyle(scope()).direction === 'rtl' ? -n[0] : n[0], n[1]);
});
const key = (k, f, id, l, when) =>
  PC.keys.add(k, f, { id, label: L(l), owner: OWNER, standalone: !!cfg.standaloneKeys, when });
key('r', () => press(), 'readAloud', 'Read aloud: start, pause, go on');
// the player's own keys: only while it is open
const playerOpen = () => !B.hidden;
key('<', () => setRate(rateOf(langNow()) - 0.1), 'readAloud.slower', 'While reading: slower', playerOpen);
key('>', () => setRate(rateOf(langNow()) + 0.1), 'readAloud.faster', 'While reading: faster', playerOpen);
const infos = () =>
  [
    [mt('Space'), 'While reading: pause, go on', 'space'],
    ['← →', 'While reading: previous, next sentence', 'sentence'],
    ['↑ ↓', 'While reading: previous, next paragraph', 'paragraph'],
    [PC.combo('alt', mt('click')), 'Read from this sentence to the end', 'fromHere'],
  ].forEach((x) => PC.keys.info(x[0], L(x[1]), { id: 'readAloud.' + x[2], owner: OWNER }));
