// notes-doc.js - the notes file of a page (notlar-modulu skill): the place notes (PageNotes) and the scratch pad (PageScratch) keep their
// text in the browser and, once a folder is chosen, in ONE Markdown file <folder>/notes/<page title>_my notes.md with a section each
// ("Sticky Notes", "Scratchpad") and a data block that brings them back. Before the first write into a folder, and whenever it changed
// since this page wrote it, the file there is read:
// notes of this page are merged by id (never overwritten), a file of another page with the same title makes this page use its own name.
// The file is read and written through the folder choice module (FolderChoice.inTurn, read, put: one after the other, also across open pages);
// a failed write says why (access, folder gone, other) and stays until it works again. One global: NotesDoc (one document per page path).
// Two browsers may write the file (two Macs with one folder): each note carries its version, and the file names the deleted notes with the
// version that was deleted (README.md section 6), so that no text is lost and no deleted note comes back.
// Needs PageCore, and klasor-secimi-modulu on the page for a folder. No network.
var NotesDoc =
  window.NotesDoc ||
  (function () {
    'use strict';
    var DOCS = {};
    var HEAD = '<!-- page-notes v',
      DATA = /^<!-- page-notes v(\d) ([\s\S]*?) -->/;
    // the data of a notes file: {page, sections: {id: data}} (a file of version 1 held only the place notes). The data block is the last one in
    // the file: a note may quote such a line itself (Gemini 32; in the data its "--" is written otherwise)
    function parse(text) {
      text = String(text || '');
      for (var i = text.lastIndexOf(HEAD); i >= 0; i = i ? text.lastIndexOf(HEAD, i - 1) : -1) {
        var m = text.slice(i).match(DATA);
        if (!m) continue;
        try {
          var o = JSON.parse(m[2].replace(/-\\u002d/g, '--'));
          if (!o || typeof o !== 'object') continue;
          var del = obj(o.deleted),
            seen = obj(o.deletedSeen),
            names = {};
          Object.keys(del).forEach(function (part) {
            names[part] = namesOf(del[part], seen[part]);
          });
          return { page: o.page, sections: m[1] === '1' ? { notes: o.notes || [] } : o.sections || {}, deleted: names };
        } catch (e) {}
      }
      return null;
    }
    // ---- what the browsers know of each other's changes: small functions of their own, for every part (and the folder document module to come).
    // v {browser: time of its last change} is a note's version, h the hash of its text, was the hash of the text it had before it got a version
    var KEEP = 365 * 864e5; // a deleted note's name is kept for a year: a browser that did not open the page for longer may bring the note back
    function obj(x) {
      return x && typeof x === 'object' && !Array.isArray(x) ? x : {};
    }
    function who(key) {
      // this browser's own name in the versions
      var k = key + '.browser',
        id = null;
      try {
        id = localStorage.getItem(k);
        if (!id) {
          id = Math.random().toString(36).slice(2, 8);
          localStorage.setItem(k, id);
        }
      } catch (e) {}
      return id || Math.random().toString(36).slice(2, 8);
    }
    // covers(a, b): a knows every change b has; join: both versions' changes; touch: changed now, by this browser
    function covers(a, b) {
      return Object.keys(b).every(function (k) {
        return (a[k] || 0) >= b[k];
      });
    }
    function join(a, b) {
      var v = Object.assign({}, a || {});
      Object.keys(b || {}).forEach(function (k) {
        v[k] = Math.max(v[k] || 0, +b[k] || 0);
      });
      return v;
    }
    function touch(n, me) {
      var v = join(n.v);
      v[me] = Math.max(Date.now(), (v[me] || 0) + 1);
      n.v = v;
    }
    // which of two different texts of one note is the later one: 'mine', 'theirs', or 'both' (changed apart from each other: both are kept)
    function later(n, f) {
      if (n.v && f.v) {
        var a = covers(n.v, f.v),
          b = covers(f.v, n.v);
        return a === b ? 'both' : a ? 'mine' : 'theirs';
      }
      return n.v && n.was === f.h ? 'mine' : f.v && f.was === n.h ? 'theirs' : 'both';
    }
    // the deletion g {at, v, h, w} knew the note n {v, h, at}: only then it holds for it. By the version; a note without one by its text; a name
    // with a time alone by the time
    function knew(g, n) {
      var same = g.h === n.h || (g.w != null && g.w === n.h);
      if (g.v && n.v) return covers(g.v, n.v) || (same && !covers(n.v, g.v));
      if (g.v || g.h) return same;
      var t = n.v
        ? Math.max.apply(
            null,
            Object.keys(n.v).map(function (k) {
              return n.v[k];
            })
          )
        : n.at;
      return t != null && t <= g.at;
    }
    // the names of deleted notes {id: time} with what the deletion knew {id: {v, h, w}} -> {id: {at, v, h, w}}: wrong values and old names left out
    function namesOf(del, seen) {
      var out = {},
        from = Date.now() - KEEP;
      del = obj(del);
      seen = obj(seen);
      Object.keys(del).forEach(function (id) {
        if (typeof del[id] !== 'number' || !(del[id] > from) || id === '__proto__') return;
        var s = obj(seen[id]),
          g = (out[id] = { at: del[id] });
        if (obj(s.v) === s.v) g.v = join(s.v);
        if (typeof s.h === 'string') g.h = s.h;
        if (typeof s.w === 'string') g.w = s.w;
      });
      return out;
    }
    function joinNames(a, b) {
      if (!a || !b) return a || b;
      var l = a.at > b.at ? a : b,
        o = l === a ? b : a,
        g = { at: l.at },
        h = l.h || o.h,
        w = l.w || o.w;
      if (a.v || b.v) g.v = join(a.v, b.v);
      if (h) g.h = h;
      if (w) g.w = w;
      return g;
    }
    // both texts of a note were kept: said once, with the names of the added ones
    function bothKept(names, l) {
      setTimeout(function () {
        PageCore.notify(
          PageCore.T(
            TEXT,
            'A note was changed here and in another browser or tab. Both texts are kept; the other one is now a note of its own: {names}',
            { names: names.join(', ') },
            l
          ),
          { stay: true, lang: l }
        );
      }, 0);
    }
    function hash(s) {
      var h = 5381;
      s = String(s);
      for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
      return h.toString(36) + '-' + s.length;
    }

    function of(cfg) {
      cfg = cfg || {};
      var page = cfg.page || PageCore.pagePath();
      var d = DOCS[page];
      if (d) {
        d.use(cfg);
        return d;
      }
      return (DOCS[page] = make(page, cfg));
    }

    function make(PAGE, cfg0) {
      // checked: the folder whose file was read; wrote: that file's text then, or since this page wrote it (its time is not enough: the other
      // browser may write before this one has looked at it); override: this session's own file name; gen: goes up at Clear…, a write begun
      // before it stops; foreign, foreignNames: the parts of the file no part of this page takes, and their deleted notes (kept in it)
      var cfgs = [cfg0],
        sections = [],
        chosen = null,
        last = null,
        state = 'none',
        error = '',
        writeT = 0,
        hooks = [],
        checked = null,
        override = null,
        wrote = null,
        gen = 0,
        foreign = {},
        foreignNames = {};
      var P = cfg0.key || 'notes',
        NAMEK = P + '@' + PAGE + '.notesFile',
        FKEY = cfg0.folderKey || 'notes:' + PAGE;
      var store = {
        get: function (k) {
          try {
            return localStorage.getItem(k);
          } catch (e) {
            return null;
          }
        },
        set: function (k, v) {
          try {
            localStorage.setItem(k, v);
            return true;
          } catch (e) {
            return false;
          }
        },
      };
      function opt(k) {
        for (var i = 0; i < cfgs.length; i++) if (cfgs[i][k] != null) return cfgs[i][k];
        return null;
      }
      function title() {
        return String(opt('title') || document.title || 'page')
          .replace(/[\\/:*?"<>|]+/g, '-')
          .replace(/\s+/g, ' ')
          .trim();
      }
      function fileName() {
        return override || opt('fileName') || store.get(NAMEK) || title() + '_my notes.md';
      }
      // the folder: the host's own, else the AI bridge's, else one chosen for the notes. The bridge gives no handle while its access is paused
      // (AI.folder()); its folder stays the one the notes go to, so nothing is written elsewhere meanwhile (Gemini 31)
      function hostFolder() {
        var f = opt('folder');
        return (typeof f === 'function' ? f() : null) || null;
      }
      function aiInfo() {
        var AI = opt('ai');
        if (!AI || !AI.folder || hostFolder()) return null;
        var f = AI.folder();
        return f && (f.state === 'paused' || (f.state === 'live' && f.handle)) ? f : null;
      }
      function folder() {
        var ai = null,
          h = hostFolder() || ((ai = aiInfo()) ? ai.handle || null : chosen);
        if (h && !window.FolderChoice) {
          console.error('NotesDoc: a folder needs the folder choice module (klasor-secimi-modulu) on the page');
          return null;
        }
        return h;
      }
      function emit() {
        hooks.slice().forEach(function (f) {
          try {
            f(state);
          } catch (e) {
            console.error(e);
          }
        });
      }
      function set(s, e) {
        state = s;
        error = e || '';
        emit();
      }
      function dateStr(t, l) {
        try {
          return new Date(t).toLocaleString(l || 'en', { dateStyle: 'medium', timeStyle: 'short' });
        } catch (e) {
          return new Date(t).toISOString();
        }
      }

      function markdown(l) {
        return pack(l).text;
      }
      function pack(l) {
        // -> {text, data: what each part has in it}
        var mt = function (s) {
          return PageCore.T(TEXT, s, null, l);
        };
        var L = [
          '# ' + mt('My notes') + ': ' + (opt('title') || document.title || ''),
          '',
          mt('Page') + ': ' + (PAGE.split('/').pop() || PAGE) + ' · ' + dateStr(Date.now(), l),
        ];
        var data = Object.assign({}, foreign),
          names = Object.assign({}, foreignNames),
          all = { page: PAGE, sections: data },
          del = {},
          seen = {};
        sections.forEach(function (s) {
          var body = s.md(l);
          data[s.id] = s.data();
          if (s.names) names[s.id] = s.names();
          if (!String(body || '').trim()) return;
          L.push('', '## ' + s.title(l), '', body.replace(/\s+$/, ''));
        });
        Object.keys(names).forEach(function (part) {
          Object.keys(names[part]).forEach(function (id) {
            var g = names[part][id];
            (del[part] = del[part] || {})[id] = g.at;
            if (g.v || g.h) (seen[part] = seen[part] || {})[id] = { v: g.v, h: g.h, w: g.w };
          });
        });
        if (Object.keys(del).length) all.deleted = del;
        if (Object.keys(seen).length) all.deletedSeen = seen;
        L.push('', '<!-- page-notes v2 ' + JSON.stringify(all).replace(/--/g, '-\\u002d') + ' -->', '');
        return { text: L.join('\n'), data: data };
      }
      // the file in the folder: null (none, or an empty one), else its data, raw: true when it is no notes file; any other reading error rejects
      function fileIn(h, name) {
        return h.getDirectoryHandle('notes').then(
          function (d) {
            return FolderChoice.read(d, name);
          },
          function (e) {
            if (FolderChoice.kindOf(e) === 'missing') return null;
            throw e;
          }
        );
      }
      function readFrom(h, name) {
        return fileIn(h, name).then(function (f) {
          return !f || !f.text.trim()
            ? null
            : Object.assign(parse(f.text) || { page: null, sections: {}, deleted: {}, raw: true }, { text: f.text });
        });
      }
      // the file in a folder before the first write there: this page's notes merged in; another page's file, or a file that is not a notes
      // file (written by hand, no data block): this page takes a name of its own beside it (the page core's ownName), never writes over it
      // (Codex 4, Gemini 2). The new name lives in this session too (a fixed name, or a storage that cannot be written, looped for ever); a
      // shared file (the folder's scratch pad) is merged whatever page wrote it
      function check(h, g) {
        // -> the file's data (null: none)
        var got = null;
        return PageCore.ownName({
          name: opt('fileName') || title() + '_my notes.md',
          now: fileName(),
          page: PAGE,
          suffix: /(_my notes)?\.md$/,
          taken: function (name) {
            return readFrom(h, name).then(function (o) {
              got = o;
              return !!o && (o.raw || (!opt('shared') && !!o.page && o.page !== PAGE));
            });
          },
          renamed: function (name, was) {
            override = name;
            if (!opt('fileName')) store.set(NAMEK, name);
            if (got.raw)
              PageCore.notify(
                PageCore.T(
                  TEXT,
                  '{name} in the folder is not a notes file of a page; the notes are saved as {other}.',
                  { name: was, other: name },
                  lang()
                ),
                { stay: true, lang: lang() }
              );
          },
        }).then(function () {
          if (g !== gen) return null;
          checked = h;
          wrote = got ? got.text : null;
          foreign = {};
          foreignNames = {};
          if (got) merge(got.sections || {}, false, got.deleted);
          return got;
        });
      }
      function merge(secs, load, names) {
        // names: the file's deleted notes; load: Load Notes from File…, the reader's own wish: a deleted note comes back
        names = names || {};
        var res = { added: 0, skipped: 0 },
          mine = {};
        sections.forEach(function (s) {
          mine[s.id] = 1;
          if ((secs[s.id] || names[s.id]) && s.merge) {
            var r = s.merge(secs[s.id], !!load, names[s.id]) || {};
            res.added += r.added || 0;
            res.skipped += r.skipped || 0;
          }
        });
        if (!load) {
          Object.keys(secs).forEach(function (id) {
            if (!mine[id]) foreign[id] = secs[id];
          });
          Object.keys(names).forEach(function (id) {
            if (!mine[id]) foreignNames[id] = names[id];
          });
        }
        return res;
      }
      // one write or reading after the other, across open pages too
      function inTurn(job) {
        return FolderChoice.inTurn('page-notes:' + fileName(), job);
      }
      function failed(e) {
        set(FolderChoice.kindOf(e), (e && e.message) || String(e));
        return false;
      }
      function write() {
        clearTimeout(writeT);
        writeT = 0;
        var h = folder(),
          g = gen;
        if (!h) {
          if (aiInfo()) emit();
          else if (state !== 'paused' && state !== 'missing' && state !== 'failed') set('none');
          return Promise.resolve(false);
        }
        last = h;
        // the file is read again when it changed since this page last wrote it (another browser, a person, an AI): its notes merged first,
        // never written over (Claude M12). The text is made at the moment of writing; a Clear… meanwhile stops the write
        return inTurn(function () {
          return (
            checked !== h
              ? Promise.resolve(true)
              : fileIn(h, fileName()).then(function (f) {
                  return !!f && f.text !== wrote;
                })
          )
            .then(function (again) {
              return again ? check(h, g) : null;
            })
            .then(function () {
              return h.getDirectoryHandle('notes', { create: true });
            })
            .then(function (d) {
              if (g !== gen) return false;
              var p = pack(lang());
              return FolderChoice.put(d, fileName(), p.text).then(function () {
                wrote = p.text;
                sections.forEach(function (s) {
                  if (s.wrote) s.wrote(p.data[s.id]);
                });
                set('live');
                return true;
              });
            })
            .catch(failed);
        });
      }
      // a folder that can be used again (restored, the AI bridge's opened or resumed): its file is read and merged; what is only here is written
      function sync(h) {
        var g = gen;
        last = h;
        return inTurn(function () {
          return check(h, g)
            .then(function (got) {
              if (g !== gen) return false;
              set('live');
              return more(got);
            })
            .catch(failed);
        }).then(function (m) {
          return m ? write() : false;
        });
      }
      function more(got) {
        // is there something here that the file does not have?
        return sections.some(function (s) {
          var there = got && got.sections[s.id],
            named = (got && got.deleted[s.id]) || {};
          if (
            got &&
            s.names &&
            Object.keys(s.names()).some(function (id) {
              return !named[id];
            })
          )
            return true;
          return there ? JSON.stringify(s.data()) !== JSON.stringify(there) : !!s.md(lang()).trim();
        });
      }
      // the AI bridge's folder changed (chosen, paused, resumed, left; AI.onFolder): the notes follow at once (Gemini 31)
      var held = false; // the AI bridge's folder was paused: what was written since goes into the file when it goes on
      function follow() {
        var a = opt('active');
        if (a && !a()) return Promise.resolve();
        var f = aiInfo(),
          h = folder();
        if (!f) {
          if (last && last !== hostFolder() && last !== chosen) {
            last = null;
            checked = null;
            set('none');
          }
          return Promise.resolve();
        }
        if (f.state === 'paused' || !h) {
          held = true;
          emit();
          return Promise.resolve();
        }
        if (h === checked && state === 'live' && !held) return Promise.resolve();
        held = false;
        return sync(h);
      }
      function lang() {
        var l = opt('lang');
        return typeof l === 'function' ? PageCore.norm(l()) : l ? PageCore.norm(l) : PageCore.lang();
      }
      function schedule() {
        clearTimeout(writeT);
        writeT = setTimeout(write, 400);
      }
      // leaving the page: a write still waiting starts at once
      function flush() {
        if (writeT) write();
      }
      addEventListener('pagehide', flush);
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) flush();
      });

      function choose() {
        if (!window.FolderChoice) return Promise.resolve(null);
        var mt = function (s, v) {
          return PageCore.T(TEXT, s, v, lang());
        };
        return FolderChoice.choose({
          key: FKEY,
          ongoing: true,
          title: function () {
            return mt('Where should the notes be kept?');
          },
          file: 'notes/' + fileName(),
          lang: lang,
        }).then(function (pl) {
          if (!pl) return null;
          if (pl.kind !== 'folder') {
            // one copy now: the page cannot write into Downloads by itself, so the notes go on being kept in the browser
            FolderChoice.write(pl, fileName(), markdown(lang()));
            if (!folder()) set('none');
            PageCore.notify(
              mt('Saved in Downloads as {name}. Later notes are kept in this browser only, until you save again.', {
                name: fileName(),
              }),
              { lang: lang() }
            );
            return null;
          }
          chosen = pl.handle;
          checked = null;
          return write().then(function (ok) {
            if (ok) PageCore.notify(mt('Notes saved in {name}', { name: pl.name + '/notes' }), { lang: lang() });
            return pl;
          });
        });
      }
      function resume() {
        var AI = opt('ai'),
          ai = aiInfo();
        if (ai && ai.state === 'paused' && AI.resume)
          return Promise.resolve(AI.resume())
            .then(function () {
              return write();
            })
            .catch(function () {}); // the AI bridge's folder: its own Resume
        var h = last || folder();
        if (!h || !h.requestPermission) return choose();
        return h
          .requestPermission({ mode: 'readwrite' })
          .then(function (s) {
            if (s === 'granted') return write();
          })
          .catch(function () {});
      }
      // a folder chosen before (kept by the folder choice module): used again when the browser still allows it; its file is read and merged. The
      // AI bridge says first whether the notes go into its folder
      function restore() {
        var AI = opt('ai');
        return Promise.all([window.FolderChoice && FolderChoice.db ? FolderChoice.db.get(FKEY) : null, AI && AI.ready])
          .then(function (r) {
            var h = r[0];
            if (h) chosen = h;
            if (!h || hostFolder() || aiInfo()) return follow();
            last = h;
            return (h.queryPermission ? h.queryPermission({ mode: 'readwrite' }) : Promise.resolve('granted')).then(
              function (s) {
                if (s !== 'granted') {
                  set('paused');
                  return;
                }
                return sync(h);
              }
            );
          })
          .catch(function () {});
      }
      // Load Notes from File…: a notes file the reader picks (any browser, a file in Downloads too): its notes added, those already here skipped
      function load(file) {
        return file.text().then(function (t) {
          var o = parse(t);
          if (!o) return { added: 0, skipped: 0, none: true };
          var r = merge(o.sections || {}, true);
          schedule();
          return r;
        });
      }
      // after Clear This File's Browser Data…: a write still waiting or under way is given up, the file in the folder is read and merged again
      // before the next one (it is not browser data)
      function recheck() {
        clearTimeout(writeT);
        writeT = 0;
        gen++;
        checked = null;
        foreign = {};
        foreignNames = {};
      }
      if (PageCore.onClear && !cfg0.shared) PageCore.onClear(recheck);
      function listen(c) {
        if (c.ai && c.ai.onFolder) c.ai.onFolder(follow);
      }
      listen(cfg0);
      var api = {
        page: PAGE,
        use: function (c) {
          if (cfgs.indexOf(c) < 0) {
            cfgs.push(c);
            listen(c);
          }
          return api;
        },
        section: function (s) {
          if (foreign[s.id] || foreignNames[s.id]) {
            var f = foreign[s.id],
              fn = foreignNames[s.id];
            delete foreign[s.id];
            delete foreignNames[s.id];
            if (s.merge)
              setTimeout(function () {
                s.merge(f, false, fn);
              }, 0);
          }
          sections = sections.filter(function (x) {
            return x.id !== s.id;
          });
          sections.push(s);
          sections.sort(function (a, b) {
            return (a.order || 0) - (b.order || 0);
          });
          return api;
        },
        recheck: recheck,
        markdown: function (l) {
          return markdown(l || lang());
        },
        fileName: fileName,
        title: title,
        folder: folder,
        schedule: schedule,
        write: write,
        flush: flush,
        choose: choose,
        resume: resume,
        restore: restore,
        load: load,
        parse: parse,
        state: function () {
          var ai = aiInfo();
          return ai && ai.state === 'paused' ? 'paused' : state;
        },
        error: function () {
          return error;
        },
        folderName: function () {
          var ai = aiInfo(),
            h = last || folder();
          return ai ? ai.name || (ai.handle || {}).name || '' : h ? h.name : '';
        },
        onState: function (f) {
          hooks.push(f);
          return api;
        },
        lang: lang,
        parts: {},
      };
      return api;
    }
    var TEXT = []; // the module's strings (page-notes-text.json, pushed by head())
    // the trash can of a button that deletes data (ui-template §10.2: never an unboxed "×"; ÖNERİ-530), drawn like the other icons
    var TRASH = '<path d="M2.5 4.5h11M6.3 4.5V2.8h3.4v1.7M4 4.5l.7 8.7h6.6l.7-8.7M6.7 6.8v4.4M9.3 6.8v4.4"/>';
    return {
      of: of,
      parse: parse,
      hash: hash,
      version: {
        who: who,
        covers: covers,
        join: join,
        touch: touch,
        later: later,
        knew: knew,
        names: namesOf,
        joinNames: joinNames,
        bothKept: bothKept,
      },
      TEXT: TEXT,
      TRASH: TRASH,
    };
  })();
