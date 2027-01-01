// The sentence elements .s in the page (ensureSentences, needS, sp), what sentences a paragraph is cut into (sentencesOf) and an element's plain text and
// language (cleanText, langOf). Where a sentence ends says the page core (PC.sentences); the translation (translate_doc.py) cuts by the same rule.
// Uses: colors.js's cSet (a sentence gets its colour number), two-languages.js's sideOf, reading-place.js.

// Circled numbers (①-⑳, ⓪, ❶-➓) show on the page but are not read aloud
const NUMS = /[\u2460-\u2473\u24EA-\u24FF\u2776-\u2793]/g;
const cleanText = (e) => PC.plainText(e, { skip: '.gl,.ilc' }).replace(NUMS, '').replace(/\s+/g, ' ').trim();
const langOf = (e) =>
  ((e && e.closest('span[lang],[data-p][lang],.ilc[lang],.v[lang]')?.lang) || root.dataset.lang || 'en').slice(0, 2);
const sp = (x) => [...x.querySelectorAll(':scope>.s:not(.ilc)')];

// A paragraph is split only if it splits into the same number of sentences in every language and no boundary falls inside an inner element such as a link or
// bold text; otherwise it stays a paragraph. A verse paragraph is split like any other; only with an embedded recording it stays whole (ayWhole)
function ayWhole(b) {
  if (!b.dataset.ayah) return false;
  if (window.AYAH_WHOLE) return true;
  try {
    return !!AUD[langOf(b)]?.t?.[cleanText(b)];
  } catch (e) {
    return false;
  }
}
// If a boundary falls inside bold, italic or a link the element is split in two at the boundary: <strong>A. B</strong> ->
// <strong>A. </strong><strong>B</strong>. Only an element of plain text (a marked word, .wm, in it counts as text); term glosses (.gl) and other nested elements are not split (the paragraph is not split).
const SPLITTABLE = /^(STRONG|EM|B|I|A)$/;
function splitAt(e, cuts) {
  let off = 0;
  for (const n of [...e.childNodes]) {
    const len = n.textContent.length;
    if (n.nodeType === 1 && SPLITTABLE.test(n.tagName) && [...n.children].every((x) => x.matches('.wm')))
      cuts
        .filter((c) => c > off && c < off + len)
        .sort((a, b) => b - a)
        .forEach((c) => {
          let p = off,
            m = null;
          for (const x of n.childNodes) {
            const l = x.textContent.length;
            if (c <= p + l) {
              m = c === p ? x : c === p + l ? x.nextSibling : x.nodeType === 3 ? x.splitText(c - p) : null;
              break;
            }
            p += l;
          }
          if (!m) return;
          const k = n.cloneNode(false);
          while (m) {
            const x = m.nextSibling;
            k.appendChild(m);
            m = x;
          }
          n.after(k);
        });
    off += len;
  }
}
// Paragraph with line breaks ("\" in md, e.g. a litany): the units are the lines; it is split only at line breaks
function brCuts(e) {
  const c = [],
    L = e.textContent.length;
  let off = 0;
  for (const n of e.childNodes) {
    if (n.nodeName === 'BR' && off > 0 && off < L) c.push(off);
    off += n.textContent.length;
  }
  return c;
}
function cutsOf(e, lang) {
  const br = brCuts(e),
    cuts = br.length
      ? br
      : PC.sentences(e.textContent, lang)
          .slice(1)
          .map((r) => r[0]);
  if (cuts.length) splitAt(e, cuts);
  const ok = [];
  let off = 0;
  for (const n of e.childNodes) {
    const len = n.textContent.length;
    for (const c of cuts) {
      if (c === off && len) ok.push([n, 0]);
      else if (n.nodeType === 3 && c > off && c < off + len) ok.push([n, c - off]);
    }
    off += len;
  }
  return ok.length === cuts.length ? ok : null;
}
// the sentences of a paragraph as its .s elements will hold them (e may stand in ORIG), for a place that is kept with the sentence's words
function sentencesOf(e, lang) {
  if (!brCuts(e).length) return PC.sentences.cut(cleanText(e), lang);
  const c = e.cloneNode(true);
  c.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
  c.querySelectorAll('.gl,.ilc').forEach((x) => x.remove());
  return c.textContent
    .split('\n')
    .map((t) => t.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}
// which of these sentences begins with the kept words; cut by another rule meanwhile it may be longer, shorter or begin later. near: where it was -> its number, or -1
function sentenceAt(list, words, near) {
  const ix = (ok) =>
    list.flatMap((x, i) => (ok(x) ? [i] : [])).sort((a, b) => Math.abs(a - near) - Math.abs(b - near))[0] ?? -1;
  const ways = [(x) => x.startsWith(words), (x) => x.length > 3 && words.startsWith(x), (x) => x.includes(words)];
  return ways.reduce((n, w) => (n >= 0 ? n : ix(w)), -1);
}
function wrapS(e, ok) {
  const starts = new Set();
  const by = new Map();
  ok.forEach(([n, k]) => {
    if (!by.has(n)) by.set(n, []);
    by.get(n).push(k);
  });
  by.forEach((ks, n) => {
    ks.sort((x, y) => y - x).forEach((k) => starts.add(k ? n.splitText(k) : n));
  });
  let cur = null,
    i = 0;
  for (const kid of [...e.childNodes]) {
    if (!cur || starts.has(kid)) {
      cur = document.createElement('span');
      cur.className = 's';
      cur.dataset.s = i;
      cSet(cur, +e.dataset.p + i);
      i++;
      e.insertBefore(cur, kid);
    }
    cur.appendChild(kid);
  }
  e.classList.add('has-s');
}
let sentDone = false;
function splitPar(e) {
  if (ayWhole(e)) return;
  const c = cutsOf(e, e.closest('.v').lang);
  if (c && c.length) wrapS(e, c);
}
// Each paragraph is split in its own language; sentence by sentence display and sentence colours apply only when the two languages on screen
// have the same sentence count (sm class, sideOf), else that paragraph stays a paragraph. Measured: when all languages had to match
// only 255 of 339 multi-sentence paragraphs were split; translations split long English sentences in two.
// Sentences are wrapped once, by whoever needs them first (colours by sentence, read-aloud, a paragraph with line breaks while an
// article is being laid out). The sentence groups of an article (sideOf: .sm, data-g, the colour per sentence) were made only
// when the caller ran sideOf afterwards: wrapped during the layout of one article, the articles laid out before it stayed
// without groups and showed the paragraph colour in "sentences" mode (Kita file: articles 0–3 of 5). After wrapping, every
// article is grouped again once the current step is done.
function ensureSentences() {
  if (sentDone) return false;
  sentDone = true;
  document.querySelectorAll('.v p[data-p],.v li[data-p]').forEach(splitPar);
  setTimeout(() => keep(topAnchor(), () => document.querySelectorAll('article').forEach(sideOf)), 0);
  return true;
}
function needS() {
  if (ensureSentences()) keep(topAnchor(), () => document.querySelectorAll('article').forEach(sideOf));
}
