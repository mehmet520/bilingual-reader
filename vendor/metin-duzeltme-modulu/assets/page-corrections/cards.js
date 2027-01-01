// cards.js - a record in the list, and the buttons that send

const SENDS = {
  copy: {
    id: 'copy',
    label: 'Copy for the AI',
    title: 'Copies the corrections and flags as text, for an AI that fixes the page',
    run: () =>
      PC.copy(cfg.text ? cfg.text(api) : api.markdown()).then((ok) =>
        say(ok ? 'Copied' : 'Not copied: the browser did not allow the clipboard.', null, ok ? {} : { stay: true })
      ),
  },
};
const sends = () => (cfg.send || ['copy']).map((s) => (isText(s) ? SENDS[s] : s)).filter(Boolean);
function stateLine(x) {
  const d = declined(x);
  if (d) return mt('Not applied: {why}', { why: d.why || mt('no reason was given') });
  const s = state[x.id].state;
  if (s === 'changed')
    return mt('The text has changed since. It stands there now: “{t}”', {
      t: short(textOf(state[x.id].el), 200),
    });
  if (s === 'missing') return mt('The text is not on this page any more.');
  return '';
}
// the name of its place in the display language of the moment; the one it was made with, where its text is gone
const placeNow = (x) => {
  const el = state[x.id] && state[x.id].el;
  return (el && cfg.nameOf && cfg.nameOf(el)) || x.place || '';
};
function card(x) {
  const s = state[x.id];
  const later = isLater(x);
  const why = [later ? '' : reasonText(x), x.note].filter(Boolean);
  const line = stateLine(x);
  const B = (a, ic, name) =>
    `<button type="button" class="pc-hit" data-a="${a}" title="${esc(name)}" aria-label="${esc(name)}">${icon(ic)}</button>`;
  return (
    `<li class="tc-card" data-id="${esc(x.id)}"><div class="tc-top"><span class="tc-k">${icon(later ? 'later' : x.kind)}<span>${esc(mt(later ? 'Look at it later' : x.kind === 'edit' ? 'Correction' : 'Flagged text'))}</span></span><span class="tc-pl">${esc(placeNow(x))}</span>` +
    `<span class="tc-acts pc-hits">${s.el ? B('go', 'go', mt('Go to Place')) : ''}${s.el && s.state === 'waiting' ? B('edit', 'edit', mt(x.kind === 'edit' ? 'Edit…' : 'Change Details…')) : ''}${later ? B('remove', 'check', mt('Done')) : B('remove', 'trash', mt('Delete'))}</span></div>` +
    (x.kind === 'edit'
      ? beforeAfter(x)
      : `<p class="tc-q${later ? ' tc-ql' : ''}" lang="${esc(x.lang || '')}">${esc(short(quoteOf(x), 200))}</p>`) +
    why.map((w) => `<p class="tc-why">${esc(w)}</p>`).join('') +
    (line ? `<p class="tc-state">${esc(line)}</p>` : '') +
    (s.state === 'changed' && x.kind === 'edit'
      ? `<button type="button" class="pc-hit tc-mine" data-a="mine">${esc(mt('Use My Version'))}</button>`
      : '') +
    '</li>'
  );
}
// the corrections and flags, then what the reader only wants to come back to
function cards(all) {
  const ol = (xs) => (xs.length ? `<ol class="tc-cards">${xs.map(card).join('')}</ol>` : '');
  const later = all.filter(isLater);
  return (
    ol(all.filter((x) => !isLater(x))) +
    (later.length
      ? `<h3 class="tc-gh">${esc(mt('Look at it later'))} (${later.length})</h3><p class="tc-hint">${esc(mt('Places you want to come back to. They are not sent.'))}</p>${ol(later)}`
      : '')
  );
}
