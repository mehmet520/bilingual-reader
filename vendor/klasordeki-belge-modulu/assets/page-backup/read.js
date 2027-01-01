// read.js - a backup read, or the file of one of the documents

function read(t) {
  let d = null;
  try {
    d = JSON.parse(t);
  } catch (e) {
    d = null;
  }
  if (obj(d) === d && d.format === 'page-backup') {
    if (d.v > VERSION) return { newer: true };
    const pages = (Array.isArray(d.pages) ? d.pages : []).filter((p) => obj(p) === p);
    const here = pages.find((p) =>
      p.id && ID ? p.id === ID : nfc(p.file) === nfc(PAGE.split('/').pop()) && nfc(p.title) === nfc(title())
    );
    const what = { saved: Date.parse(d.saved) || 0, settings: obj(d.settings) };
    if (!here) return { other: true, page: { title: (pages[0] || {}).title || '?', saved: what.saved } };
    const all = obj(here.documents);
    const own = obj(here.parts);
    if (d.v > 1) bring(all);
    const from = d.v > 1 ? inDocuments(all, own) : sideBySide(own);
    const f = found(from, { title: here.title, saved: what.saved }, what.settings);
    // parts no part of this page has taken: named with their number, never left out in silence
    const used = new Set(f.parts.map((x) => x.from));
    [own, ...Object.values(all)].forEach((o) =>
      Object.entries(obj(o)).forEach(([p, u]) => {
        const n = Object.keys(obj(u)).length;
        if (n && !used.has(u)) f.left.push({ what: String(obj(here.titles)[p] || p), n: n });
      })
    );
    (Array.isArray(here.others) ? here.others : []).forEach((e) => {
      if (obj(e) !== e || e.value === undefined) return;
      const x = f.parts
        .concat(parts())
        .find((y) => y.doc && docName(y.doc) === e.document && (y.part || {}).id === e.part);
      const ok =
        x && (!x.part.has || x.part.has(e.unit)) && (!x.part.sound || x.part.sound(e.unit, e.value) !== undefined);
      if (ok)
        f.others.push({
          doc: x.doc,
          part: x.part,
          unit: e.unit,
          value: x.part.sound ? x.part.sound(e.unit, e.value) : e.value,
        });
      else f.left.push({ what: String(obj(here.titles)[e.part] || e.part), n: 1 });
    });
    return f;
  }
  let other = null;
  for (const doc of docs) {
    const D = doc.read(t);
    if (!D) continue;
    if (D.newer) return { newer: true };
    if (!D.parts) continue;
    if (D.other || (doc.shared && lastName(D.path) !== lastName(doc.page))) {
      other = other || { other: true, page: { title: D.title || '?', saved: D.saved } };
      continue; // perhaps the file of another document of this page
    }
    const from = (x) => ({ units: x.doc === doc ? D.parts[x.part.id] : undefined });
    return found(from, { title: D.title || title(), saved: D.saved }, null);
  }
  return other || { none: true };
}
// a document several pages share takes any page's file; here the reader picked one: it has to be that document's (its folder may have moved)
const lastName = (path) => nfc(path).split('/').filter(Boolean).pop();

// a document of the backup this page has not made yet: made now, when one of its documents knows it
function bring(all) {
  Object.keys(all).forEach((name) => {
    if (docs.some((d) => docName(d) === name) || !Object.values(obj(all[name])).some((u) => Object.keys(obj(u)).length))
      return;
    for (const d of docs.slice()) {
      const more = d.companion(name);
      if (more && !docs.includes(more)) return void docs.push(more);
    }
  });
}
