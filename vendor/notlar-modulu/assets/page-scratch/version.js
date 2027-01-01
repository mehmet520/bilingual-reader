// version.js - a note's name everywhere, its version

// a note's version, for the file that several browsers may write: uid names the note everywhere (a note of an earlier version: '~' and
// its number), v says which open copy of the page changed it last and when, {copy: time}. One version covers another when it knows every change of
// it: the newer text of one line takes the older's place; two texts changed apart from each other are both kept (Gemini 36). was: the
// text an earlier version had (a hash), until every file is written by this one
var hash = NotesFile.textHash,
  V = NotesFile.version,
  join = V.join;
function newUid() {
  return Math.random().toString(36).slice(2, 10);
}
function uidOf(n) {
  return n.uid || '~' + n.id;
}
function touch(n, p) {
  V.touch(n, (p || at).doc().me());
}
function change(n, md) {
  if (md === n.md) return;
  if (!n.v && n.md) n.was = hash(n.md);
  n.md = md;
  touch(n);
}
function trimmed(n) {
  return String(n.md || '').trim();
}
