// where.js - where the file stands: its sub-folder, or where the reader has put it

// where the file stands: the page's sub-folder, or the folder inside the chosen one where it was found (st.dir: the names on the way there)
async function home() {
  if (st.dir && place.dir())
    try {
      let d = place.dir();
      for (const n of st.dir) d = await d.getDirectoryHandle(n);
      return d;
    } catch (e) {
      if (FC.kindOf(e) !== 'missing') throw e;
      st.dir = undefined; // it was moved or renamed: looked for again
    }
  return place.sub(cfg.sub, true);
}
// the files of this page anywhere in the chosen folder, the one written last first: [{dir, name, saved}]. skip: a sub-folder that is left out
const search = (skip) =>
  window.FolderSearch.files(place.dir(), {
    suffix: cfg.suffix,
    skip: skip,
    read: (text) => {
      const D = parse(text);
      return D && !D.other && !D.newer ? { saved: D.saved || 0 } : null;
    },
  }).then((list) => list.sort((a, b) => b.saved - a.saved));
function leftAlone(list, name) {
  const path = (x) => x.dir.concat(x.name).join('/');
  const names = list.map(path).join();
  if (!list.length || told['~files'] === names) return;
  told['~files'] = names;
  PC.notify(
    T('This page goes on with {file}. Other files of it in this folder are left as they are: {list}', {
      file: (st.dir || [cfg.sub]).concat(name).join('/'),
      list: list.slice(0, 3).map(path).join(', ') + (list.length > 3 ? ', …' : ''),
    }),
    { stay: true, lang: lang() }
  );
}
async function ownFile(dir) {
  if (st.file && st.folder && st.folder !== place.name()) {
    Object.assign(st, { file: undefined, dir: undefined, base: {}, known: {}, old: undefined }); // another folder
    seenNow();
  }
  let others = [];
  if (!st.file && !cfg.shared) {
    others = await found(dir);
    if (others.length && !others.includes(usual())) st.file = others[0];
    // not in the page's sub-folder: where the reader has put it. One in the sub-folder counts before any other, the others are left alone
    const away = await search(cfg.sub);
    if (!others.length && away.length) {
      Object.assign(st, { file: away[0].name, dir: away[0].dir });
      dir = await home();
      away.shift();
    }
    if (others.length || st.dir) leftAlone(away, st.file || others[0]);
  } else if (!cfg.shared && st.saved && Object.keys(st.base).length && !(await FC.read(dir, st.file))) {
    // the file is not where it was: renamed or moved, when one as late as the last one this page knew stands there (an earlier one is a copy the reader
    // keeps). One in the same folder counts before any other
    const at = (x) => x.dir.join('/');
    const was = (st.dir || [cfg.sub]).join('/');
    const late = (await search()).filter((x) => x.saved >= st.saved);
    const moved = late.find((x) => at(x) === was) || late[0];
    if (moved) {
      Object.assign(st, { file: moved.name, dir: at(moved) === cfg.sub ? undefined : moved.dir });
      dir = await home();
      leftAlone(
        late.filter((x) => x !== moved),
        moved.name
      );
    }
  }
  const plains = {}; // the files that are no document at all, written by a person
  const name = await PC.ownName({
    name: usual(),
    now: fileName(),
    page: ID || PAGE,
    suffix: new RegExp(cfg.suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'),
    taken: async (n) => {
      const f = await FC.read(dir, n);
      const D = f && parse(f.text, n === st.file);
      if (D && D.other) plains[n] = !D.parts;
      return !!D && !!D.other;
    },
    renamed: (n, was) => {
      st.file = n;
      emit('renamed', { name: n, was: was, plain: !!plains[was] });
    },
  });
  st.file = name;
  st.folder = place.name();
  return { dir: dir, others: others.filter((n) => n !== name) };
}
