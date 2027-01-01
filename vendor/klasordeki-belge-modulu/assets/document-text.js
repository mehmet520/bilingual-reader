// document-text.js - a text of the page in a file a person may edit (klasordeki-belge-modulu): how it stands there, how it is read back, and when two texts
// count as the same although an editor or a formatter went over the file
//   DocumentText.exact(text): line ends, the spaces before them and blank lines around it do not count; .simple(text): a formatter's changes neither;
//   .print(text): the hash in the mark of a unit; .encode(text, markdown), .decode(text, markdown): into the file and back, without loss
// One global: DocumentText; needs DocumentMerge (its hash); no page, no folder
var DocumentText = (function () {
  'use strict';
  // ---- a text as the file can hold it: line ends and the spaces before them, blank lines at its start and end do not count
  const exact = (text) =>
    String(text == null ? '' : text)
      .normalize('NFC')
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((l) => l.trimEnd())
      .join('\n')
      .replace(/^\n+|\n+$/g, '');
  // and as it is compared: what an editor or a formatter (Prettier) changes by itself does not count either: several blank lines, the sign of a list, _ for *, \* and \_
  const simple = (text) =>
    exact(text)
      .replace(/\n{3,}/g, '\n\n')
      .replace(/\\([*_])/g, '$1')
      .replace(/^(\s*)[*+](?=\s)/gm, '$1-')
      .replace(
        /(^|[^\p{L}\p{N}])_+(?=\S)|(\S)_+(?![\p{L}\p{N}])/gmu,
        (m, a, b) => (a || '') + (b || '') + '*'.repeat(m.replace(/[^_]/g, '').length)
      );
  const print = (text) => window.DocumentMerge.hash(simple(text));

  // ---- a text in the file: a heading of level 1 to 3 would begin another unit, a comment could be a mark. In a Markdown text the three levels stand as
  // 5, 4 and 6 (the page's own headings are of level 2), anything else gets a "\" in front of it
  const DEEP = { 1: 5, 2: 4, 3: 6 };
  const UP = { 5: 1, 4: 2, 6: 3 };
  const risky = (md) => (md ? /^(\\*)(#{4,6}\s|<!--)/ : /^(\\*)(#{1,3}\s|<!--)/);
  function encode(text, md) {
    return exact(text)
      .split('\n')
      .map((l) => {
        if (risky(md).test(l)) return '\\' + l;
        const h = md && l.match(/^(#{1,3})(\s.*)$/);
        return h ? '#'.repeat(DEEP[h[1].length]) + h[2] : l;
      })
      .join('\n');
  }
  function decode(text, md) {
    return exact(text)
      .split('\n')
      .map((l) => {
        if (l[0] === '\\' && risky(md).test(l.slice(1))) return l.slice(1);
        const h = md && l.match(/^(#{4,6})(\s.*)$/);
        return h ? '#'.repeat(UP[h[1].length]) + h[2] : l;
      })
      .join('\n');
  }

  return { exact, simple, print, encode, decode };
})();
