// version.js - a note's text, its version, the form it is kept in

// a note's version (DocumentMerge.version): v says which open copy of the page changed its text last and when, h is the hash of that text
// (another one: a page of an earlier version or a person changed the text and not the version, counted as the browser "~"); the colour and the
// icon's place go by the time (updated)
var V = NotesFile.version,
  hash = NotesFile.hash,
  textHash = NotesFile.textHash, // as the notes file can hold the text
  former = {}; // what version 2.16 kept beside the notes: it stays, for a page of that version in this browser
function textOf(n) {
  return String(n.text || '');
}
function stamp(n) {
  return Math.max(Date.now(), (n.updated || 0) + 1);
} // later than the change before, also when the other browser's clock is ahead
function setText(n, t) {
  if (!n.v) n.was = textHash(textOf(n));
  n.text = t;
  V.touch(n, doc.me());
  n.h = textHash(t);
  n.updated = stamp(n);
}
function kind(n) {
  return { v: n.v || null, was: n.was, h: textHash(textOf(n)), at: n.updated || 0 };
}
// a note as it is kept: without what only this page knows of it now (its place not found, its window still open)
function bare(n, draft) {
  var c = JSON.parse(JSON.stringify(n));
  delete c.lost;
  if (!draft) delete c.draft;
  return c;
}
function empty(n) {
  return !!n.draft && !textOf(n).trim();
}
