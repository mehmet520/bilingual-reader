// flagging.js - flag, flag all, remove

// x: a Range, an element, or nothing: the marked text, else the text being read. Flagged again the flag goes
function here() {
  const s = getSelection();
  if (s && s.rangeCount && !s.isCollapsed && unitOf(s.getRangeAt(0).startContainer))
    return s.getRangeAt(0).cloneRange();
  if (cfg.current) return cfg.current();
  const line = PC.places.atLine && PC.places.atLine();
  if (line && line.el) return line.range || line.el;
  const top = (document.querySelector(cfg.bar || 'header') || document.body).getBoundingClientRect();
  const y = top.bottom > 0 && top.bottom < innerHeight / 2 ? top.bottom : 0;
  return units().find((u) => u.getClientRects().length && u.getBoundingClientRect().bottom > y + 4) || null;
}
// {el, sentence, quote}; x may be one already
function target(x) {
  x = x || here();
  if (x && x.el) return { el: x.el, sentence: x.sentence, quote: '' };
  const range = x && typeof x.cloneRange === 'function' ? x : null;
  const el = x && unitOf(range ? range.startContainer : x);
  if (!el) return null;
  let sentence;
  if (cfg.parts) {
    const at = range || (x !== el ? x : null);
    const list = at ? sentencesOf(el, true) : [];
    const i = at
      ? list.findIndex((s) =>
          range ? s.range.comparePoint(range.startContainer, range.startOffset) <= 0 : s.range.intersectsNode(at)
        )
      : -1;
    if (i >= 0 && list.length > 1) sentence = i;
  }
  const quote =
    range && !range.collapsed ? clean(PC.readText(range, { flat: true, skip: '.tc-mark' })).slice(0, 400) : '';
  return { el: el, sentence: sentence, quote: quote };
}
function flag(x) {
  if (!canFlag) return null;
  const t = target(x);
  if (!t) {
    say('Mark the text first.');
    return null;
  }
  if (t.quote) {
    t.sentence = undefined; // the marked words say it better than their sentence
    if (t.quote === clean(textOf(t.el)).slice(0, 400)) t.quote = ''; // the whole text is marked
  }
  const was = find(t.el, t.sentence);
  if (was && was.kind === 'edit') {
    editWindow(was); // a corrected text: its reason and note stand with the correction
    return was.id;
  }
  if (was && (!t.quote || t.quote === was.quote)) {
    remove(was.id);
    return null;
  }
  const y = was ? Object.assign({}, was) : fresh(t.el, t.sentence);
  if (t.quote && t.quote !== y.old && t.sentence == null) y.quote = t.quote;
  put({ [y.id]: stamp(y) });
  say('Flagged', null, { action: { label: mt('Add Details…'), run: () => details(y.id) } });
  return y.id;
}
function flagAll(els) {
  const add = {};
  const W = wholeText();
  let n = 0;
  for (const el of els || units()) {
    if (find(el, undefined, true) || !textOf(el)) continue;
    const y = stamp(fresh(el, undefined, W));
    add[y.id] = y;
    n++;
  }
  if (!n) return 0;
  const was = put(add);
  say(n === 1 ? '1 text flagged' : '{n} texts flagged', { n: n }, { undo: () => put(was) });
  return n;
}
function remove(id) {
  const x = items[id];
  if (!x) return;
  const was = put({ [id]: null });
  say(isLater(x) ? 'Done' : x.kind === 'edit' ? 'The correction was taken back' : 'Flag removed', null, {
    undo: () => put(was),
  });
}
const details = (id) => items[id] && state[id] && editWindow(items[id], true);
