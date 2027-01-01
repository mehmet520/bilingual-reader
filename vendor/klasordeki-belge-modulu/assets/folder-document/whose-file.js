// whose-file.js - whether a file is this page's, and the files of the page in a folder

function pageId() {
  const m = document.querySelector('meta[name="page-id"]');
  return (m && m.content) || null;
}
const nfc = (x) => String(x || '').normalize('NFC');
function mine(D) {
  if (cfg.shared) return true;
  if (D.id && ID) return D.id === ID || [].concat(cfg.idOld || []).includes(D.id);
  if (D.path && nfc(D.path) === nfc(PAGE)) return true;
  // a file without a name of its page (or a page without one): the same title, and a part knows something in it again
  if (D.title && nfc(D.title) !== title()) return false;
  if (!D.title && !D.path) return false;
  return parts.some((p) => p.knows && Object.entries(obj(D.parts[p.id])).some(([u, x]) => p.knows(u, x)));
}
// what a format whose file a person may edit has to know of the page: its parts, and for a file without its last line what stands on the page
function context(ours) {
  const now = collect();
  return {
    parts: parts,
    lang: lang(),
    mine: now,
    now: st.at,
    ours: !!ours && Object.keys(st.base).length > 0,
    same: (p, u) => obj(obj(st.base[p])[u]).h === DM.print(obj(now[p])[u]),
    heading: head(),
    guide: T(
      'You can change, add and delete text in this file; the page takes it over. Leave the lines that begin with {mark} and the last line as they are.',
      { mark: '{mark}' }
    ),
    other: (at) =>
      at
        ? T('The other text ({date})', {
            date: new Date(at).toLocaleString(lang(), { dateStyle: 'medium', timeStyle: 'short' }),
          })
        : T('The other text'),
  };
}
function parse(text, ours) {
  if (text == null || !String(text).trim()) return null;
  const D = FORMAT.read(String(text), FORMAT.marked ? context(ours) : undefined);
  if (!D) return { other: true };
  if (D.newer) return D;
  if (!mine(D) && !(ours && D.partial)) D.other = true;
  return D;
}

// the other files in the folder: [{name, text()}]
async function files(dir) {
  const out = [];
  if (!dir.values) return out;
  for await (const e of dir.values())
    if (e.kind === 'file') out.push({ name: e.name, text: () => FC.read(dir, e.name).then((f) => (f ? f.text : '')) });
  return out;
}
// at the first meeting with a folder: a file of this page that stands there under another name (the page was moved, or has a new title)
async function found(dir) {
  const out = [];
  for (const f of await files(dir)) {
    if (!f.name.endsWith(cfg.suffix)) continue;
    const D = parse(await f.text());
    if (D && !D.other && !D.newer) out.push(f.name);
  }
  return out;
}
