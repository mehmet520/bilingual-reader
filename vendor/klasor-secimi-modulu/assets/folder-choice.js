// folder-choice.js - where a page saves a file it makes (klasor-secimi-modulu skill): one list with the folder chosen before for this
// purpose, the page's own folder, Downloads and another folder. A folder is picked with the browser's own window (File System
// Access: showDirectoryPicker) and the reader allows the access there; a browser without it (Safari, Firefox) saves into Downloads.
// The chosen folder is kept per purpose (IndexedDB), so the next save offers it first. The texts and the window's behaviour (its name,
// Esc, focus back, an outside click closes it like Cancel) are the page core's (sayfa-cekirdegi, PageCore). One global: FolderChoice;
// needs PageCore (its head() brings it). No network. README.md of the skill: API and embedding; the pattern: arayuz-tasarimi ui-template.md ("Kaydetme yeri").
var FolderChoice = (function () {
  'use strict';
  var VERSION = '1.7.0';
  var TEXT = [];                         // [[en, tr, de]] (folder-choice-text.json, set by the host or by head())
  var PC = window.PageCore, N = 0;
  function tr(o) {   // the host's translator, else the module's table in the language asked for or the page's
    if (o && o.t) return o.t;
    return function (s, v) { return PC.T(TEXT, s, v, (o && o.lang) || PC.lang()); };
  }
  var picker = function () { return typeof window.showDirectoryPicker === 'function'; };

  // the folders chosen before, per purpose (a directory handle can only be kept in IndexedDB)
  var db = {
    open: function () {
      return new Promise(function (ok, no) {
        var r = indexedDB.open('folder-choice', 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('folders'); };
        r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); };
      });
    },
    get: function (k) {
      return db.open().then(function (d) { return new Promise(function (ok) {
        var q = d.transaction('folders').objectStore('folders').get(k); q.onsuccess = function () { ok(q.result || null); }; q.onerror = function () { ok(null); };
      }); }).catch(function () { return null; });
    },
    set: function (k, v) {
      return db.open().then(function (d) { return new Promise(function (ok) {
        var t = d.transaction('folders', 'readwrite'); t.objectStore('folders').put(v, k); t.oncomplete = ok; t.onerror = ok;
      }); }).catch(function () {});
    }
  };

  // The page's own folder and file, from its address (file:///…/Folder/page.html)
  function pageOf() {
    var p = PC.pagePath(), parts = p.split('/');
    return {file: parts.pop() || '', folder: parts.pop() || ''};
  }

  function allowed(h) {
    if (!h || !h.queryPermission) return Promise.resolve(!!h);
    return h.queryPermission({mode: 'readwrite'}).then(function (s) {
      return s === 'granted' ? true : h.requestPermission({mode: 'readwrite'}).then(function (r) { return r === 'granted'; });
    }).catch(function () { return false; });
  }

  // choose(o) -> Promise of {kind: 'folder', handle, name} | {kind: 'downloads'} | null (cancelled).
  // o: {key: the purpose ("cards:<page>", "ai"), title: the question, description: what the page keeps there (a line under the
  // question), file: the file's name (shown), lang | t, page: {folder, file}, ongoing: true: the place where the page keeps writing its files (a
  // question to the AI, notes), not one file saved now: a page cannot write into Downloads by itself, and the choice says so}
  function choose(o) {
    o = o || {};
    // without a purpose of its own, the page's address: file:// pages share one browser storage, and a folder chosen on another page is
    // never offered here (ui-template §7; Gemini 36)
    var T = tr(o), key = o.key || 'folder@' + PC.pagePath(), pg = o.page || pageOf();
    return (picker() ? FolderChoice.db.get(key) : Promise.resolve(null)).then(function (prev) {
      return new Promise(function (done) {
        var opts = [];
        if (prev) opts.push({id: 'prev', label: T('The folder chosen before: {name}', {name: prev.name}), hint: T('Saves there again; the browser may ask to allow the access once more.')});
        if (picker()) opts.push({id: 'page', label: T("This page's folder: {name}", {name: pg.folder || '…'}), hint: T('Choose this folder in the next window and allow the access.')});
        opts.push({id: 'downloads', label: T('Downloads'), hint: o.ongoing ? T('The page cannot write there by itself: a file goes into Downloads only when you save it with a button.') : T('The browser saves the file into your Downloads folder.')});
        if (picker()) opts.push({id: 'other', label: T('Another folder…'), hint: T('Choose any folder in the next window and allow the access.'),
          note: T('Downloads itself cannot be chosen there (Chrome and Edge do not allow it): choose “Downloads” above, or a folder inside it.')});
        var d = document.createElement('dialog'), hid = 'fc-h-' + (++N); d.className = 'fc'; d.setAttribute('aria-labelledby', hid);   // named by its question (Codex 25)
        d.innerHTML = '<form method="dialog"><h2 class="fc-h" id="' + hid + '"></h2><p class="fc-d" id="' + hid + '-d"></p><p class="fc-f"></p><div class="fc-l" role="radiogroup" aria-labelledby="' + hid + '"></div>' +
          (picker() ? '' : '<p class="fc-n"></p>') + '<p class="fc-e" role="alert" hidden></p>' +
          '<div class="fc-b"><button type="button" class="fc-c"></button><button type="submit" class="fc-ok" value="ok"></button></div></form>';
        d.querySelector('.fc-h').textContent = o.title || T('Where to save?');
        var ds = d.querySelector('.fc-d'); ds.textContent = o.description || ''; ds.hidden = !o.description;
        if (o.description) d.setAttribute('aria-describedby', hid + '-d');   // read with the window's name
        var fl = d.querySelector('.fc-f'); fl.textContent = o.file ? T('File: {name}', {name: o.file}) : ''; fl.hidden = !o.file;
        if (!picker()) d.querySelector('.fc-n').textContent = T('This browser can save only into Downloads.');
        var list = d.querySelector('.fc-l');
        opts.forEach(function (x, i) {
          var l = document.createElement('label'); l.className = 'fc-o';
          l.innerHTML = '<input type="radio" name="fc"><span><span class="fc-t"></span><span class="fc-s"></span>' + (x.note ? '<span class="fc-s fc-s2"></span>' : '') + '</span>';
          l.querySelector('input').value = x.id; l.querySelector('input').checked = i === 0;
          l.querySelector('.fc-t').textContent = x.label; l.querySelector('.fc-s').textContent = x.hint; if (x.note) l.querySelector('.fc-s2').textContent = x.note;
          list.appendChild(l);
        });
        d.querySelector('.fc-c').textContent = T('Cancel'); d.querySelector('.fc-ok').textContent = T('Save');
        d.querySelector('.fc-c').title = T('Closes this window without saving');
        d.querySelector('.fc-ok').title = o.ongoing ? T('Uses the chosen place for this page') : T('Saves the file into the chosen place');
        var err = function (m) { var e = d.querySelector('.fc-e'); e.textContent = m; e.hidden = !m; };
        var ended = false, end = function (v) { if (ended) return; ended = true; d.close(); d.remove(); done(v); };
        d.querySelector('.fc-c').addEventListener('click', function () { end(null); });
        d.addEventListener('cancel', function (e) { e.preventDefault(); end(null); });
        // a window that only offers choices closes on an outside click like Cancel (template § 10.8, the page core: the press must start AND
        // end outside its box)
        PC.wireDialog(d, {kind: 'choice', onCancel: function () { end(null); }});
        d.querySelector('form').addEventListener('submit', function (e) {
          e.preventDefault(); err('');
          var id = (list.querySelector('input:checked') || {}).value;
          if (id === 'downloads') return end({kind: 'downloads'});
          if (id === 'prev') return allowed(prev).then(function (ok) { ok ? end({kind: 'folder', handle: prev, name: prev.name}) : err(T('The access to {name} was not allowed. Choose it again with "Another folder…".', {name: prev.name})); });
          FolderChoice.pick({id: ('fc-' + key).replace(/[^\w-]/g, '-').slice(0, 32), mode: 'readwrite', startIn: prev || 'documents'}).then(function (h) {
            if (!h) return;
            var check = id === 'page' && pg.file ? h.getFileHandle(pg.file).then(function () { return true; }, function () { return false; }) : Promise.resolve(true);
            return check.then(function (here) {   // not the page's folder: asked in the page core's dialog (not the browser's confirm(); Gemini 42)
              return here || new Promise(function (ok) {
                PC.dialog({title: T('{name} has no {file}: it is not this page\'s folder. Save there anyway?', {name: h.name, file: pg.file}), lang: o.lang,
                  buttons: [['cancel', T('Cancel')], ['save', T('Save')]], onClose: function (v) { ok(v === 'save'); }});
              });
            }).then(function (go) {
              if (!go) return;
              return FolderChoice.db.set(key, h).then(function () { end({kind: 'folder', handle: h, name: h.name}); });
            });
          }).catch(function (x) { if (!x || x.name !== 'AbortError') err(String((x && x.message) || x)); });
        });
        document.body.appendChild(d); d.showModal();
      });
    });
  }

  // write(target, name, text, {append, keep}) -> Promise of {where: 'folder' | 'downloads', name, folder}; name: the file written. Into a folder:
  // appended to the file when append is true (made when missing); keep: a file of that name stays and the new one is numbered ("copy (1).html");
  // else the file is replaced (a page writing its own file again). Into Downloads: a new file (the browser numbers a second one)
  // Writes to one file go one after the other (a queue here, the Web Locks API across open pages): two appends never read the same old
  // text (Gemini 29); a write that fails gives up its temporary file (abort)
  var queues = {};
  // the first free name in the folder: name, "name (1)", "name (2)" before the extension, as a browser numbers downloads
  function freeName(h, name, i) {
    var dot = name.lastIndexOf('.'), n = !i ? name : dot > 0 ? name.slice(0, dot) + ' (' + i + ')' + name.slice(dot) : name + ' (' + i + ')';
    return h.getFileHandle(n).then(function () { return true; }, function (e) { if (e && e.name === 'NotFoundError') return false; if (e && e.name === 'TypeMismatchError') return true; throw e; })
      .then(function (taken) { return taken ? freeName(h, name, (i || 0) + 1) : n; });
  }
  function write(t, name, text, o) {
    o = o || {};
    if (!t) return Promise.reject(new Error('no place chosen'));
    if (t.kind === 'downloads') {
      FolderChoice.download(name, new Blob([text], {type: o.type || 'text/markdown;charset=utf-8'}));
      return Promise.resolve({where: 'downloads', name: name});
    }
    var job = function () { return (o.keep && !o.append ? freeName(t.handle, name) : Promise.resolve(name)).then(put); };
    var put = function (n) {
      return t.handle.getFileHandle(n, {create: true}).then(function (fh) {
        return (o.append ? fh.getFile().then(function (f) { return f.text(); }) : Promise.resolve('')).then(function (old) {
          return fh.createWritable().then(function (w) {
            return w.write(old + text).then(function () { return w.close(); }, function (e) { return Promise.resolve(w.abort && w.abort()).catch(function () {}).then(function () { throw e; }); });
          });
        });
      }).then(function () { return {where: 'folder', name: n, folder: t.name}; });
    };
    var k = (t.name || '') + '/' + name, run = function () { return navigator.locks ? navigator.locks.request('folder-choice:' + k, job) : job(); };
    var p = (queues[k] || Promise.resolve()).then(run, run); queues[k] = p.catch(function () {}); return p;
  }

  function download(name, blob) { window.PageCore.download(name, blob); }   // the core's helper (ÖNERİ-523)

  // save(o, text) = choose(o), then write(the place, o.file, text, o); a file of that name in the folder stays (keep) unless o.append or o.replace
  function save(o, text) {
    return choose(o).then(function (t) { return t ? write(t, o.file, text, Object.assign({}, o, {keep: !o.replace})) : null; });
  }

  return {choose: choose, write: write, save: save, supported: picker, page: pageOf, TEXT: TEXT,
    db: db, pick: function (o) { return window.showDirectoryPicker(o); }, download: download, VERSION: VERSION, version: VERSION};
})();
