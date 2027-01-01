// marks.js - the lines a preview does not show. All of them are comments in the first column (DocumentText.comment): encode() puts a \ before such a line of a text

const name = (s) => encodeURIComponent(s).replace(/--/g, '-%2D').replace(/%20/g, '+');
const unname = (s) => {
  try {
    return decodeURIComponent(s.replace(/\+/g, '%20'));
  } catch (e) {
    return s;
  }
};
const MARK =
  /^<!--\s*(note|answer|unit|other|part|page)(?:\s+([^\s/]+)(?:\/(\S+))?)?(?:\s+([0-9a-z]+-\d+))?(?:\s+(\d+))?\s*-->\s*$/;
const mark = (word, part, unit, h, at) =>
  '<!-- ' +
  [word, unit === undefined ? part && name(part) : name(part) + '/' + name(unit), h, at].filter((x) => x).join(' ') +
  ' -->';
const GUIDE = /^<!--.*"<!-- (note|answer|unit)".*-->\s*$/;
const bare = (l) => l.replace(/^\s*#+\s*|\s+#+\s*$/g, '').trim();
const blank = (l) => !l.trim();
