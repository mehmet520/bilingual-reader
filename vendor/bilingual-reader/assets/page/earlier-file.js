// The file this one was made from. The app saves a file that is made again beside the old one under a name of its own, and what the reader made belongs to the file's path: at the
// first opening everything this browser keeps for the earlier file is copied here (PC.takeOver), a notice says so and has Undo; the earlier file keeps its own. From then on each file
// has its own; only the chosen folder's files are the same for both, as for every copy (page-id). buildinfo "previous": [{file: its name, at: [PC.pageHash of its path], langs: its languages}], the latest
// first, written by the app. Uses: storage.js (PAGE, FKP), modules.js calls goOnInFolder and sayTaken. Must stand before settings.js: the modules find the keys as their own.

const TOOK = 'reading-page@' + PAGE + '.tookFrom'; // the earlier file's name in the keys
// the files the reader wants empty: taken over and undone, or cleared with Clear This File's Browser Data…; opened again they take nothing
const EMPTY = 'reading-page.startsEmpty';
const startEmpty = () =>
  store.set(EMPTY, JSON.stringify([PAGE, ...savedList(EMPTY).filter((x) => x !== PAGE)].slice(0, 200)));
const TAKEN = (() => {
  let info = {};
  try {
    info = JSON.parse(byId('buildinfo').textContent) || {};
  } catch (e) {}
  // the files with this page's lasting id that were opened in this browser, the latest first: an earlier file that was renamed since is found by it
  const FILES = 'reading-page.files',
    id = info.page_id;
  let all = {};
  try {
    all = JSON.parse(store.get(FILES)) || {};
  } catch (e) {}
  const known = id && Array.isArray(all[id]) ? all[id].filter((x) => typeof x === 'string') : [],
    before = Array.isArray(info.previous) ? info.previous.filter((x) => x && typeof x.file === 'string') : [];
  let got = null;
  if (before.length && !savedList(EMPTY).includes(PAGE))
    got = PC.takeOver({
      // in a reader page a file has two forms: reader.html?f=<name> for the modules, reader.html<name> for this page's own keys
      page: WEBF ? [PAGE, PC.pagePath() + WEBF] : PAGE,
      from: (name) => {
        const opened = known.findIndex((x) => x === name || (WEBF && name === x.replace('?f=', '')));
        if (opened >= 0) return opened;
        const made = before.findIndex((x) => {
          if ([].concat(x.at || []).includes(PC.pageHash(name))) return true;
          const f = x.file.normalize('NFC');
          if (WEBF) return [PC.pagePath() + '?f=' + f, PC.pagePath() + f].includes(name);
          // opened through a web server its path is another one than on the Mac
          return location.protocol !== 'file:' && name === PC.pagePath().replace(/[^/]*$/, '') + f;
        });
        return made < 0 ? null : 100 + made;
      },
      write: (key) => (/(^|:)f:$/.test(key) ? FKP.slice(2, -1) : PAGE),
      leave: /\.(?:timer|backup|tookFrom)$/, // a timer that runs, the date of the last backup
      // the name under which a copy of the page writes into the chosen folder: two copies under one would each take the other's change for its own
      change: (key, text) => {
        if (!/\.doc\.[\w-]+$/.test(key)) return text;
        try {
          const d = JSON.parse(text);
          delete d.me;
          return JSON.stringify(d);
        } catch (e) {
          return text;
        }
      },
    });
  if (got && got.page) store.set(TOOK, got.page);
  if (before.length) RESET.push((file) => file && startEmpty());
  if (id && known[0] !== PAGE) {
    all[id] = [PAGE, ...known.filter((x) => x !== PAGE)].slice(0, 8);
    store.set(FILES, JSON.stringify(all));
  }
  return got;
})();
// the folder chosen in the earlier file goes on here
function goOnInFolder() {
  const from = store.get(TOOK);
  if (from && AI.place && AI.place.key.includes(PAGE))
    AI.place.use({ earlier: [AI.place.key.replace(PAGE, () => from)] });
}
function sayTaken() {
  if (!TAKEN) return;
  const file = (TAKEN.page || '').split(/\/|\?f=/).pop();
  if (TAKEN.full)
    return void note(
      T("What you made in the earlier file could not be taken over: this browser's storage is full."),
      true
    );
  PC.notify(T('Your notes, marks and reading place were taken over from the earlier file: {file}', { file }), {
    lang: UIL,
    undo: () => {
      SET.clearPage(); // and startEmpty
      note(T('This file starts empty. What you made is still in the earlier file: {file}', { file }));
    },
  });
}
