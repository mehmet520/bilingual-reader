// notes-file.js - where the notes of a page are kept beside the browser (notlar-modulu skill): the page's notes file <folder>/notes/<page title>_my
// notes.md with a section each for the Sticky Notes (PageNotes) and the Scratchpad (PageScratch), and the file of the Scratchpad every page of a folder
// shares (<folder>/notes/_folder notes.md). Each is a document of klasordeki-belge-modulu (when it is read and written, what
// becomes of a note changed or deleted in another browser); the two parts are parts of the page's document. What both parts need besides: the line that
// says where the notes are, with its buttons, Load Notes from File… and the window Saving and Backup…. One global: NotesFile; needs PageCore,
// FolderChoice, FolderDocument, PageBackup and SavedFiles (head() brings them). No network.
var NotesFile = (function () {
  'use strict';
  const PC = window.PageCore;
  const DM = window.DocumentMerge;
  const V = DM.version;
  const MK = window.DocumentText;
  const TEXT = []; // the strings of the whole module (page-notes-text.json, pushed by head())
  // the trash can of a button that deletes data (ui-template §10.2: never an unboxed "×"; ÖNERİ-530), drawn like the other icons
  const TRASH = '<path d="M2.5 4.5h11M6.3 4.5V2.8h3.4v1.7M4 4.5l.7 8.7h6.6l.7-8.7M6.7 6.8v4.4M9.3 6.8v4.4"/>';
  const PAGES = new Map(); // one per tool and page, whichever part comes first

  function of(cfg) {
    const k = (cfg.key || 'notes') + '@' + (cfg.page || PC.pagePath());
    if (!PAGES.has(k)) PAGES.set(k, make());
    return PAGES.get(k).use(cfg);
  }

  function make() {
    const cfg = {};
    let P;
    let PAGE;
    let FOLDER;
    let page = null;
    let shared = null;
    let backup = null;
    let windows = null;
    const mt = (s, v, l) => PC.T(TEXT, s, v, l || api.doc().lang());

    // the folder: the tool's (o.folder, an object of FolderChoice.folder), else the AI bridge's, else one of the notes alone. A page whose AI bridge has no
    // folder yet goes on with the one an earlier version kept for the notes alone
    function place(key, earlier) {
      if (cfg.folder) return cfg.folder;
      if (cfg.ai && cfg.ai.place) return earlier ? cfg.ai.place.use({ earlier: [key] }) : cfg.ai.place;
      return window.FolderChoice.folder({
        key: key,
        subfolders: ['notes'],
        lang: cfg.lang,
        title: () => mt('Where should the notes be kept?'),
      });
    }
    function make1(o) {
      const d = window.FolderDocument.of(
        Object.assign({ key: P, sub: 'notes', format: 'page-notes', lang: cfg.lang }, o, {
          heading: (l) => {
            const name = typeof o.title === 'function' ? o.title() : o.title;
            return (
              '# ' +
              mt('My notes', null, l) +
              ': ' +
              (name || document.title || '') +
              '\n\n' +
              mt('Page', null, l) +
              ': ' +
              (o.page.split('/').pop() || o.page) +
              ' · ' +
              new Date().toLocaleString(l, { dateStyle: 'medium', timeStyle: 'short' })
            );
          },
        })
      );
      d.on('renamed', (i) => {
        if (i.plain)
          PC.notify(
            mt('{name} in the folder is not a notes file of a page; the notes are saved as {other}.', {
              name: i.was,
              other: i.name,
            }),
            { stay: true, lang: d.lang() }
          );
      });
      return d;
    }

    // what an earlier version kept in the browser: the file's own name, the deleted notes {name: {at, v, h, w}}. The document takes it once; it stays where it
    // is, for a page of that version in the same browser
    function adopt(d, part, gone) {
      const K = P + '@' + PAGE + '.notesFile';
      let file = null;
      try {
        file = d === page ? localStorage.getItem(K) : null;
      } catch (e) {
        file = null;
      }
      const known = {};
      Object.keys(gone || {}).forEach((u) => {
        const g = gone[u];
        if (g && (g.v || g.h) && !g.draft) known[u] = { at: g.at, v: g.v, h: g.h, w: g.w };
      });
      if (!file && !Object.keys(known).length) return true;
      return d.adopt({ file: file || undefined, known: { [part]: known } });
    }

    // ---- Saving and Backup…: the tool's window (o.files, with all the files of its page), else one for the notes alone
    function open() {
      if (cfg.files) return cfg.files.open();
      const docs = [page, shared].filter(Boolean);
      if (!windows || windows.n !== docs.length) {
        backup = window.PageBackup.create({
          key: P,
          page: PAGE,
          documents: docs,
          settings: cfg.settings,
          lang: cfg.lang,
        });
        windows = { n: docs.length, w: window.SavedFiles.create({ documents: docs, backup: backup }) };
      }
      return windows.w.open();
    }

    // ---- where the notes are: a sentence and the buttons that help, for the list and the Scratchpad (c: the class of its buttons)
    function line(d, c, everyPage) {
      const s = d.state();
      const name = d.folder.name();
      const b = (what, label, tip) =>
        ' <button type="button" class="' +
        c +
        ' pc-hit" data-file="' +
        what +
        '"' +
        (tip ? ' title="' + PC.esc(tip) + '"' : '') +
        '>' +
        PC.esc(label) +
        '</button>';
      const text =
        s === 'live'
          ? mt('Saved in {name}', { name: name + '/' + d.path() })
          : s === 'paused'
            ? mt('Saving to {name} paused: the browser asks again for access.', { name: name })
            : s === 'missing'
              ? mt('The folder {name} is no longer there; the notes are kept in this browser.', { name: name })
              : s === 'failed'
                ? mt('The notes file could not be written ({why}); the notes are kept in this browser.', {
                    why: d.error() || '?',
                  })
                : everyPage
                  ? mt('Kept in this browser for every page in this folder.')
                  : mt('Kept in this browser only.');
      return (
        PC.esc(text) +
        (s === 'paused' ? b('resume', mt('Resume Saving…')) : s === 'failed' ? b('again', mt('Try Again')) : '') +
        b('files', mt('Saving and Backup…'), mt('Where your notes are kept as files, a backup and the way back'))
      );
    }
    // a click in such a line: true when it was one of its buttons
    function click(d, target) {
      const b = target.closest('[data-file]');
      if (!b) return false;
      if (b.dataset.file === 'resume') d.folder.resume();
      else if (b.dataset.file === 'again') d.sync();
      else open();
      return true;
    }

    // ---- Load Notes from File…: a notes file the reader picks, of any page or browser: its notes added, a note deleted here comes back, those here skipped
    async function load(file) {
      const D = page.read(await file.text());
      const r = { added: 0, skipped: 0 };
      if (!D || !D.parts) return Object.assign(r, { none: true });
      page.parts().forEach((p) => {
        if (!p.load || !D.parts[p.id]) return;
        const x = p.load(D.parts[p.id]);
        r.added += x.added.length;
        r.skipped += x.skipped;
        if (x.added.length) page.renew(p.id, x.added);
      });
      return r;
    }

    const api = {
      parts: {}, // what each part gives the other: scratch {addQuote, open}, toScratch(range)
      use: (o) => {
        Object.keys(o).forEach((k) => {
          if (o[k] != null && cfg[k] == null) cfg[k] = o[k];
        });
        if (!P) {
          P = cfg.key || 'notes';
          PAGE = cfg.page || PC.pagePath();
          FOLDER = PAGE.replace(/[^/]*$/, '');
        }
        return api;
      },
      // the page's notes file
      doc: () =>
        page ||
        (page = make1({
          name: 'notes',
          page: PAGE,
          id: cfg.id,
          title: cfg.title,
          suffix: '_my notes.md',
          fileName: cfg.fileName,
          folder: place('notes:' + PAGE, true),
        })),
      // the Scratchpad of every page in this folder: made when it is first shown. Its file is every page's, also after the folder moved
      folderDoc: () =>
        shared ||
        (shared = make1({
          name: 'folder-notes',
          page: FOLDER,
          shared: true,
          title: FOLDER.split('/').filter(Boolean).pop() || 'folder',
          suffix: '_folder notes.md',
          fileName: '_folder notes.md',
          folder: place('notes-folder:' + FOLDER),
        })),
      adopt: adopt,
      line: line,
      click: click,
      open: open,
      load: load,
    };
    return api;
  }

  // ---- a text changed by hand, in the form the page has: a formatter puts a \\ before a star or a line below; Markdown has two signs for bold and italic
  // and three for a list, the Scratchpad has one of each. Not inside `code`
  const unescape = (t) => t.replace(/\\([*_])/g, '$1');
  const markdown = (t) =>
    t
      .split(/(```[\s\S]*?```|`[^`\n]+`)/)
      .map((x, i) =>
        i % 2
          ? x
          : x
              .replace(/^(\s*)[+*](?=\s)/gm, '$1-')
              .replace(
                /(^|[^\p{L}\p{N}_\\])(__?)(?=[^\s_])(.+?)(?<=[^\s_])\2(?![\p{L}\p{N}_])/gmu,
                (m, a, s, y) => a + s.replace(/_/g, '*') + y + s.replace(/_/g, '*')
              )
              .replace(/\\_/g, '_')
      )
      .join('');

  // both texts of a note changed in two tabs were kept: said once, with the names of the added ones (from a file the document says it)
  function bothKept(names, l) {
    setTimeout(
      () =>
        PC.notify(
          PC.T(
            TEXT,
            'A note was changed here and in another tab. Both texts are kept; the other one is now a note of its own: {names}',
            { names: names.join(', ') },
            l
          ),
          { stay: true, lang: l }
        ),
      0
    );
  }

  // a note deleted in one tab and changed in the other: it stays, said with its name
  function stayed(text, names, l) {
    setTimeout(() => PC.notify(PC.T(TEXT, text, { names: names.join(', ') }, l), { stay: true, lang: l }), 0);
  }

  return {
    of: of,
    TEXT: TEXT,
    TRASH: TRASH,
    bothKept: bothKept,
    stayed: stayed,
    version: V,
    hash: DM.hash,
    unescape: unescape,
    markdown: markdown,
    textHash: (t) => DM.hash(MK.exact(t)),
  };
})();
