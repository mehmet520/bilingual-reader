// notes-doc.js - the notes file of a page (notlar-modulu skill): the place notes (PageNotes) and the scratch pad (PageScratch) keep their
// text in the browser and, once a folder is chosen, in ONE Markdown file <folder>/notes/<page title>_my notes.md with a section each
// ("Sticky Notes", "Scratchpad") and a data block that brings them back. Before the first write into a folder, and whenever it changed
// since this page wrote it, the file there is read:
// notes of this page are merged by id (never overwritten), a file of another page with the same title makes this page use its own name.
// Writes go one after the other (a queue here, the Web Locks API across open pages); a failed write says why (access, folder gone,
// other) and stays until it works again. One global: NotesDoc (one document per page path). Needs PageCore. No network.
var NotesDoc = window.NotesDoc || (function () {
  'use strict';
  var DOCS = {};
  var DATA = /<!-- page-notes v(\d) ([\s\S]*?) -->/;
  function hash(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36).slice(0, 4); }
  function kindOf(e) { var n = e && e.name || ''; return /NotAllowed|Security/.test(n) ? 'paused' : /NotFound/.test(n) ? 'missing' : 'failed'; }
  // the data of a notes file: {page, sections: {id: data}} (a file of version 1 held only the place notes)
  function parse(text) {
    var m = String(text || '').match(DATA); if (!m) return null;
    try {
      var o = JSON.parse(m[2].replace(/-\\u002d/g, '--'));
      if (m[1] === '1') return {page: o.page, sections: {notes: o.notes || []}};
      return {page: o.page, sections: o.sections || {}};
    } catch (e) { return null; }
  }

  function of(cfg) {
    cfg = cfg || {};
    var page = cfg.page || (PageCore.safeDecode || decodeURIComponent)(location.pathname || '');
    var d = DOCS[page]; if (d) { d.use(cfg); return d; }
    return (DOCS[page] = make(page, cfg));
  }

  function make(PAGE, cfg0) {
    var cfgs = [cfg0], sections = [], chosen = null, last = null, state = 'none', error = '', writeT = 0, chain = Promise.resolve(), hooks = [], checked = null, override = null, wroteAt = 0;   // checked: the folder whose file was read; override: this session's own file name
    var P = cfg0.key || 'notes', NAMEK = P + '@' + PAGE + '.notesFile', FKEY = cfg0.folderKey || 'notes:' + PAGE;
    var store = {get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
      set: function (k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }};
    function opt(k) { for (var i = 0; i < cfgs.length; i++) if (cfgs[i][k] != null) return cfgs[i][k]; return null; }
    function title() { return String(opt('title') || document.title || 'page').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim(); }
    function fileName() { return override || opt('fileName') || store.get(NAMEK) || title() + '_my notes.md'; }
    // the AI bridge's folder, also while its access is paused: the notes then say "paused" and offer Resume Saving… (Gemini 30)
    function aiInfo() { var AI = opt('ai'); if (!AI || !AI.folder) return null; var f = AI.folder(); return f && f.handle && (f.state === 'live' || f.state === 'paused') ? f : null; }
    function aiFolder() { var f = aiInfo(); return f ? f.handle : null; }
    function folder() { var f = opt('folder'); return (typeof f === 'function' ? f() : null) || aiFolder() || chosen; }
    function emit() { hooks.slice().forEach(function (f) { try { f(state); } catch (e) { console.error(e); } }); }
    function set(s, e) { state = s; error = e || ''; emit(); }
    function dateStr(t, l) { try { return new Date(t).toLocaleString(l || 'en', {dateStyle: 'medium', timeStyle: 'short'}); } catch (e) { return new Date(t).toISOString(); } }

    function markdown(l) {
      var mt = function (s) { return PageCore.T(TEXT, s, null, l); };
      var L = ['# ' + mt('My notes') + ': ' + (opt('title') || document.title || ''), '', mt('Page') + ': ' + (PAGE.split('/').pop() || PAGE) + ' · ' + dateStr(Date.now(), l)];
      var data = {};
      sections.forEach(function (s) {
        var body = s.md(l); data[s.id] = s.data();
        if (!String(body || '').trim()) return;
        L.push('', '## ' + s.title(l), '', body.replace(/\s+$/, ''));
      });
      L.push('', '<!-- page-notes v2 ' + JSON.stringify({page: PAGE, sections: data}).replace(/--/g, '-\\u002d') + ' -->', '');
      return L.join('\n');
    }
    function readFrom(h, name) {
      return h.getDirectoryHandle('notes').then(function (d) { return d.getFileHandle(name || fileName()); }).then(function (f) { return f.getFile(); }).then(function (f) { return f.text(); })
        .then(function (t) { return !String(t).trim() ? null : parse(t) || {page: null, sections: {}, raw: true}; }, function (e) { if (kindOf(e) === 'missing') return null; throw e; });   // an empty file is no file
    }
    // the file in a folder before the first write there: this page's notes merged in; another page's file, or a file that is not a notes
    // file (written by hand, no data block): this page takes a name of its own beside it, never writes over it (Codex 4, Gemini 2). The
    // new name is tried at most three times and lives in this session (a fixed name, or a storage that cannot be written, looped for
    // ever); a shared file (the folder's scratch pad) is merged whatever page wrote it
    function check(h, n) {
      n = n || 0;
      return readFrom(h).then(function (o) {
        if (!o) return;
        if (o.raw || (!opt('shared') && o.page && o.page !== PAGE)) {
          if (n >= 3) throw new Error('no free name for the notes file');
          var was = fileName(), base = opt('fileName') || title() + '_my notes.md', tag = ' (' + hash(PAGE) + (n ? '-' + (n + 1) : '') + ')';
          override = /\.md$/.test(base) ? base.replace(/(_my notes)?\.md$/, function (m) { return tag + m; }) : base + tag;
          if (!opt('fileName')) store.set(NAMEK, override);
          if (o.raw) PageCore.notify(PageCore.T(TEXT, '{name} in the folder is not a notes file of a page; the notes are saved as {other}.', {name: was, other: override}, lang()), {stay: true, lang: lang()});
          return check(h, n + 1);
        }
        merge(o.sections || {});
      });
    }
    function merge(secs) {
      var res = {added: 0, skipped: 0};
      sections.forEach(function (s) { if (secs[s.id] && s.merge) { var r = s.merge(secs[s.id]) || {}; res.added += r.added || 0; res.skipped += r.skipped || 0; } });
      return res;
    }
    function write1(text) {
      var h = folder(); if (!h) { if (state !== 'paused' && state !== 'missing' && state !== 'failed') set('none'); return Promise.resolve(false); }
      last = h;
      // the file is read again when it changed since this page last wrote it (another browser, a person, an AI): its notes merged first,
      // never written over (Claude M12)
      var stale = function () {
        if (checked !== h) return Promise.resolve(true);
        return h.getDirectoryHandle('notes').then(function (d) { return d.getFileHandle(fileName()); }).then(function (f) { return f.getFile(); })
          .then(function (f) { return f.lastModified !== wroteAt; }, function () { return false; });
      };
      var fh = null;
      var job = function () {
        return stale().then(function (again) { return again ? check(h).then(function () { checked = h; text = markdown(lang()); }) : null; })
          .then(function () { return h.getDirectoryHandle('notes', {create: true}); })
          .then(function (d) { return d.getFileHandle(fileName(), {create: true}); })
          .then(function (f) { fh = f; return f.createWritable(); })
          .then(function (w) { return w.write(text).then(function () { return w.close(); }); })
          .then(function () { return fh.getFile().then(function (f) { wroteAt = f.lastModified; }, function () {}); })
          .then(function () { set('live'); return true; }, function (e) { set(kindOf(e), (e && e.message) || String(e)); return false; });
      };
      var run = function () { return navigator.locks ? navigator.locks.request('page-notes:' + fileName(), job) : job(); };
      var p = chain.then(run, run); chain = p.catch(function () {}); return p;
    }
    function lang() { var l = opt('lang'); return typeof l === 'function' ? PageCore.norm(l()) : l ? PageCore.norm(l) : PageCore.lang(); }
    function write() { clearTimeout(writeT); writeT = 0; return write1(markdown(lang())); }
    function schedule() { clearTimeout(writeT); writeT = setTimeout(write, 400); }
    // leaving the page: a write still waiting starts at once
    function flush() { if (writeT) write(); }
    addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', function () { if (document.hidden) flush(); });

    function choose() {
      if (!window.FolderChoice) return Promise.resolve(null);
      var mt = function (s, v) { return PageCore.T(TEXT, s, v, lang()); };
      return FolderChoice.choose({key: FKEY, title: mt('Where should the notes be kept?'), file: 'notes/' + fileName(), lang: lang()}).then(function (pl) {
        if (!pl || pl.kind !== 'folder') { if (pl && pl.kind === 'downloads') FolderChoice.write(pl, fileName(), markdown(lang())); return null; }
        chosen = pl.handle; checked = null;
        return write().then(function (ok) { if (ok) PageCore.notify(mt('Notes saved in {name}', {name: pl.name + '/notes'}), {lang: lang()}); return pl; });
      });
    }
    function resume() {
      var AI = opt('ai'), ai = aiInfo();
      if (ai && ai.state === 'paused' && AI.resume) return Promise.resolve(AI.resume()).then(function () { return write(); }).catch(function () {});   // the AI bridge's folder: its own Resume
      var h = last || folder() || chosen; if (!h || !h.requestPermission) return choose();
      return h.requestPermission({mode: 'readwrite'}).then(function (s) { if (s === 'granted') return write(); }).catch(function () {});
    }
    // a folder chosen before (kept by the folder choice module): used again when the browser still allows it; its file is read and merged
    function restore() {
      if (!window.FolderChoice || !FolderChoice.db) return Promise.resolve();
      return FolderChoice.db.get(FKEY).then(function (h) {
        if (!h) return; chosen = h; last = h;
        var q = h.queryPermission ? h.queryPermission({mode: 'readwrite'}) : Promise.resolve('granted');
        return q.then(function (s) {
          if (s !== 'granted') { set('paused'); return; }
          return check(h).then(function () { checked = h; set('live'); }, function (e) { set(kindOf(e), e && e.message); });
        });
      }).catch(function () {});
    }
    // Load Notes from File…: a notes file the reader picks (any browser, a file in Downloads too): its notes added, those already here skipped
    function load(file) {
      return file.text().then(function (t) {
        var o = parse(t); if (!o) return {added: 0, skipped: 0, none: true};
        var r = merge(o.sections || {}); schedule(); return r;
      });
    }
    var api = {
      page: PAGE, use: function (c) { if (cfgs.indexOf(c) < 0) cfgs.push(c); return api; },
      section: function (s) { sections = sections.filter(function (x) { return x.id !== s.id; }); sections.push(s); sections.sort(function (a, b) { return (a.order || 0) - (b.order || 0); }); return api; },
      // after Clear This File's Browser Data…: the file in the folder is read and merged again before the next write (it is not browser data)
      recheck: function () { checked = null; },
      markdown: function (l) { return markdown(l || lang()); }, fileName: fileName, title: title, folder: folder, schedule: schedule, write: write, flush: flush,
      choose: choose, resume: resume, restore: restore, load: load, parse: parse,
      state: function () { if (state === 'none') { var ai = aiInfo(); if (ai && ai.state === 'paused') return 'paused'; } return state; },
      error: function () { return error; }, folderName: function () { var h = last || folder(); return h ? h.name : ''; },
      onState: function (f) { hooks.push(f); return api; }, lang: lang, parts: {}
    };
    return api;
  }
  var TEXT = [];                           // the module's strings (page-notes-text.json, pushed by head())
  // the trash can of a button that deletes data (ui-template §10.2: never an unboxed "×"; ÖNERİ-530), drawn like the other icons
  var TRASH = '<path d="M2.5 4.5h11M6.3 4.5V2.8h3.4v1.7M4 4.5l.7 8.7h6.6l.7-8.7M6.7 6.8v4.4M9.3 6.8v4.4"/>';
  return {of: of, parse: parse, TEXT: TEXT, TRASH: TRASH};
})();
