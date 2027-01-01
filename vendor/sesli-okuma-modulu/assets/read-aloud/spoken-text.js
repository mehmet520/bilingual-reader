// spoken-text.js - the words said for a place

// what stands for an element when it is read: its own data-say (data-say-de), the tool's rule, a formula in words. null: its text
const RULES = cfg.say || [],
  SAYS = [
    '[data-say]',
    ...['de', 'tr', 'en', 'es', 'nl', 'ar'].map((l) => '[data-say-' + l + ']'),
    ...RULES.map((r) => r.sel),
  ].join(', ');
function words(e, lang) {
  let f = null;
  for (let n = e; n && n !== scope().parentElement; n = n.parentElement) {
    const own = n.getAttribute('data-say-' + lang) ?? n.getAttribute('data-say');
    if (own != null) return [n, own];
    const r = RULES.find((x) => n.matches(x.sel));
    if (r) {
      const v = typeof r.as === 'function' ? r.as(n, lang) : r.as && typeof r.as === 'object' ? r.as[lang] : r.as;
      if (v != null) return [n, String(v)];
    }
    if (n.matches('.katex, math')) f = n;
  }
  return f ? [f, formula(f, lang)] : null;
}
function formula(e, lang) {
  const how = typeof cfg.formula === 'function' ? cfg.formula(e, lang) : cfg.formula || 'words',
    M = window.ReadAloudMath;
  if (how === 'skip') return '';
  const t = how === 'words' ? M && M.say(e, lang) : how === 'name' ? null : how;
  return t || (M ? M.name(lang) : '');
}
// the text said for a range, in parts of one language each: [{text, lang, at: [[place in the text, node, offset] …]}]; at leads a spoken word back to its place
function spoken(range, b, accept, all) {
  const P = [],
    R = PC.wholeFormulas(range),
    main = b ? langOf(b) : langOf(range.startContainer);
  let done = null;
  const add = (t, lang, node, off, glue) => {
    let p = P[P.length - 1],
      fresh = true;
    if (!p || p.lang !== lang) P.push((p = { text: '', lang, at: [] }));
    for (let i = 0; i < t.length; i++) {
      if (NUMS.test(t[i])) {
        fresh = true;
        continue;
      }
      if (/\s/.test(t[i])) {
        fresh = true;
        if (p.text && !p.text.endsWith(' ')) p.text += ' ';
        continue;
      }
      if (glue && !i && /[.,;:!?…)]/.test(t[i])) p.text = p.text.trimEnd(); // "x Quadrat.": no space before the mark behind a formula
      if (fresh) p.at.push([p.text.length, node, node.nodeType === 1 ? 0 : off + i]);
      fresh = false;
      p.text += t[i];
    }
  };
  let top = elementOf(R.commonAncestorContainer);
  if (top.closest('.katex, math')) top = (top.closest('.katex') || top.closest('math')).parentElement;
  // an element without text that has words of its own (a gap of an exercise) stands between the text nodes
  const mute = [...top.querySelectorAll(SAYS)].filter(
    (e) =>
      !e.textContent.trim() && !e.closest(skip) && (all || R).intersectsNode(e) && (!b || !accept || blockOf(e) === b)
  );
  const nodes = PC.textNodes(top, { skip, accept })
    .filter((n) => R.intersectsNode(n))
    .concat(mute);
  if (mute.length) nodes.sort((x, y) => (x.compareDocumentPosition(y) & 4 ? -1 : 1));
  nodes.forEach((n) => {
    const own = elementOf(n).closest('[lang]'),
      lang = own && b && own !== b && (b.contains(own) || top.contains(own)) ? two(own.lang) : main,
      w = words(elementOf(n), lang);
    if (!w && n.nodeType === 1) return;
    if (w) {
      if (w[0] !== done) {
        done = w[0];
        if (w[1]) {
          add(' ', lang, n, 0);
          add(w[1], lang, w[0], 0);
          add(' ', lang, n, 0);
        }
      }
      return;
    }
    const glue = !!done;
    done = null;
    const a = n === R.startContainer ? R.startOffset : 0,
      z = n === R.endContainer ? R.endOffset : n.nodeValue.length;
    if (a < z) add(n.nodeValue.slice(a, z), lang, n, a, glue);
  });
  // marks between two languages go to neither; a part without a letter or digit is not said (no voice gives it a sound)
  P.forEach((p) => {
    const m = P.length > 1 ? p.text.match(/^[\s"“”„«»()[\]]+/) : null;
    if (m) {
      p.text = p.text.slice(m[0].length);
      p.at = p.at.map((x) => [x[0] - m[0].length, x[1], x[2]]);
    }
    p.text = (P.length > 1 ? p.text.replace(/[\s"“”„«»()[\]]+$/, '') : p.text).trimEnd();
  });
  return P.filter((p) => sayable(p.text));
}
