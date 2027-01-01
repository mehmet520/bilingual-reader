// An element's plain text and language (cleanText, langOf), a paragraph's sentences as elements (sp) and as text (sentencesOf), and a kept sentence found again by its
// words (sentenceAt). Where a sentence ends says the page core (PC.sentences); the two-languages module makes the elements (.s); the translation
// (translate_doc.py) cuts by the same rule. Uses: two-languages.js (TL), read-aloud.js (AUD).

// Circled numbers (①-⑳, ⓪, ❶-➓) show on the page but are not read aloud
const NUMS = /[\u2460-\u2473\u24EA-\u24FF\u2776-\u2793]/g;
const tidy = (t) => t.replace(NUMS, '').replace(/\s+/g, ' ').trim();
const cleanText = (e) => tidy(PC.plainText(e, { skip: '.gl,' + TwoLanguages.SKIP }));
const langOf = (e) => ((e && e.closest('span[lang],[data-p][lang],.v[lang]')?.lang) || mainLang()).slice(0, 2);
// the sentence elements of a paragraph, wherever they stand (under each sentence: in the other language's paragraph); none when it is not cut
const sp = (e) => TL.cuts(e);
// the text of a whole paragraph, wherever its sentences stand
const paraText = (e) => (sp(e).length ? sp(e).map(cleanText).join(' ') : cleanText(e));

// A verse with a recording of its own stays whole; any other paragraph is cut into its sentences
function ayWhole(b) {
  if (!b.dataset.ayah) return false;
  if (window.AYAH_WHOLE) return true;
  try {
    return !!AUD[langOf(b)]?.t?.[cleanText(b)];
  } catch (e) {
    return false;
  }
}
// the sentences of a paragraph as its elements hold them (e may stand in ORIG), for a place that is kept with the sentence's words; one of lines (<br>) has its lines
function sentencesOf(e, lang) {
  if (!e.querySelector(':scope>br')) return PC.sentences.cut(cleanText(e), lang);
  const c = e.cloneNode(true);
  c.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
  c.querySelectorAll('.gl').forEach((x) => x.remove());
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
