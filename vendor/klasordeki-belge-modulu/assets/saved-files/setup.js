// setup.js - the documents, the backup, the language

const docs = cfg.documents || [];
const backup = cfg.backup;
const place = cfg.folder || (docs[0] && docs[0].folder);
const lang = () => (docs[0] || backup).lang();
const T = (s, v) => text(s, v, lang());
docs.forEach((d) => ALL.includes(d) || ALL.push(d));
let w = null;
let timer = 0;
const redraw = () => {
  clearTimeout(timer);
  timer = setTimeout(() => w && w.redraw(), 60);
};
docs.forEach((d) => d.on('state', redraw).on('news', redraw).on('conflict', redraw));
