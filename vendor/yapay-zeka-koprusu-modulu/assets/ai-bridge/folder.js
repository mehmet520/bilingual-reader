// folder.js - the folder the page works in

// The folder (FolderChoice: the folder chosen before, this page's
// folder, Downloads, another folder). Each page has its own folder (template § 7); several pages may choose the same one.
var FC = window.FolderChoice,
  SUBS = ['ai', 'output'].concat(cfg.subfolders || []);
var key = cfg.folderKey || 'ai:' + pageInfo().file,
  OWED = 'deleted:' + pageInfo().file;
// the folder itself (chosen, paused, left) is the folder choice module's (FolderChoice.folder): every module of the page that writes into it shares it. A folder
// that is gone counts as live here, as before: the write that fails says so
var PL =
  FC && FC.folder
    ? FC.folder({
        key: key,
        subfolders: SUBS,
        lang: lang,
        page: cfg.folderPage,
        description: (cfg.folder || {}).description, // the same words when another module of the page opens the window
        kept: {
          key: SK + 'downloads:' + key,
          get: function () {
            return get('downloads:' + key, '') === '1';
          },
          set: function (on) {
            store.set('downloads:' + key, on ? '1' : null);
          },
        },
        inside: function (f) {
          note(T('“{f}” is a folder this page makes inside the chosen folder. Choose the folder above it.', { f: f }), [
            { label: T('Choose Folder…'), run: chooseFolder },
            { label: T('Not Now') },
          ]);
        },
      })
    : null;
var F = {
  get state() {
    var s = PL ? PL.state() : 'none';
    return s === 'missing' ? 'live' : s;
  },
  get dir() {
    return PL ? PL.dir() : null;
  },
};
var folderHooks = [];
function emit() {
  renderSettings();
  B.reload();
  if (cfg.onFolder) cfg.onFolder(B.folder());
  folderHooks.forEach(function (f) {
    try {
      f(B.folder());
    } catch (e) {
      console.error(e);
    }
  });
}
