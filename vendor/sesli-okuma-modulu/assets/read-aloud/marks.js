// marks.js - the marks of the sentence, its counterpart, the word

// The marks: the sentence, its counterpart, the word. Custom Highlights, the page's text is not touched
const HL =
  window.Highlight && window.CSS && CSS.highlights
    ? { 'ra-sentence': new Highlight(), 'ra-pair': new Highlight(), 'ra-word': new Highlight() }
    : null;
if (HL) {
  Object.keys(HL).forEach((k, i) => {
    HL[k].priority = [1, 0, 2][i];
    CSS.highlights.set(k, HL[k]);
  });
}
const FR = cfg.mark === 'frame' && window.ReadAloudFrame ? ReadAloudFrame.create() : null; // the sentence as one framed shape; the colour of its text stays the highlight's
if (FR) document.documentElement.classList.add('ra-framed');
let boxed = null,
  lit = []; // the tool's own elements that are read (cfg.sentences)
function mark(x) {
  const r = x && x.range && x.range.startContainer.isConnected ? x.range : null,
    s = S.src;
  let p = [],
    q = null;
  if (r && x.b && s && !s.L && cfg.pair) {
    q = s.alt ? U(s)[s.k] : pairOf(x);
    p = q ? pairRanges(q) : [];
  }
  lit.forEach((e) => e.classList.remove('ra-on'));
  lit = [r && x.el, ...((q && (q.sentences || [q.b && q.el])) || [])].filter(Boolean);
  lit.forEach((e) => e.classList.add('ra-on'));
  if (boxed) {
    boxed.classList.remove('ra-block');
    boxed = null;
  }
  if (HL) Object.keys(HL).forEach((k) => HL[k].clear());
  if (FR) {
    // the sentences beside one in its block: the frame begins and ends halfway to them
    const beside = (b, g) => {
      const A = b ? itemsOf(b) : [],
        own = (i) => crosses(i.range, g),
        f = A.findIndex(own),
        l = A.findLastIndex(own);
      return f < 0 ? {} : { before: (A[f - 1] || {}).range, after: (A[l + 1] || {}).range };
    };
    const host = (g) => elementOf(g.startContainer).closest(selBlocks);
    FR.draw(
      [].concat(
        r && x.b ? Object.assign({ b: host(r) || x.b, range: r }, beside(x.b, r)) : [],
        p
          .filter(host)
          .map((g) => Object.assign({ b: host(g), range: g, pair: true }, beside(blockOf(g.startContainer), g)))
      )
    );
  }
  if (typeof cfg.mark === 'function') cfg.mark(x, p[0] || null);
  else if (HL) {
    if (r) HL['ra-sentence'].add(r);
    p.forEach((g) => HL['ra-pair'].add(g));
  } else if (r && x.b) {
    boxed = x.b;
    boxed.classList.add('ra-block');
  }
  if (!r) return;
  if (openAll || (x.b && away(x.b))) reveal(r);
  if (S.follow) follow(x);
  else S.was = visible(x);
}
// the word at a place of the text said: back to where it stands in the page; a formula said in many words stays marked as a whole
function word(x, i, len) {
  if (!HL || !get('wordMark') || !x.at.length) return;
  const t = x.text;
  while (i < t.length && /\s/.test(t[i])) i++;
  let z = len > 0 ? i + len : i + (t.slice(i).match(/^\S+/) || [''])[0].length;
  while (z > i && /[\s.,;:!?…)\]"“”»]/.test(t[z - 1])) z--;
  if (z <= i) return;
  const at = (k) => {
    let a = x.at[0];
    for (const q of x.at) {
      if (q[0] > k) break;
      a = q;
    }
    return [a[1], a[1].nodeType === 1 ? 0 : a[2] + (k - a[0])];
  };
  const A = at(i),
    Z = at(z - 1),
    r = document.createRange();
  try {
    if (A[0].nodeType === 1) r.setStartBefore(A[0]);
    else r.setStart(A[0], A[1]);
    if (Z[0].nodeType === 1) r.setEndAfter(Z[0]);
    else r.setEnd(Z[0], Math.min(Z[1] + 1, Z[0].nodeValue.length));
  } catch (e) {
    return;
  } // the text changed meanwhile
  HL['ra-word'].clear();
  HL['ra-word'].add(r);
  emit('word', { unit: x, range: r, text: t.slice(i, z) });
}
function reveal(r) {
  const e = elementOf(r.startContainer);
  for (let d = e.closest('details:not([open])'); d; d = d.parentElement.closest('details:not([open])')) d.open = true;
  if (cfg.reveal && !e.getClientRects().length) cfg.reveal(e);
}
