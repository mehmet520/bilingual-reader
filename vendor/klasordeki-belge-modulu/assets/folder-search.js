// folder-search.js - files of a page looked for in a whole folder the reader chose (klasordeki-belge-modulu): he may keep them wherever he likes in it
//   FolderSearch.files(folder, {suffix, skip, read(text)}) -> Promise of [{dir: [names on the way], name, …what read() gave}]
//   folder: a directory handle; suffix: the end of the file names; skip: a folder ('notes') whose own files are left out, or none; read: null for a file that is not wanted
// Hidden folders and node_modules are left out, eight levels and 50,000 entries are the limit. Measured with Edge: 2,000 files in 110 folders 0.1 s, 20,000
// files in 1,010 folders 1.1 s. One global: FolderSearch; needs FolderChoice (its reading of a file)
var FolderSearch = (function () {
  'use strict';
  const DEPTH = 8;
  const MOST = 50000;

  async function files(folder, o) {
    const out = [];
    let n = 0;
    async function look(dir, path) {
      const below = [];
      try {
        for await (const e of dir.values ? dir.values() : []) {
          if (++n > MOST) return;
          if (e.kind === 'directory') {
            if (path.length < DEPTH && !/^\.|^node_modules$/.test(e.name)) below.push(e);
          } else if (path.join('/') !== o.skip && e.name.endsWith(o.suffix)) {
            const f = await window.FolderChoice.read(dir, e.name);
            const found = f && o.read(f.text);
            if (found) out.push(Object.assign({ dir: path, name: e.name }, found));
          }
        }
      } catch (e) {
        if (!path.length) throw e; // one folder that cannot be read does not end the search
      }
      await Promise.all(below.map((d) => look(d, path.concat(d.name))));
    }
    if (folder) await look(folder, []);
    return out;
  }

  return { files };
})();
