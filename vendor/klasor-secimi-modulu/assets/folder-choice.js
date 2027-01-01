// folder-choice.js - where a page saves a file it makes (klasor-secimi-modulu skill): one list with the folder chosen before for this
// purpose, the page's own folder, Downloads and another folder. A folder is picked with the browser's own window (File System
// Access: showDirectoryPicker) and the reader allows the access there; a browser without it (Safari, Firefox) saves into Downloads.
// The chosen folder is kept per purpose (IndexedDB), so the next save offers it first. The texts and the window's behaviour (its name,
// Esc, focus back, an outside click closes it like Cancel) are the page core's (sayfa-cekirdegi, PageCore). One global: FolderChoice;
// needs PageCore (its head() brings it). No network. README.md of the skill: API and embedding; the pattern: arayuz-tasarimi ui-template.md ("Kaydetme yeri").
var FolderChoice = (function () {
  'use strict';
  var VERSION = '1.13.0';
  var TEXT = []; // [[en, tr, de]] (folder-choice-text.json, set by the host or by head())
  var PC = window.PageCore,
    N = 0;
  function langOf(o) {
    var l = o && o.lang;
    return (typeof l === 'function' ? l() : l) || PC.lang();
  }
  function tr(o) {
    // the host's translator, else the module's table in the language asked for or the page's
    if (o && o.t) return o.t;
    return function (s, v) {
      return PC.T(TEXT, s, v, langOf(o));
    };
  }
  var picker = function () {
    return typeof window.showDirectoryPicker === 'function';
  };

  // the folders chosen before, per purpose (a directory handle can only be kept in IndexedDB). Every way a transaction can end settles the
  // promise: a full storage ends it with abort alone, and the window waited for ever (Gemini 35)
  var db = {
    open: function () {
      return new Promise(function (ok, no) {
        var r = indexedDB.open('folder-choice', 1);
        r.onupgradeneeded = function () {
          r.result.createObjectStore('folders');
        };
        r.onsuccess = function () {
          ok(r.result);
        };
        r.onerror = r.onblocked = function () {
          no(r.error || new Error('blocked'));
        };
      });
    },
    run: function (mode, f) {
      return db.open().then(function (d) {
        return new Promise(function (ok, no) {
          var t = d.transaction('folders', mode),
            q = f(t.objectStore('folders'));
          t.oncomplete = function () {
            ok(q.result);
          };
          t.onerror = t.onabort = function () {
            no(t.error || new Error('aborted'));
          };
        }).finally(function () {
          d.close();
        });
      });
    },
    get: function (k) {
      return db
        .run('readonly', function (s) {
          return s.get(k);
        })
        .then(
          function (v) {
            return v || null;
          },
          function () {
            return null;
          }
        );
    },
    set: function (k, v) {
      return db
        .run('readwrite', function (s) {
          return s.put(v, k);
        })
        .then(
          function () {
            return true;
          },
          function () {
            return false;
          }
        );
    }, // false: not kept, the folder is good for this visit only
  };

  // The page's own folder and file, from its address (file:///…/Folder/page.html)
  function pageOf() {
    var p = PC.pagePath(),
      parts = p.split('/');
    return { file: parts.pop() || '', folder: parts.pop() || '' };
  }

  function allowed(h) {
    if (!h || !h.queryPermission) return Promise.resolve(!!h);
    return h
      .queryPermission({ mode: 'readwrite' })
      .then(function (s) {
        return s === 'granted'
          ? true
          : h.requestPermission({ mode: 'readwrite' }).then(function (r) {
              return r === 'granted';
            });
      })
      .catch(function () {
        return false;
      });
  }

  // choose(o) -> Promise of {kind: 'folder', handle, name} | {kind: 'downloads'} | null (cancelled).
  // o: {key: the purpose ("cards:<page>", "ai"), title: the question, description: what the page keeps there (a line under the
  // question; both a text or a function of nothing), file: the file's name (shown), lang (a language or a function) | t, page: {folder, file}, ongoing: true: the place where the page keeps writing its files (a
  // question to the AI, notes), not one file saved now: a page cannot write into Downloads by itself, and the choice says so}
  // The display language changes while the window is open: its texts are written again in place (the choice, the focus and the promise stay). With a fixed language, or
  // a title or description given as a text, it keeps the language it was opened in, whole
  function choose(o) {
    o = o || {};
    // without a purpose of its own, the page's address: file:// pages share one browser storage, and a folder chosen on another page is
    // never offered here (ui-template §7; Gemini 36)
    var T = tr(o),
      key = o.key || 'folder@' + PC.pagePath(),
      pg = o.page || pageOf();
    return (picker() ? FolderChoice.db.get(key) : Promise.resolve(null)).then(function (prev) {
      return new Promise(function (done) {
        var opts = [];
        if (prev)
          opts.push({
            id: 'prev',
            text: function () {
              return [
                T('The folder chosen before: {name}', { name: prev.name }),
                T('Saves there again; the browser may ask to allow the access once more.'),
              ];
            },
          });
        if (picker())
          opts.push({
            id: 'page',
            text: function () {
              return [
                // a page at the top of a disk or a server has no folder name
                pg.folder ? T("This page's folder: {name}", { name: pg.folder }) : T("This page's folder"),
                T('Choose this folder in the next window and allow the access.'),
              ];
            },
          });
        opts.push({
          id: 'downloads',
          text: function () {
            return [
              T('Downloads'),
              o.ongoing
                ? T(
                    'The page cannot write there by itself: a file goes into Downloads only when you save it with a button.'
                  )
                : T('The browser saves the file into your Downloads folder.'),
            ];
          },
        });
        if (picker())
          opts.push({
            id: 'other',
            note: true,
            text: function () {
              return [
                T('Another folder…'),
                T('Choose any folder in the next window and allow the access.'),
                T(
                  'Downloads itself cannot be chosen there (Chrome and Edge do not allow it): choose “Downloads” above, or a folder inside it.'
                ),
              ];
            },
          });
        var d = document.createElement('dialog'),
          hid = 'fc-h-' + ++N;
        d.className = 'fc';
        d.setAttribute('aria-labelledby', hid); // named by its question (Codex 25)
        d.innerHTML =
          '<form method="dialog"><h2 class="fc-h" id="' +
          hid +
          '"></h2><p class="fc-d" id="' +
          hid +
          '-d"></p><p class="fc-f"></p><div class="fc-l" role="radiogroup" aria-labelledby="' +
          hid +
          '"></div>' +
          (picker() ? '' : '<p class="fc-n"></p>') +
          '<p class="fc-e" role="alert" hidden></p>' +
          '<div class="fc-b"><button type="button" class="fc-c pc-hit"></button><button type="submit" class="fc-ok pc-hit" value="ok"></button></div></form>';
        var q = function (s) {
            return d.querySelector(s);
          },
          own = function (v) {
            return typeof v === 'function' ? v() : v || '';
          },
          list = q('.fc-l'),
          wrong = null;
        if (o.description) d.setAttribute('aria-describedby', hid + '-d'); // read with the window's name
        opts.forEach(function (x, i) {
          var l = document.createElement('label');
          l.className = 'fc-o';
          l.innerHTML =
            '<input type="radio" name="fc"><span><span class="fc-t"></span><span class="fc-s"></span>' +
            (x.note ? '<span class="fc-s fc-s2"></span>' : '') +
            '</span>';
          l.querySelector('input').value = x.id;
          l.querySelector('input').checked = i === 0;
          list.appendChild(l);
        });
        var err = function (m) {
          wrong = m;
          var e = q('.fc-e'),
            t = own(m);
          if (e.textContent !== t) e.textContent = t;
          e.hidden = !t;
        }; // m: a text or a function of nothing
        // every text of the window, at its opening and when the display language changes
        function words() {
          q('.fc-h').textContent = own(o.title) || T('Where to save?');
          q('.fc-d').textContent = own(o.description);
          q('.fc-d').hidden = !o.description;
          q('.fc-f').textContent = o.file ? T('File: {name}', { name: o.file }) : '';
          q('.fc-f').hidden = !o.file;
          if (q('.fc-n')) q('.fc-n').textContent = T('This browser can save only into Downloads.');
          list.querySelectorAll('.fc-o').forEach(function (l, i) {
            var t = opts[i].text();
            l.querySelectorAll('.fc-t,.fc-s').forEach(function (e, k) {
              e.textContent = t[k];
            });
          });
          q('.fc-c').textContent = T('Cancel');
          // the page's own place is chosen, nothing is saved yet
          q('.fc-ok').textContent = T(o.ongoing ? 'Choose' : 'Save');
          q('.fc-c').title = T(
            o.ongoing ? 'Closes this window without changing the folder' : 'Closes this window without saving'
          );
          q('.fc-ok').title = o.ongoing
            ? T('Uses the chosen place for this page')
            : T('Saves the file into the chosen place');
          err(wrong);
        }
        words();
        var fixed = typeof o.lang === 'string' || typeof o.title === 'string' || typeof o.description === 'string',
          off = fixed ? null : PC.onLang(words);
        var ended = false,
          end = function (v) {
            if (ended) return;
            ended = true;
            if (off) off();
            d.close();
            d.remove();
            done(v);
          };
        d.querySelector('.fc-c').addEventListener('click', function () {
          end(null);
        });
        d.addEventListener('cancel', function (e) {
          e.preventDefault();
          end(null);
        });
        // a window that only offers choices closes on an outside click like Cancel (template § 10.8, the page core: the press must start AND
        // end outside its box)
        PC.wireDialog(d, {
          kind: 'choice',
          onCancel: function () {
            end(null);
          },
        });
        d.querySelector('form').addEventListener('submit', function (e) {
          e.preventDefault();
          err('');
          var id = (list.querySelector('input:checked') || {}).value;
          if (id === 'downloads') return end({ kind: 'downloads' });
          if (id === 'prev')
            return allowed(prev).then(function (ok) {
              ok
                ? end({ kind: 'folder', handle: prev, name: prev.name })
                : err(function () {
                    return T('The access to {name} was not allowed. Choose it again with “Another folder…”.', {
                      name: prev.name,
                    });
                  });
            });
          FolderChoice.pick({
            id: ('fc-' + key).replace(/[^\w-]/g, '-').slice(0, 32),
            mode: 'readwrite',
            startIn: prev || 'documents',
          })
            .then(function (h) {
              if (!h) return;
              var check =
                id === 'page' && pg.file
                  ? h.getFileHandle(pg.file).then(
                      function () {
                        return true;
                      },
                      function () {
                        return false;
                      }
                    )
                  : Promise.resolve(true);
              return check
                .then(function (here) {
                  // not the page's folder: asked in the page core's dialog (not the browser's confirm(); Gemini 42)
                  return (
                    here ||
                    new Promise(function (ok) {
                      PC.dialog({
                        title: T("{name} has no {file}: it is not this page's folder. Save there anyway?", {
                          name: h.name,
                          file: pg.file,
                        }),
                        lang: langOf(o),
                        buttons: [
                          ['cancel', T('Cancel')],
                          ['save', T('Save')],
                        ],
                        onClose: function (v) {
                          ok(v === 'save');
                        },
                      });
                    })
                  );
                })
                .then(function (go) {
                  if (!go) return;
                  return FolderChoice.db.set(key, h).then(function () {
                    end({ kind: 'folder', handle: h, name: h.name });
                  });
                });
            })
            .catch(function (x) {
              if (!x || x.name !== 'AbortError') err(String((x && x.message) || x));
            });
        });
        document.body.appendChild(d);
        d.showModal();
      });
    });
  }

  // write(target, name, text, {append, keep}) -> Promise of {where: 'folder' | 'downloads', name, folder}; name: the file written. Into a folder:
  // appended to the file when append is true (made when missing); keep: a file of that name stays and the new one is numbered ("copy (1).html");
  // else the file is replaced (a page writing its own file again). Into Downloads: a new file (the browser numbers a second one)
  // Writes to one file go one after the other (inTurn): two appends never read the same old text (Gemini 29)
  // the first free name in the folder: name, "name (1)", "name (2)" before the extension, as a browser numbers downloads
  function freeName(h, name, i) {
    var dot = name.lastIndexOf('.'),
      n = !i ? name : dot > 0 ? name.slice(0, dot) + ' (' + i + ')' + name.slice(dot) : name + ' (' + i + ')';
    return h
      .getFileHandle(n)
      .then(
        function () {
          return true;
        },
        function (e) {
          if (e && e.name === 'NotFoundError') return false;
          if (e && e.name === 'TypeMismatchError') return true;
          throw e;
        }
      )
      .then(function (taken) {
        return taken ? freeName(h, name, (i || 0) + 1) : n;
      });
  }
  function write(t, name, text, o) {
    o = o || {};
    if (!t) return Promise.reject(new Error('no place chosen'));
    if (t.kind === 'downloads') {
      return Promise.resolve(
        FolderChoice.download(name, new Blob([text], { type: o.type || 'text/markdown;charset=utf-8' }))
      ).then(function () {
        return { where: 'downloads', name: name };
      });
    }
    return inTurn(turnOf(t.handle, name), function () {
      return (o.keep && !o.append ? freeName(t.handle, name) : Promise.resolve(name)).then(function (n) {
        return (o.append ? read(t.handle, n) : Promise.resolve(null))
          .then(function (f) {
            return put(t.handle, n, (f ? f.text : '') + text);
          })
          .then(function () {
            return { where: 'folder', name: n, folder: t.name };
          });
      });
    });
  }

  // ---- a file a page keeps in a folder and writes again and again (notes, questions, answers): the steps every module shares
  // inTurn(name, job) -> the job's promise: jobs of one name run one after the other, in this page (a queue) and across the open pages of the
  // browser (the Web Locks API; without it, or where it refuses, the queue alone). A job never asks for its own name again
  var queues = {};
  function inTurn(name, job) {
    var run = function () {
      var begun = false,
        go = function () {
          begun = true;
          return job();
        },
        p;
      if (!navigator.locks) return go();
      try {
        p = navigator.locks.request(name, go);
      } catch (e) {
        return go();
      }
      return p.catch(function (e) {
        if (begun) throw e;
        return go();
      });
    };
    var p = (queues[name] || Promise.resolve()).then(run, run);
    queues[name] = p.catch(function () {});
    return p;
  }
  // the name of the turn for one file, for everything that writes it: from the folder itself, never from a name a caller shows for it
  function turnOf(dir, name) {
    return 'folder-choice:' + dir.name + '/' + name;
  }
  // read(dir, name) -> {text, modified}, or null when there is no such file; any other error rejects (a file that cannot be read is not an empty one)
  function read(dir, name) {
    return dir
      .getFileHandle(name)
      .then(function (fh) {
        return fh.getFile();
      })
      .then(function (f) {
        return f.text().then(function (t) {
          return { text: t, modified: f.lastModified };
        });
      })
      .catch(function (e) {
        if (kindOf(e) === 'missing') return null;
        throw e;
      });
  }
  // put(dir, name, text) -> {modified}: the whole file written; a write that fails gives up its temporary file, the old one stays as it was
  function put(dir, name, text) {
    return dir.getFileHandle(name, { create: true }).then(function (fh) {
      return fh
        .createWritable()
        .then(function (w) {
          return w
            .write(text)
            .then(function () {
              return w.close();
            })
            .catch(function (e) {
              return Promise.resolve()
                .then(function () {
                  return w.abort && w.abort();
                })
                .catch(function () {})
                .then(function () {
                  throw e;
                });
            });
        })
        .then(function () {
          return fh.getFile().then(
            function (f) {
              return { modified: f.lastModified };
            },
            function () {
              return { modified: 0 };
            }
          );
        });
    });
  }
  // why the browser refused: 'paused' (the access has to be allowed again), 'missing' (the folder or file is gone) or 'failed'
  function kindOf(e) {
    var n = (e && e.name) || '';
    return /NotAllowed|Security/.test(n) ? 'paused' : /NotFound/.test(n) ? 'missing' : 'failed';
  }
  // update(dir, name, change, {lock}) -> Promise of {written, text, modified}: the file read, changed and written as one step no other open page gets into.
  // change(old) -> the new text (or a promise of it) from the text there now, null when there is no file; null or the same text: nothing is
  // written. A file that cannot be read is never written over, a failed write leaves the old one; both reject with the browser's error (kindOf)
  function update(dir, name, change, o) {
    return inTurn((o && o.lock) || turnOf(dir, name), function () {
      return read(dir, name).then(function (f) {
        return Promise.resolve(change(f ? f.text : null)).then(function (t) {
          if (t == null || (f && t === f.text))
            return { written: false, text: f ? f.text : null, modified: f ? f.modified : 0 };
          return put(dir, name, t).then(function (r) {
            return { written: true, text: t, modified: r.modified };
          });
        });
      });
    });
  }

  function download(name, blob) {
    return window.PageCore.download(name, blob);
  } // the core's helper (ÖNERİ-523)

  // save(o, text) = choose(o), then write(the place, o.file, text, o); a file of that name in the folder stays (keep) unless o.append or o.replace
  function save(o, text) {
    return choose(o).then(function (t) {
      return t ? write(t, o.file, text, Object.assign({}, o, { keep: !o.replace })) : null;
    });
  }

  return {
    choose: choose,
    write: write,
    save: save,
    supported: picker,
    page: pageOf,
    update: update,
    read: read,
    put: put,
    inTurn: inTurn,
    kindOf: kindOf,
    TEXT: TEXT,
    db: db,
    pick: function (o) {
      return window.showDirectoryPicker(o);
    },
    download: download,
    VERSION: VERSION,
    version: VERSION,
  };
})();
