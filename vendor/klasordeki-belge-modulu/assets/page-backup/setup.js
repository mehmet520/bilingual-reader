// setup.js - the documents and parts, their names, the last backup

const docs = (cfg.documents || []).slice();
const PAGE = cfg.page || PC.pagePath();
const ID = cfg.id || (docs[0] && docs[0].id) || null;
const KEY = (cfg.key || 'page') + '@' + PAGE + '.backup';
const lang = () => PC.norm(typeof cfg.lang === 'function' ? cfg.lang() : cfg.lang || PC.lang());
const T = (s, v) => PC.T(window.FolderDocument.TEXT, s, v, lang());
const title = () => String((typeof cfg.title === 'function' ? cfg.title() : cfg.title) || document.title || 'page');
const parts = () =>
  docs
    .flatMap((d) => d.parts().map((p) => ({ part: p, doc: d })))
    .concat((cfg.parts || []).map((p) => ({ part: p, doc: null })));
// the names the documents have in the file: their own, a second one of a name with a number
function docName(doc) {
  const same = docs.filter((d) => d.name === doc.name);
  const n = same.indexOf(doc);
  return doc.name + (n > 0 ? ' ' + (n + 1) : '');
}
const nameOf = (p) => String((typeof p.title === 'function' ? p.title(lang()) : p.title) || p.id);
const shared = () => (typeof cfg.shared === 'function' ? cfg.shared() : cfg.shared) || []; // keys every page of the tool has (theme edits, palettes)
let last = null; // {at, name}: the last backup
const rec = PC.record(KEY, {
  page: true,
  valid: (v) => obj(v) === v && typeof v.at === 'number',
  value: () => last,
  merge: (theirs) => {
    last = theirs;
  },
  clear: () => {
    last = null;
  },
});
last = rec.load();
