// The file this one was made from, or this file under the name it had before. What the reader made belongs to the file's path, and the app saves a file that is made again beside the old
// one under a name of its own: at the first opening everything this browser keeps for the earlier file is copied here (PC.takeOver), a notice says so and has Undo; the earlier file keeps its own. From then on each file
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
    before = Array.isArray(info.previous) ? info.previous.filter((x) => x && typeof x.file === 'string') : [],
    empty = savedList(EMPTY),
    // what stood before a file the reader wanted empty does not come back under a new name either
    end = known.findIndex((x) => empty.includes(x)),
    opened = end < 0 ? known : known.slice(0, end + 1),
    made = end < 0 ? before : [];
  let got = null;
  if ((opened.length || made.length) && !empty.includes(PAGE))
    got = PC.takeOver({
      // in a reader page a file has two forms: reader.html?f=<name> for the modules, reader.html<name> for this page's own keys
      page: WEBF ? [PAGE, PC.pagePath() + WEBF] : PAGE,
      from: (name) => {
        const last = opened.findIndex((x) => x === name || (WEBF && name === x.replace('?f=', '')));
        if (last >= 0) return last;
        const from = made.findIndex((x) => {
          if ([].concat(x.at || []).includes(PC.pageHash(name))) return true;
          const f = x.file.normalize('NFC');
          if (WEBF) return [PC.pagePath() + '?f=' + f, PC.pagePath() + f].includes(name);
          // opened through a web server its path is another one than on the Mac
          return location.protocol !== 'file:' && name === PC.pagePath().replace(/[^/]*$/, '') + f;
        });
        return from < 0 ? null : 100 + from;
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
  if (id || before.length) RESET.push((file) => file && startEmpty());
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
// what the reader chose for this file, as the browser keeps it: its languages, palette, place read, folded texts …; not what is a part of the documents (saving.js) or a module's own notes of them
const choices = () =>
  Object.fromEntries(
    SET.pageKeys()
      .filter(
        (k) =>
          !/^taken:|[.](?:notes|notesFile|scratch|read|corrections|tookFrom|timer)$|[.]doc[.]|[:.](?:cards|wordEdits|readMarks|flags|flagh|edits)$|[.]unreadable\d?$/.test(
            k
          )
      )
      .map((k) => [k, store.get(k)])
  );
// Undo takes back what was taken over and is as it was then. What the reader has made, changed or chosen here since stands in no other file: it stays
function undoTaken(moment, chosen, shown, file) {
  const now = choices(),
    since = Object.keys(now).filter((k) => now[k] !== chosen[k]),
    { main, second } = TL.get(),
    stays = moment.around(() => SET.clearPage()); // and startEmpty
  since.forEach((k) => store.set(k, now[k]));
  if (since.includes(FK('palette'))) PAL.select(now[FK('palette')]);
  PC.stored();
  if (main !== shown.main || second !== shown.second) TL.set({ main, second });
  note(
    stays.length
      ? T(
          'What was taken over is no longer in this file; this browser still keeps it for the earlier file: {file}. What you made here since stays: {list}.',
          { file, list: stays.map((x) => x.what + ' (' + x.n + ')').join(', ') }
        )
      : T('This file starts empty. This browser still keeps what you made for the earlier file: {file}', { file })
  );
}
function sayTaken() {
  if (!TAKEN) return;
  const file = (TAKEN.page || '').split(/\/|\?f=/).pop();
  if (TAKEN.full)
    return void note(
      T("What you made in the earlier file could not be taken over: this browser's storage is full."),
      true
    );
  saving();
  // only the place read, or a choice: nothing to tell of
  if (!FolderDocument.documents().some((d) => d.parts().some((p) => Object.keys(p.units()).length))) return;
  const moment = savingMade.backup.moment(),
    chosen = choices(),
    shown = TL.get();
  PC.notify(T('Your notes, marks and reading place were taken over from the earlier file: {file}', { file }), {
    lang: UIL,
    undo: () => undoTaken(moment, chosen, shown, file),
  });
}
