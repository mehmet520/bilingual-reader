// document-marks.js - a file of the folder document module that a person may edit (klasordeki-belge-modulu): every text stands in it once, in the readable
// part, and what is written there by hand comes onto the page. Under the heading of each unit (a note, an answer) stands a mark nobody sees in a preview,
// <!-- note scratch/u81kd3 9s2d1-85 -->: whose text it is and the hash of the text the page wrote. The last line of the file has the rest (the place, the
// colour, the versions, the deleted units), no text. A text whose hash is another one was changed by hand: its version gets the writer "file", and the rules
// of document-merge.js do the rest. A text without a mark is a new unit, when its part can make one of it, else it stays where it is.
//   DocumentMarks.format({name, v, word, old(text, context), head(data), body(data)}) -> {marked: true, read(text, context), write(D, context)} for DocumentFormats
//   context: {parts: the page's parts, each with file (README.md, "A part whose text stands in the file once"); lang; heading: the first lines;
//             mine: {part: {unit: value}}; same(part, unit): the page's value is the one it last had from the file; ours: the page knows this file as its own}
// Beside what every format gives, D has: hand {part: {unit: true}} changed or written by hand, gone {part: {unit: true}} taken out by hand, alike {part: {unit:
// true}} only formatted anew, others {part: [{unit, x, at}]} the other texts of a conflict, loose [{after, text}] texts that are no unit, stale: the marks have
// to be written anew. One global: DocumentMarks; needs DocumentMerge and DocumentText; no page, no folder
var DocumentMarks = (function () {
  'use strict';
  const DM = window.DocumentMerge;
  const V = DM.version;
  const { exact, simple, print, formerPrint, encode, decode, comment, level, code } = window.DocumentText;
  const obj = DM.obj;
  const LANGS = ['en', 'tr', 'de'];
  const FILE = 'file'; // the writer a change by hand has in the versions
  const call = (x, ...a) => (typeof x === 'function' ? x(...a) : x);
  const put = (o, p, u, v) => ((o[p] = o[p] || {})[u] = v);

  // @part document-marks/marks.js         the lines a preview does not show, and what a line is
  // @part document-marks/values.js        a unit's value without its text, and with it
  function format(o) {
    const lastLine = o.lastLine;
    const LAST = new RegExp('^<!-- ' + o.name + ' v\\d');

    // @part document-marks/write.js         the file written
    // @part document-marks/read.js          the file read: each unit, its version, what was changed or taken out by hand
    // @part document-marks/new-units.js     a text without a mark: a new unit, or kept where it stands
    // @part document-marks/lines.js         the lines of the file: units, and what has no mark
    // @part document-marks/earlier-form.js  a file of an earlier form, which has every text twice
    return { marked: true, read: read, write: write, name: o.name };
  }

  return { format, canonical, textOf, withText, FILE };
})();
