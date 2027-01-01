// chosen-folder.js - the folder a page keeps writing into (klasor-secimi-modulu): chosen once in the window of folder-choice.js, used again at the next
// visit, paused when the browser asks for the access again, gone, left. Every module of the page that writes into this folder (the AI bridge, notes,
// answers) takes the same object, so they all go on, pause and leave together.
//   FolderChoice.folder({key, subfolders, title, description, lang, page, kept, inside, earlier}) -> the object of this key (one per page and key):
//   state()  'wait' (still looked for) | 'none' | 'live' | 'paused' | 'missing' (the folder is no longer there) | 'downloads' (the reader saves himself)
//   name(), dir() (the handle, also while paused), handle() (only while live), ready (a Promise), keys() (its storage keys)
//   sub(name, make)  a sub-folder's handle; an access that has ended or a folder that is gone changes the state
//   choose({title, description}), resume(), forget() -> Promises; trouble(error) -> true when the access has ended
//   on(fn(why, info)) -> off; why: 'restored' | 'chosen' (info.same: the folder used before) | 'downloads' | 'resumed' | 'paused' | 'missing' | 'back' | 'left'
// earlier: keys under which an earlier version of a module kept a folder of its own: used when this key has none, until the reader leaves the folder
// Needs PageCore and folder-choice.js
(function () {
  'use strict';
  const FC = window.FolderChoice;
  const PC = window.PageCore;
  if (FC.folder) return; // a second copy of the module on the page
  const ALL = new Map();
  const say = (x) => (typeof x === 'function' ? x() : x);

  FC.folder = function (o) {
    o = o || {};
    const key = o.key || 'folder@' + PC.pagePath();
    if (!ALL.has(key)) ALL.set(key, make(key));
    return ALL.get(key).use(o);
  };

  function make(key) {
    const cfg = { subfolders: [], earlier: [] };
    const DOWN = 'folder-choice.downloads:' + key; // the reader chose Downloads
    const LEFT = 'folder-choice.left:' + key; // the reader left the folder: one of an earlier key does not come back
    const hooks = [];
    let state = 'wait';
    let dir = null;
    const own = {
      get: () => {
        try {
          return localStorage.getItem(DOWN) === '1';
        } catch (e) {
          return false;
        }
      },
      set: (on) => {
        try {
          if (on) localStorage.setItem(DOWN, '1');
          else localStorage.removeItem(DOWN);
        } catch (e) {
          // this visit knows it all the same
        }
      },
    };
    const kept = () => cfg.kept || own; // where "Downloads" is remembered: a host's own place, or this one
    const T = (s, v) => PC.T(FC.TEXT, s, v, say(cfg.lang));
    function set(s, why, info) {
      state = s;
      hooks.slice().forEach((f) => {
        try {
          f(why, info || {});
        } catch (e) {
          console.error(e);
        }
      });
    }
    // what an error says about the folder: the access has to be allowed again, or the folder itself is gone
    function trouble(e, whole) {
      const k = FC.kindOf(e);
      if (k === 'paused' && state === 'live') set('paused', 'paused');
      if (k === 'missing' && whole && state === 'live') set('missing', 'missing');
      return k === 'paused';
    }

    const api = {
      key: key,
      use: (o) => {
        Object.keys(o).forEach((k) => {
          if (k === 'subfolders') cfg.subfolders = [...new Set(cfg.subfolders.concat(o.subfolders || []))];
          else if (k === 'earlier') cfg.earlier = [...new Set(cfg.earlier.concat(o.earlier || []))];
          else if (o[k] != null && cfg[k] == null) cfg[k] = o[k];
        });
        if (!api.ready) api.ready = restore();
        else if (o.earlier) api.ready = api.ready.then(() => (state === 'none' && !kept().get() ? restore('back') : 0)); // named after the first look
        return api;
      },
      state: () => state,
      name: () => (dir ? dir.name : ''),
      dir: () => dir,
      handle: () => (state === 'live' ? dir : null),
      subfolders: () => cfg.subfolders.slice(),
      keys: () => [(cfg.kept && cfg.kept.key) || DOWN],
      on: (f) => {
        hooks.push(f);
        return () => hooks.splice(hooks.indexOf(f), 1);
      },
      trouble: trouble,
      sub: async (name, create) => {
        if (!dir) throw new DOMException('no folder', 'NotFoundError');
        try {
          const d = await dir.getDirectoryHandle(name, { create: !!create });
          if (state === 'missing') set('live', 'back');
          return d;
        } catch (e) {
          trouble(e, !!create); // with create, only the folder above it can be missing
          throw e;
        }
      },
      choose: choose,
      resume: async () => {
        if (!dir) return choose();
        try {
          if (dir.requestPermission && (await dir.requestPermission({ mode: 'readwrite' })) !== 'granted') return false;
        } catch (e) {
          return false;
        }
        set('live', 'resumed');
        return true;
      },
      // the page no longer uses the folder; the files in it stay
      forget: async () => {
        kept().set(false);
        try {
          if (cfg.earlier.length) localStorage.setItem(LEFT, '1');
        } catch (e) {
          // a full storage: the folder of an earlier version may come back
        }
        dir = null;
        set('none', 'left');
        return (await FC.db.set(key, null)) !== false;
      },
    };

    async function restore(why) {
      await null; // the modules of the page register first
      const was = state;
      if (kept().get()) return set('downloads', 'restored');
      if (!FC.supported()) return set('none', 'restored');
      try {
        const h = (await FC.db.get(key)) || (await before());
        if (state !== was || dir) return; // chosen meanwhile
        if (!h) return why ? undefined : set('none', 'restored');
        dir = h;
        const p = h.queryPermission ? await h.queryPermission({ mode: 'readwrite' }) : 'granted';
        if (dir === h && state === was) set(p === 'granted' ? 'live' : 'paused', why || 'restored');
      } catch (e) {
        if (state === 'wait') set('none', 'restored');
      }
    }
    async function before() {
      try {
        if (localStorage.getItem(LEFT)) return null;
      } catch (e) {
        // no storage: nothing was left
      }
      for (const k of cfg.earlier) {
        const h = await FC.db.get(k);
        if (h) {
          await FC.db.set(key, h);
          return h;
        }
      }
      return null;
    }

    // {title, description} of this call, else of the folder: a text, or a function, which follows the display language while the window is open
    async function choose(o) {
      o = o && typeof o === 'object' && !o.target ? o : {}; // a click handler's event is no option
      const text = (n, usual) => {
        const x = o[n] || cfg[n];
        return typeof x === 'string' ? x : () => say(x) || usual();
      };
      const t = await FC.choose({
        key: key,
        ongoing: true,
        lang: cfg.lang,
        page: say(cfg.page) || undefined,
        title: text('title', () => T('Where should this page keep its files?')),
        description: text('description', () =>
          cfg.subfolders.length
            ? T('The page keeps its files in sub-folders here: {list}.', { list: cfg.subfolders.join(', ') })
            : ''
        ),
      });
      if (!t) return false;
      if (t.kind === 'downloads') {
        kept().set(true);
        dir = null;
        set('downloads', 'downloads');
        return true;
      }
      if (cfg.subfolders.includes(t.name)) {
        // a sub-folder of an earlier choice: the page wants the folder above it
        FC.db.set(key, null);
        if (cfg.inside) cfg.inside(t.name);
        else
          PC.notify(
            T('“{f}” is a folder this page makes inside the chosen folder. Choose the folder above it.', { f: t.name }),
            {
              stay: true,
              action: { label: T('Choose Folder…'), run: () => choose() },
            }
          );
        return false;
      }
      let same = false;
      try {
        same = !!dir && (dir === t.handle || (!!dir.isSameEntry && (await dir.isSameEntry(t.handle))));
      } catch (e) {
        same = false;
      }
      kept().set(false);
      dir = t.handle;
      set('live', 'chosen', { same: same });
      return true;
    }

    if (PC.pageKeys) PC.pageKeys.add(() => (cfg.kept ? [] : [DOWN]));
    if (PC.onClear)
      PC.onClear((info) => {
        const gone = !info || !info.keys || info.keys.includes(api.keys()[0]) || !kept().get();
        if (state === 'downloads' && gone) set('none', 'left');
      });
    return api;
  }
})();
