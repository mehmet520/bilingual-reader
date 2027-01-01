// copies.js - copies under a dated name

const dated = (name) => {
  const d = new Date();
  const z = (n) => String(n).padStart(2, '0');
  const day =
    d.getFullYear() +
    '-' +
    z(d.getMonth() + 1) +
    '-' +
    z(d.getDate()) +
    ' ' +
    z(d.getHours()) +
    '-' +
    z(d.getMinutes());
  return name.slice(0, name.length - EXT.length) + ' ' + day + EXT;
};
async function copy(dir, name, text) {
  const start = name.slice(0, name.length - EXT.length) + ' ';
  for (const f of await files(dir))
    if (f.name.startsWith(start) && f.name !== name && (await f.text()) === text) return f.name;
  const r = await FC.write({ kind: 'folder', handle: dir, name: dir.name }, dated(name), text, { keep: true });
  return r.name;
}
// the file has exactly this text
const holds = async (dir, name, text) => ((await FC.read(dir, name)) || {}).text === text;
