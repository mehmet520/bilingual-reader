// write.js - the file: every part, the other texts of Compare…, the settings; where it is saved

const raw = (k) => {
  try {
    return localStorage.getItem(k);
  } catch (e) {
    return null;
  }
};
function settings() {
  const out = { rows: cfg.settings ? cfg.settings.values() : {}, shared: {} };
  shared().forEach((k) => {
    if (raw(k) !== null) out.shared[k] = raw(k);
  });
  return out;
}
function text() {
  const loose = {}; // the parts of no document
  const all = {};
  const titles = {}; // how the parts are called, for a page that does not have them
  const into = (doc) => (doc ? (all[docName(doc)] = all[docName(doc)] || {}) : loose);
  parts().forEach((x) => {
    const u = obj(x.part.units());
    into(x.doc)[x.part.id] = u; // an empty one too: the page is brought back to nothing there
    titles[x.part.id] = nameOf(x.part);
  });
  // what a file has and this version of the page has no place for
  docs.forEach((d) =>
    Object.entries(d.foreign()).forEach(([p, u]) => {
      const o = into(d);
      o[p] = Object.assign({}, u, o[p]);
    })
  );
  // the other texts of Compare…: they may stand nowhere else
  const others = docs.flatMap((d) =>
    d.conflicts().map((c) => ({ document: docName(d), part: c.part.id, unit: c.unit, value: c.theirs, at: c.at }))
  );
  const page = {
    id: ID || undefined,
    file: PAGE.split('/').pop(),
    title: title(),
    titles: titles,
    documents: all,
    parts: loose,
    others: others,
  };
  return (
    JSON.stringify(
      {
        format: 'page-backup',
        v: VERSION,
        tool: cfg.tool,
        saved: new Date().toISOString(),
        settings: settings(),
        pages: [page],
      },
      null,
      1
    ) + '\n'
  );
}
// the title without the signs a file name cannot have, the day: several backups stand side by side
function fileName() {
  const d = new Date();
  const z = (n) => String(n).padStart(2, '0');
  const name = title()
    .normalize('NFC')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return (name || 'page') + '_backup ' + d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + '.json';
}
async function save() {
  const r = await window.FolderChoice.save(
    {
      key: 'backup:' + (cfg.key || 'page'), // one place for the backups of all pages of the tool
      title: () => T('Where should the backup be saved?'),
      description: () =>
        T('The backup is one file. Keep it outside this browser: it brings back what you made on this page.'),
      file: fileName(),
      lang: cfg.lang,
      type: 'application/json;charset=utf-8',
    },
    text()
  );
  if (!r) return null;
  last = { at: Date.now(), name: r.name };
  rec.save();
  return r;
}
