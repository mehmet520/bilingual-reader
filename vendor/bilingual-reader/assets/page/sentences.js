// Cutting a text into sentences: the browser's sentence rules with the abbreviations of languages.json and the long Arabic sentence (segCuts, sents), the
// sentence elements .s in the page (ensureSentences, needS, sp) and an element's plain text and language (cleanText, langOf).
// Uses: colors.js's cSet (a sentence gets its colour number), two-languages.js's sideOf, reading-place.js. translate_doc.py cuts by the same rule.

// Circled numbers (①-⑳, ⓪, ❶-➓) show on the page but are not read aloud
const NUMS = /[\u2460-\u2473\u24EA-\u24FF\u2776-\u2793]/g;
const cleanText = (e) => PC.plainText(e, { skip: '.gl,.ilc' }).replace(NUMS, '').replace(/\s+/g, ' ').trim();
const langOf = (e) =>
  ((e && e.closest('span[lang],[data-p][lang],.ilc[lang],.v[lang]')?.lang) || root.dataset.lang || 'en').slice(0, 2);
// Splits text into sentences (selection, a paragraph that could not be split): Intl.Segmenter, else punctuation
function sents(t, l) {
  t = t.replace(/\s+/g, ' ').trim();
  if (!t) return [];
  if (!window.Intl || !Intl.Segmenter) return t.split(/(?<=[.!?…])\s+/).filter(Boolean);
  const c = [0, ...segCuts(t, l), t.length];
  return c
    .slice(1)
    .map((e, i) => t.slice(c[i], e).trim())
    .filter(Boolean);
}
const sp = (x) => [...x.querySelectorAll(':scope>.s:not(.ilc)')];

// Sentences: the browser's sentence splitter (Intl.Segmenter). A paragraph is split only if it splits into the same number of sentences in every language
// and no boundary falls inside an inner element such as a link or bold text; otherwise it stays a paragraph.
const SEG = {};
const segOf = (l) => SEG[l] || (SEG[l] = new Intl.Segmenter(l, { granularity: 'sentence' }));
// Long Arabic sentence: Arabic has few full stops, the browser counts a paragraph as one sentence (measured in a long Arabic document:
// 127 of 381 paragraphs longer than 400 characters, the longest 2,059). A sentence over 300 characters is split at ، ؛ : and pause marks;
// a part has at least 120 characters. A verse paragraph is split the same way; only with an embedded recording it stays whole (ayWhole).
const LONG = 300,
  PIECE = 120,
  CLAUSE = /[،؛:ۖ-ۜ]\s*/g;
// Abbreviations: Intl.Segmenter ends a sentence after "z. B." or "Fr." before a capital ("Man kann z. | B. unter …"); a cut whose text
// ends in an abbreviation of the language (languages.json "abbr") or in a single letter with a dot is not a sentence end. Python
// (translate_doc.repair) uses the same list and rule, so the page and the translation count the same sentences. The rule
// for a single letter holds for Latin letters only ("z. B."); Arabic letters count only when listed (د. أ. ص.), so a year
// marker م. or هـ. at the end of a sentence still ends it. ، and ؛ never end a sentence, ؟ does (the browser's rules).
const ABBR = __ABBR__;
function abbrEnd(s, l) {
  const m = s.replace(/\s+$/, '').match(/(\S+)\.$/);
  if (!m) return false;
  const w = m[1].replace(/^[("„“«]+/, '');
  return /^\p{Script=Latin}$/u.test(w) || (ABBR[l.slice(0, 2)] || []).includes(w.toLowerCase());
}
function segCuts(t, l) {
  const c = [];
  if (!window.Intl || !Intl.Segmenter) return c;
  for (const g of segOf(l).segment(t)) {
    if (g.index > 0 && !abbrEnd(t.slice(0, g.index), l)) c.push(g.index);
    if (RTL.has(l) && g.segment.length > LONG) {
      let last = 0;
      for (const m of g.segment.matchAll(CLAUSE)) {
        const k = m.index + m[0].length;
        if (k - last >= PIECE && g.segment.slice(k).trim().length >= PIECE / 2) {
          c.push(g.index + k);
          last = k;
        }
      }
    }
  }
  return c;
}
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
    cuts = br.length ? br : segCuts(e.textContent, lang);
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
