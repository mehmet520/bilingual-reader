// marks.js - the lines a preview does not show, and what a line is

const name = (s) => encodeURIComponent(s).replace(/--/g, '-%2D').replace(/%20/g, '+');
const unname = (s) => {
  try {
    return decodeURIComponent(s.replace(/\+/g, '%20'));
  } catch (e) {
    return s;
  }
};
const MARK =
  /^\s*<!--\s*(note|answer|unit|other|part|page)(?:\s+([^\s/]+)(?:\/(\S+))?)?(?:\s+([0-9a-z]+-\d+))?(?:\s+(\d+))?\s*-->\s*$/;
const mark = (word, part, unit, h, at) =>
  '<!-- ' +
  [word, unit === undefined ? part && name(part) : name(part) + '/' + name(unit), h, at].filter((x) => x).join(' ') +
  ' -->';
const GUIDE = /^\s*<!--.*"<!-- (note|answer|unit)".*-->\s*$/;
const level = (l) => (l.match(/^(#{1,6})\s/) || ['', ''])[1].length;
const bare = (l) => l.replace(/^\s*#+\s*|\s+#+\s*$/g, '').trim();
const blank = (l) => !l.trim();
