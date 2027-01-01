// folder-document.js - what the reader made on a page, kept the same in a file of the folder he chose (klasordeki-belge-modulu): read when the page opens,
// when he comes back to its tab and before every write, written a second after he stopped. One document is one file; its parts (answers, notes, quiz
// results) say what their units are and take changes back. What becomes of a unit: document-merge.js; how the file looks: document-formats.js; the folder:
// FolderChoice.folder (klasor-secimi-modulu). Nothing is thrown away: what cannot stand on the page is in a dated copy beside the file and in the list of
// Compare… (saved-files.js). API: README.md of the skill. One global: FolderDocument; needs PageCore, FolderChoice, DocumentMerge, DocumentFormats
var FolderDocument = (function () {
  'use strict';
  const PC = window.PageCore;
  const FC = window.FolderChoice;
  const DM = window.DocumentMerge;
  const DF = window.DocumentFormats;
  const V = DM.version;
  const obj = DM.obj;
  const TEXT = []; // [[en, tr, de]] (folder-document-text.json, set by head())
  const DOCS = new Map();
  const PLACES = new Map(); // folder object -> what its documents say and ask together
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const LOOK = [1500, 6000]; // after a write the file is looked at again: a browser on another computer may have written in the same moment

  // one document per page, tool and name; a second call adds its parts to the same one
  function of(cfg) {
    const page = cfg.page || PC.pagePath();
    const k = (cfg.key || 'page') + '@' + page + '.doc.' + cfg.name;
    if (!DOCS.has(k)) DOCS.set(k, make(cfg, page, k));
    return DOCS.get(k);
  }

  // ---- what the documents of one folder say and ask together: one notice and one question, not one for each file
  function together(place) {
    if (PLACES.has(place)) return PLACES.get(place);
    const G = { docs: [], shown: {}, asking: null, news: [], timer: 0 };
    const lang = () => (G.docs[0] ? G.docs[0].lang() : PC.lang());
    const T = (s, v) => PC.T(TEXT, s, v, lang());
    G.say = (kind, text, o) => {
      if (G.shown[kind] && G.shown[kind].el.isConnected) return G.shown[kind];
      return (G.shown[kind] = PC.notify(text, Object.assign({ lang: lang() }, o)));
    };
    G.unsay = (...kinds) =>
      kinds.forEach((k) => {
        if (G.shown[k]) G.shown[k].close('done');
        delete G.shown[k];
      });
    G.paused = () =>
      G.say(
        'paused',
        T('Saving into “{f}” is paused. What you write stays in this browser until you resume.', { f: place.name() }),
        {
          stay: true,
          action: { label: T('Resume Saving…'), run: () => place.resume() },
        }
      );
    G.missing = () =>
      G.say(
        'missing',
        T('The folder “{f}” is no longer there. What you write stays in this browser.', { f: place.name() }),
        {
          stay: true,
          action: { label: T('Choose Folder…'), run: () => place.choose() },
        }
      );
    G.failed = (doc) =>
      G.say(
        'failed',
        T('The last change could not be saved in “{f}”. It stays in this browser.', { f: place.name() }),
        {
          stay: true,
          action: { label: T('Try Again'), run: () => doc.sync() },
        }
      );
    // what came from the file, of all documents, in one sentence
    G.came = (texts) => {
      G.news.push(...texts);
      clearTimeout(G.timer);
      G.timer = setTimeout(() => {
        const list = [...new Set(G.news.splice(0))].join(', ');
        PC.notify(T('Changed elsewhere and now on this page: {list}', { list: list }), { lang: lang() });
      }, 400);
    };
    // the folder was chosen just now, this page is empty and the folder has something of it: asked once, for all documents. A page that has something of its
    // own goes on with it: the two are laid together
    G.question = () => {
      if (!G.asking)
        G.asking = (async () => {
          await wait(60);
          const open = G.docs.filter((d) => d._asks());
          const found = [];
          const started = G.docs.some((d) => !d._empty());
          for (const d of started ? [] : open) {
            const f = await d._peek();
            if (f) found.push([d, f]);
          }
          const empty = found.length > 0 && (await ask(found)) === 'empty';
          for (const d of open) d._answered(empty && found.some((x) => x[0] === d));
        })().finally(() => (G.asking = null));
      return G.asking;
    };
    function ask(found) {
      const when = Math.max(...found.map((x) => x[1].saved || 0));
      const date = when ? new Date(when).toLocaleString(lang(), { dateStyle: 'medium', timeStyle: 'short' }) : '';
      const list = found.flatMap((x) => x[1].list).map((x) => '<li>' + PC.esc(x) + '</li>');
      return new Promise((done) => {
        const d = PC.dialog({
          title: T('The folder “{f}” already has something of this page', { f: place.name() }),
          lang: lang(),
          kind: 'typed', // a click beside it is no answer
          html:
            '<ul class="pc-list">' +
            list.join('') +
            '</ul>' +
            (date ? '<p>' + PC.esc(T('Last saved: {date}', { date: date })) + '</p>' : '') +
            '<p class="pc-hint">' +
            PC.esc(
              T(
                'Start Empty keeps the old files in the folder under a dated name. Other browsers that use this folder start empty too.'
              )
            ) +
            '</p>',
          buttons: [
            ['empty', T('Start Empty')],
            ['load', T('Load Them'), 'fd-primary'],
          ],
          onClose: (v) => done(v === 'empty' ? 'empty' : 'load'),
        });
        d.querySelector('.fd-primary').focus(); // the one that loses nothing
      });
    }
    place.on((why, info) => {
      if (why === 'chosen' || why === 'resumed' || why === 'back' || why === 'left' || why === 'downloads')
        G.unsay('paused', 'missing', 'failed');
      G.docs.forEach((d) => d._folder(why, info));
    });
    PLACES.set(place, G);
    return G;
  }

  function make(cfg, PAGE, KEY) {
    const FORMAT = typeof cfg.format === 'object' ? cfg.format : DF.formats[cfg.format || 'page-data'];
    const place = cfg.folder || FC.folder({ key: 'folder:' + PAGE });
    const G = together(place);
    const ID = cfg.id || (cfg.id === undefined && !cfg.shared ? pageId() : null);
    const DELAY = cfg.delay || 1000;
    const EXT = (cfg.suffix.match(/\.\w+$/) || [''])[0];
    const parts = [];
    const outputs = [];
    const hooks = {};
    const fresh = {}; // {part: {unit: true}}: brought back on purpose since the last writing
    let st = blank();
    let state = 'wait';
    let error = '';
    let gen = 0; // goes up at Clear…: a write begun before it stops
    let timer = 0;
    let looks = [];
    let wrote = null; // the file's text as this page last read or wrote it
    let running = null;
    let queued = null;
    let foreign = {}; // {part: {unit: value}}: units the file has and this version of the page has no place for
    let former = null; // the hash an earlier engine gave a text, for what it remembered of the file (adopt)
    const told = {}; // {part: units of the file that could not be read}: said once
    let first = 0; // when the oldest change that waits was made
    let written = false; // the reader wrote on this page since it was opened
    let heldBack = false; // a change from elsewhere waits until the reader leaves the field
    let seen = ''; // {part: units} as they stood when they were written or read last, to find changes other code made

    const lang = () => PC.norm(typeof cfg.lang === 'function' ? cfg.lang() : cfg.lang || PC.lang());
    const T = (s, v) => PC.T(TEXT, s, v, lang());
    const call = (x, ...a) => (typeof x === 'function' ? x(...a) : x);
    const title = () => String(call(cfg.title) || document.title || 'page').normalize('NFC');
    // the title without the signs a file name cannot have; the name of the file, {title}{suffix}
    const stem = () =>
      String(call(cfg.stem) || title())
        .replace(/[\\/:*?"<>|]+/g, '-')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120) || 'page';
    const usual = () => call(cfg.fileName) || stem() + cfg.suffix;
    const fileName = () => st.file || usual();

    // ---- what this copy of the page remembers of the file: {file: its name, folder: the folder's, me: this copy's name in the versions, at, base: {part:
    // {unit}}, known: {part: {deleted unit}}, clash: [{p, u, x: the other text, at, quiet}], ask: the folder was chosen just now, down: {f, u}: what the
    // last file saved in Downloads had}. Read again before every use: another open copy of the page may have written the file
    function blank() {
      return { v: 1, me: Math.random().toString(36).slice(2, 8), base: {}, known: {}, clash: [] };
    }
    const rec = PC.record(KEY, {
      page: !cfg.shared,
      valid: (v) => obj(v) === v,
      mend: (v, lost) => {
        ['base', 'known'].forEach((k) => {
          const was = obj(v[k]);
          v[k] = {};
          Object.keys(was).forEach((p) => {
            const ok = PC.mendRec(
              (e) => obj(e) === e && typeof (k === 'base' ? e.h : e.at) === (k === 'base' ? 'string' : 'number')
            );
            if (obj(was[p]) === was[p]) v[k][p] = ok(was[p], lost);
            else lost();
          });
        });
        v.clash = Array.isArray(v.clash)
          ? PC.mendList((c) => obj(c) === c && !!c.p && !!c.u && c.x !== undefined)(v.clash, lost)
          : [];
        if (typeof v.me !== 'string' || !v.me) v.me = blank().me;
        ['file', 'folder'].forEach((k) => {
          if (v[k] != null && typeof v[k] !== 'string') {
            delete v[k];
            lost();
          }
        });
        return v;
      },
      value: () =>
        Object.keys(common.base).length ||
        Object.keys(common.known).length ||
        st.file ||
        st.ask ||
        st.down ||
        st.used ||
        st.old ||
        st.clash.length
          ? Object.assign({}, st, common)
          : null,
      merge: (theirs, was) => {
        st = Object.assign(blank(), PC.laid(st, was, theirs), own);
        if (!settling) common = memory(theirs);
      },
      clear: () => cleared(false),
      changed: () => emit('state'),
    });
    let unkept = false; // the browser's storage is full: what stands in memory is newer
    // {base, known, at}: what this open copy of the page has seen of the file itself (st has it), and what the storage says: the last writer's, which may be
    // another tab that showed units this page never had (a tab the browser has put to sleep gets no storage events)
    const memory = (s) => ({ base: obj(s.base), known: obj(s.known), at: s.at });
    let own = null;
    let common = memory({});
    let settling = false;
    function read() {
      if (unkept) return st;
      const s = rec.load();
      if (!s && own && Object.keys(own.base).length) {
        cleared(false); // the browser's data of this page were cleared in another tab
        return st;
      }
      common = memory(s || {});
      if (own) {
        const now = collect();
        const mix = memory({ at: own.at });
        new Set([own, common].flatMap((m) => [...Object.keys(m.base), ...Object.keys(m.known)])).forEach((p) => {
          const r = DM.seen(
            { base: own.base[p], known: own.known[p] },
            { base: common.base[p], known: common.known[p] },
            now[p]
          );
          mix.base[p] = r.base;
          mix.known[p] = r.known;
        });
        own = mix;
      } else own = memory(common);
      st = Object.assign(blank(), { me: st.me }, s, own);
      return st;
    }
    // what stands in st is what this copy has seen, and what the next one that opens may rely on
    function seenNow() {
      own = common = memory(st);
    }
    function keep() {
      unkept = !rec.save();
    }
    read();

    // this open copy's name in the versions: the browser's own (st.me), with a number when the page is open in several tabs at once. Two tabs under one name
    // would each look as if they knew the other's changes. The number is a lock held as long as the page is open; the next page takes it again
    let number = 0;
    const me = () => st.me + (number ? '.' + number : '');
    const numbered = (async () => {
      for (let n = 0; navigator.locks && n < 20; n++) {
        const free = await new Promise((done) => {
          const held = (lock) => {
            done(!!lock);
            return lock ? new Promise(() => {}) : undefined;
          };
          try {
            navigator.locks.request(KEY + '#' + n, { ifAvailable: true }, held).catch(() => done(true));
          } catch (e) {
            done(true); // a browser that refuses locks: the page goes without a number
          }
        });
        if (!free) continue;
        number = n;
        return;
      }
    })();

    // ---- events: 'state' {state, error, waiting}, 'news' {part, units, why}, 'conflict' {entries}, 'renamed' {name, was, plain: a file of a person stood there}
    function emit(what, info) {
      (hooks[what] || []).slice().forEach((f) => {
        try {
          f(info || { state: api.state(), error: error, waiting: api.waiting() });
        } catch (e) {
          console.error(e);
        }
      });
    }
    function set(s, e) {
      state = s;
      error = e || '';
      emit('state');
    }

    // ---- the page's side
    const P = (id) => parts.find((p) => p.id === id);
    const named = (p, n) =>
      p.named ? p.named(n, lang()) : n === 1 ? call(p.title, lang()) : call(p.title, lang()) + ' (' + n + ')';
    function collect() {
      const out = {};
      parts.forEach((p) => {
        out[p.id] = obj(p.units());
      });
      return out;
    }
    const isEmpty = (units) => Object.values(units).every((u) => !Object.keys(u).length);
    // What an earlier engine remembered of a unit in the file is a hash of its own kind, st.old: {part: {unit: hash}}. The text it stands for is the file's, or
    // the page's, or none that is left: then both were changed since. -> base with these units in it, as far as they are known
    function withFormer(p, mine, file) {
      const base = obj(st.base[p.id]);
      const old = obj(obj(st.old)[p.id]);
      const names = former ? Object.keys(old).filter((u) => !base[u]) : [];
      if (!names.length) return base;
      const out = Object.assign({}, base);
      names.forEach((u) => {
        const text = [obj(file)[u], mine[u]].find((x) => x !== undefined && former(x) === old[u]);
        const value = text !== undefined && p.sound ? p.sound(u, text) : text;
        if (value !== undefined) out[u] = { h: DM.print(value) };
      });
      return out;
    }
    // ({part: the names of the units that are not in the file yet})
    function missing() {
      const now = collect();
      const out = {};
      parts.forEach((p) => {
        const base = withFormer(p, now[p.id]);
        const l = DM.waiting(now[p.id], base, p);
        // deleted here since the earlier engine last knew the file
        Object.keys(obj(obj(st.old)[p.id])).forEach((u) => {
          if (!base[u] && now[p.id][u] === undefined && (!p.has || p.has(u))) l.push(u);
        });
        if (l.length) out[p.id] = l;
      });
      return out;
    }

    // ---- the file's side: whose file is it
    function pageId() {
      const m = document.querySelector('meta[name="page-id"]');
      return (m && m.content) || null;
    }
    const nfc = (x) => String(x || '').normalize('NFC');
    function mine(D) {
      if (cfg.shared) return true;
      if (D.id && ID) return D.id === ID || [].concat(cfg.idOld || []).includes(D.id);
      if (D.path && nfc(D.path) === nfc(PAGE)) return true;
      // a file without a name of its page (or a page without one): the same title, and a part knows something in it again
      if (D.title && nfc(D.title) !== title()) return false;
      if (!D.title && !D.path) return false;
      return parts.some((p) => p.knows && Object.entries(obj(D.parts[p.id])).some(([u, x]) => p.knows(u, x)));
    }
    function parse(text) {
      if (text == null || !String(text).trim()) return null;
      const D = FORMAT.read(String(text));
      if (!D) return { other: true };
      if (D.newer) return D;
      if (!mine(D)) D.other = true;
      return D;
    }

    // the other files in the folder: [{name, text()}]
    async function files(dir) {
      const out = [];
      if (!dir.values) return out;
      for await (const e of dir.values())
        if (e.kind === 'file')
          out.push({ name: e.name, text: () => FC.read(dir, e.name).then((f) => (f ? f.text : '')) });
      return out;
    }
    // at the first meeting with a folder: a file of this page that stands there under another name (the page was moved, or has a new title)
    async function found(dir) {
      const out = [];
      for (const f of await files(dir)) {
        if (!f.name.endsWith(cfg.suffix)) continue;
        const D = parse(await f.text());
        if (D && !D.other && !D.newer) out.push(f.name);
      }
      return out;
    }
    async function ownFile(dir) {
      if (st.file && st.folder && st.folder !== place.name()) {
        Object.assign(st, { file: undefined, base: {}, known: {}, old: undefined }); // another folder
        seenNow();
      }
      let others = [];
      if (!st.file && !cfg.shared) {
        others = await found(dir);
        if (others.length && !others.includes(usual())) st.file = others[0];
      }
      const plains = {}; // the files that are no document at all, written by a person
      const name = await PC.ownName({
        name: usual(),
        now: fileName(),
        page: ID || PAGE,
        suffix: new RegExp(cfg.suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'),
        taken: async (n) => {
          const f = await FC.read(dir, n);
          const D = f && parse(f.text);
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
      return others.filter((n) => n !== name);
    }

    // ---- copies under a dated name: what would stand nowhere else. The same text is kept once
    const dated = (name) => {
      const d = new Date();
      const z = (n) => String(n).padStart(2, '0');
      const day =
        d.getFullYear() +
        '-' +
        z(d.getMonth() + 1) +
        '-' +
        z(d.getDate()) +
        ' ' +
        z(d.getHours()) +
        '-' +
        z(d.getMinutes());
      return name.slice(0, name.length - EXT.length) + ' ' + day + EXT;
    };
    async function copy(dir, name, text) {
      const start = name.slice(0, name.length - EXT.length) + ' ';
      for (const f of await files(dir))
        if (f.name.startsWith(start) && f.name !== name && (await f.text()) === text) return f.name;
      const r = await FC.write({ kind: 'folder', handle: dir, name: dir.name }, dated(name), text, { keep: true });
      return r.name;
    }

    // ---- page and file become one
    // plan: {part: what DocumentMerge.merge gives}, for the parts of this page. D: the file (null: none)
    function lay(D, now) {
      const mineNow = collect();
      const plan = {};
      parts.forEach((p) => {
        const inFile = obj(D && D.parts[p.id]);
        if (st.empty) {
          plan[p.id] = emptied(inFile, obj(D && D.versions[p.id]), p, now);
          return;
        }
        plan[p.id] = DM.merge({
          mine: mineNow[p.id],
          file: inFile,
          versions: D && D.versions[p.id],
          deleted: D && D.deleted[p.id],
          base: withFormer(p, mineNow[p.id], inFile),
          known: st.known[p.id],
          fresh: fresh[p.id],
          behind: wrote === null && !written,
          since: st.at,
          saved: D && D.saved,
          me: me(),
          now: now,
          part: p,
        });
      });
      return plan;
    }
    // Start Empty: everything the file has is named as deleted, so that no other browser brings it back; the file as it was is kept as a copy
    function emptied(units, versions, p, now) {
      const out = DM.merge({ mine: {}, file: {}, me: me(), now: now, part: p });
      Object.keys(units).forEach((u) => {
        const k = p.kind ? p.kind(u, units[u]) : { v: obj(versions[u]).v, h: DM.print(units[u]) };
        const n = { v: k.v };
        V.touch(n, me(), now);
        out.deleted[u] = { at: now, v: n.v, h: k.h };
        out.copyFile = true;
      });
      return out;
    }
    const any = (plan, k) => Object.values(plan).some((r) => r[k]);
    // what the file will hold: the page's parts as planned, the parts this page does not have as they are
    function whole(plan, D) {
      const out = { parts: {}, versions: {}, deleted: {} };
      const D0 = D || out;
      new Set([...Object.keys(D0.parts), ...Object.keys(D0.deleted), ...parts.map((p) => p.id)]).forEach((id) => {
        const r = plan[id];
        const from = r
          ? { parts: r.units, versions: r.versions, deleted: r.deleted }
          : { parts: D0.parts[id], versions: D0.versions[id], deleted: D0.deleted[id] };
        ['parts', 'versions', 'deleted'].forEach((k) => {
          if (from[k] && Object.keys(from[k]).length) out[k][id] = from[k];
        });
      });
      return out;
    }
    function sameData(a, D) {
      const clean = (x) => JSON.parse(JSON.stringify(x));
      return (
        !!D &&
        (!ID || D.id === ID) &&
        DM.same(clean(a), clean({ parts: nonEmpty(D.parts), versions: nonEmpty(D.versions), deleted: D.deleted }))
      );
    }
    const nonEmpty = (o) => Object.fromEntries(Object.entries(o).filter(([, x]) => x && Object.keys(x).length));

    // the readable text: a heading, then each part's own
    function readable(data) {
      const l = lang();
      const L = [call(cfg.heading, l) || '# ' + title() + ' – ' + call(cfg.what || cfg.name, l), ''];
      if (!cfg.heading) L.push(T('Saved') + ': ' + new Date().toLocaleString(l), '');
      parts.forEach((p) => {
        const body = String((p.md && p.md(l)) || '').trimEnd();
        if (!body.trim()) return;
        if (!cfg.plainParts) L.push('## ' + call(p.title, l), '');
        L.push(body, '');
      });
      // units of another version of the page: it has no place for them, the file keeps them
      const rest = Object.keys(data.parts).flatMap((id) =>
        Object.entries(data.parts[id])
          .filter(([u, x]) => typeof x === 'string' && P(id) && P(id).has && !P(id).has(u))
          .map(([u, x]) => '### ' + u + '\n\n' + x + '\n')
      );
      if (rest.length) L.push('## ' + T('Kept from another version of this page'), '', ...rest);
      return L.join('\n').trimEnd();
    }
    function compose(data, now, id) {
      const text = FORMAT.plain ? '' : readable(data);
      const D = Object.assign(
        { id: ID || id, path: PAGE, title: title(), saved: now, md: text ? DF.readableHash(text) : null },
        data
      );
      return FORMAT.write(D, text);
    }

    // the page takes what came: changed, new and deleted units, then second units beside its own. -> {what came: [names], clash entries}
    function take(plan, why) {
      const came = {};
      parts.forEach((p) => {
        const r = plan[p.id];
        if (!r) return;
        const names = Object.keys(r.take);
        if (names.length) {
          p.apply(Object.assign({}, r.take), why);
          came[p.id] = names;
        }
        Object.keys(r.second).forEach((u) => {
          const x = r.second[u];
          const name = beside(p, u, x);
          if (!name) return;
          const value = obj(p.units())[name];
          if (value === undefined) return;
          const add = DM.merge({ mine: { [name]: value }, me: me(), now: Date.now(), part: p });
          ['units', 'versions', 'base'].forEach((k) => Object.assign(r[k], add[k]));
          (came[p.id] = came[p.id] || []).push(name);
          r.beside = (r.beside || 0) + 1;
        });
      });
      return came;
    }

    // one step: the file read, laid together with the page, written. Nothing else of this page and no other open copy gets in between
    async function change(dir, old, now, g, job) {
      const D = parse(old);
      if (D && D.newer) throw Object.assign(new Error('newer'), { newer: true });
      if (D && D.other) throw Object.assign(new Error('another file'), { taken: true });
      let plan = lay(D, now);
      // a unit that is gone from the page was deleted, or the browser's data were cleared in another open copy: then this copy's memory of the file goes in
      // the same moment, and nothing was deleted
      if (
        parts.some((p) => Object.keys(plan[p.id].deleted).some((u) => !obj(D && D.deleted[p.id])[u])) &&
        Object.keys(st.base).length &&
        !unkept
      ) {
        await wait(50);
        if (!rec.load()) {
          cleared(false);
          return null;
        }
        plan = lay(D, now);
      }
      if (g !== gen) return null;
      const copied = { file: '', page: '', hand: false };
      const hand = !!(D && D.md && D.md !== DF.readableHash(D.readable));
      for (;;) {
        const writes = !sameData(whole(plan, D), D);
        if ((any(plan, 'copyFile') || (hand && writes)) && !copied.file) {
          copied.file = await copy(dir, st.file, old);
          copied.hand = hand && !any(plan, 'copyFile');
        } else if (any(plan, 'copyPage') && !copied.page)
          copied.page = await copy(dir, st.file, compose({ parts: collect(), versions: {}, deleted: {} }, now));
        else break;
        if (g !== gen) return null;
        plan = lay(D, now); // the reader may have written on meanwhile
      }
      // what the page is going to lose is in the list before the page loses it: the write that follows may fail
      const entries = listed(plan, copied.file, now);
      const came = take(plan, 'file');
      const data = whole(plan, D);
      const nothing = !D && !Object.keys(data.parts).length && !Object.keys(data.deleted).length;
      Object.assign(job, { plan: plan, came: came, copied: copied, entries: entries });
      foreign = elsewhere(data);
      return nothing || sameData(data, D) ? null : compose(data, now, D && D.id);
    }

    // after the step: what this copy remembers, what the reader has to know
    function settle(r, job, now) {
      const plan = job.plan;
      if (!plan) return;
      wrote = r.text;
      parts.forEach((p) => {
        st.base[p.id] = plan[p.id].base;
        st.known[p.id] = plan[p.id].deleted;
        delete fresh[p.id];
      });
      ['base', 'known'].forEach((k) => (st[k] = nonEmpty(st[k])));
      const emptied = st.empty;
      Object.assign(st, { at: now, empty: undefined, old: undefined });
      tidyClash();
      seenNow();
      settling = true;
      keep();
      settling = false;
      seen = JSON.stringify(collect());
      heldBack = parts.some((p) => plan[p.id].held.length > 0);

      const loud = job.entries.filter((c) => !c.quiet);
      const copyName = job.copied.file;
      if (loud.length)
        PC.notify(
          loud.length === 1
            ? T('Changed here and elsewhere: {what}. This page keeps its own text; the other one is in {copy}.', {
                what: labelOf(loud[0]),
                copy: copyName,
              })
            : T(
                '{n} places were changed here and elsewhere. This page keeps its own texts; the others are in {copy}.',
                { n: loud.length, copy: copyName }
              ),
          {
            stay: true,
            lang: lang(),
            action: window.SavedFiles && { label: T('Compare…'), run: () => window.SavedFiles.compare(api) },
          }
        );
      else if (job.copied.hand)
        PC.notify(
          T(
            'The file {file} was changed by hand. This page writes what stands on the page; the file as you left it is kept as {copy}.',
            { file: st.file, copy: copyName }
          ),
          { stay: true, lang: lang() }
        );
      else if (copyName && emptied)
        PC.notify(T('This page starts empty. The file as it was is kept as {copy}.', { copy: copyName }), {
          lang: lang(),
        });
      else if (copyName)
        PC.notify(
          T('The file {file} had something this page could not take. It is kept as {copy}.', {
            file: st.file,
            copy: copyName,
          }),
          { stay: true, lang: lang() }
        );
      if (job.copied.page)
        PC.notify(
          T('The folder has later texts than this page. What stood here is kept as {copy}.', { copy: job.copied.page }),
          { stay: true, lang: lang() }
        );
      parts.forEach((p) => {
        const s = plan[p.id].stays;
        if (s.length)
          PC.notify(
            T('Deleted elsewhere but changed here, so it stays: {what}', {
              what: s.map((u) => labelOf({ p: p.id, u: u })).join(', '),
            }),
            { stay: true, lang: lang() }
          );
        if (plan[p.id].beside)
          PC.notify(
            T('Changed here and elsewhere: {what}. Both texts stand on the page.', {
              what: named(p, plan[p.id].beside),
            }),
            { stay: true, lang: lang() }
          );
        const bad = plan[p.id].broken.join();
        if (bad && told[p.id] !== bad && (told[p.id] = bad))
          PC.notify(
            T('{n} entries in {file} could not be read. They stay in the file as they are.', {
              n: plan[p.id].broken.length,
              file: st.file,
            }),
            { stay: true, lang: lang() }
          );
      });
      const news = Object.keys(job.came);
      if (news.length) {
        if (!cfg.quiet) G.came(news.map((id) => named(P(id), job.came[id].length)));
        news.forEach((id) => emit('news', { part: id, units: job.came[id], why: 'file' }));
      }
      if (loud.length) emit('conflict', { entries: loud });
    }
    function listed(plan, copyName, now) {
      const entries = parts.flatMap((p) =>
        plan[p.id].clash.map((c) => ({ p: p.id, u: c.unit, x: c.theirs, at: now, quiet: c.quiet, copy: copyName }))
      );
      entries.forEach((c) => {
        st.clash = st.clash
          .filter((x) => !(x.p === c.p && x.u === c.u && (c.quiet || PC.laid.alike(x.x, c.x))))
          .concat(c);
      });
      if (entries.length) keep();
      return entries;
    }
    // what the file has and this version of the page has no place for; a backup takes it too
    function elsewhere(data) {
      const out = {};
      Object.keys(data.parts).forEach((id) => {
        const p = P(id);
        const all = Object.entries(data.parts[id]).filter(([u]) => !p || (p.has && !p.has(u)));
        if (all.length) out[id] = Object.fromEntries(all);
      });
      return out;
    }
    const labelOf = (c) => {
      const p = P(c.p);
      return (p && p.label && p.label(c.u, lang())) || (p ? call(p.title, lang()) : c.u);
    };
    // an entry of Compare… whose other text stands on the page by now is settled
    function tidyClash() {
      const now = collect();
      st.clash = st.clash.filter((c) => !P(c.p) || !PC.laid.alike(obj(now[c.p])[c.u], c.x)).slice(-100);
    }

    // a file of the same page beside the document's own (two copies that had taken a name each): laid into the page once, then kept under a dated name
    async function takeIn(dir, names, now) {
      for (const n of names) {
        const text = ((await FC.read(dir, n)) || {}).text;
        const D = parse(text);
        if (!D || D.other || D.newer) continue;
        const was = { base: st.base, known: st.known, old: st.old };
        Object.assign(st, { base: {}, known: {}, old: undefined });
        const plan = lay(D, now);
        Object.assign(st, was);
        const c = await copy(dir, n, text);
        take(plan, 'file');
        parts.forEach((p) =>
          plan[p.id].clash.forEach((x) => {
            st.clash = st.clash.concat({ p: p.id, u: x.unit, x: x.theirs, at: now, copy: c });
          })
        );
        keep();
        if (dir.removeEntry && ((await FC.read(dir, c)) || {}).text === text) await dir.removeEntry(n);
      }
    }

    async function work() {
      const g = gen;
      clearTimeout(timer);
      timer = first = 0;
      const where = place.state();
      if (where !== 'live' && where !== 'missing') {
        if (where === 'paused' && Object.keys(missing()).length) G.paused();
        emit('state');
        return false;
      }
      await numbered;
      read();
      if (g !== gen) return false;
      if (st.ask) {
        emit('state');
        await G.question();
        if (g !== gen || st.ask) return false;
      }
      let job = {};
      try {
        const dir = await place.sub(cfg.sub, true);
        const now = Date.now();
        await FC.inTurn('folder-document:' + cfg.sub + '/' + usual(), async () => {
          read();
          if (g !== gen) return;
          for (let n = 0; ; n++) {
            const others = await ownFile(dir);
            if (g !== gen) return;
            if (others.length) await takeIn(dir, others, now);
            job = {};
            try {
              const r = await FC.update(dir, st.file, (old) => change(dir, old, now, g, job));
              if (g === gen) settle(r, job, now);
              job.written = r.written;
              return;
            } catch (e) {
              if (!e || !e.taken || n >= 3) throw e; // another page's file came there since the name was looked for: its own name beside it
            }
          }
        });
        if (g !== gen) return false;
        G.unsay('failed', 'missing');
        set('live');
        if (job.written) look();
        for (const o of outputs) await write(o);
        return true;
      } catch (e) {
        if (g !== gen) return false;
        place.trouble(e);
        keep();
        const s = place.state();
        if (s === 'paused') G.paused();
        else if (s === 'missing') G.missing();
        else if (e && e.newer)
          G.say(
            'newer',
            T('The file {file} was written by a newer version of this page. It is not changed; open the newer page.', {
              file: st.file || usual(),
            }),
            { stay: true }
          );
        else G.failed(api);
        if (!(e instanceof DOMException) && !(e && e.newer)) console.error(e);
        set(s === 'live' ? 'failed' : s, String((e && e.message) || e));
        return false;
      }
    }
    // one step under way, at most one waiting: it takes the page as it is when its turn comes
    function sync() {
      if (running) {
        if (!queued)
          queued = running.then(() => {
            queued = null;
            return sync();
          });
        return queued;
      }
      running = work().finally(() => (running = null));
      return running;
    }

    // a file made from the parts for somebody else (an agent's list): written after every step, never read back
    async function write(o) {
      const name = st.file.endsWith(cfg.suffix) ? st.file.slice(0, -cfg.suffix.length) + o.suffix : stem() + o.suffix;
      const text = o.text({ name: name, document: st.file });
      const d = await place.sub(o.sub, true);
      await FC.update(d, name, (old) => (text == null || (old === null && !text) ? null : text));
    }

    // ---- when
    function changed() {
      written = true;
      clearTimeout(timer);
      const s = place.state();
      if (s === 'paused') G.paused();
      // a second after the last key, and every ten seconds while he writes without a pause
      if (!first) first = Date.now();
      if (s === 'live' || s === 'missing')
        timer = setTimeout(sync, Math.max(0, Math.min(DELAY, first + 10 * DELAY - Date.now())));
      emit('state');
    }
    // the file is looked at: another browser, a person or an AI may have written it
    async function check() {
      if (place.state() !== 'live' || running || st.ask) return;
      if (wrote === null) return void sync();
      try {
        const f = await place.sub(cfg.sub, true).then((d) => FC.read(d, st.file));
        if ((f ? f.text : null) !== wrote || Object.keys(missing()).length) sync();
      } catch (e) {
        sync();
      }
    }
    function look() {
      looks.forEach(clearTimeout);
      looks = LOOK.map((ms) => setTimeout(check, ms));
    }
    let lastLook = 0;
    const back = () => {
      if (document.hidden || Date.now() - lastLook < 800) return;
      lastLook = Date.now();
      check();
    };
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) back();
      else if (timer || (place.state() === 'live' && Object.keys(missing()).length)) sync();
    });
    addEventListener('focus', back);
    addEventListener('pagehide', () => {
      if (timer) sync();
    });
    // the reader left a field whose change from elsewhere was held back, or another open copy of the page changed something and may be asleep or closed by now
    document.addEventListener('focusout', () => {
      if (parts.some((p) => p.busy) && wrote !== null && place.state() === 'live')
        setTimeout(() => !timer && !running && (heldBack || seen !== JSON.stringify(collect())) && sync(), 0);
    });
    let stored = 0;
    function heard() {
      clearTimeout(stored);
      stored = setTimeout(() => {
        if (place.state() !== 'live') return;
        if (running || timer) return heard(); // what is under way may have begun before the other tab wrote
        read(); // what the other tab has written and this page shows is no change of its own
        if (Object.keys(missing()).length) sync();
        else emit('state');
      }, DELAY * 2);
    }
    // without an event (Safari, a page opened from a file; the reader comes back): only when the shared memory itself has changed
    let lastText = null;
    PC.onStored((e) => {
      let t = null;
      try {
        t = localStorage.getItem(rec.key);
      } catch (x) {}
      if (!e && t === lastText) return;
      lastText = t;
      heard();
    });

    // Clear This File's Browser Data…: here (own) or in another open copy. The page is empty now and forgets the folder; the file stays as it is
    function cleared(here) {
      gen++;
      clearTimeout(timer);
      looks.forEach(clearTimeout);
      timer = 0;
      st = blank();
      own = null;
      common = memory({});
      unkept = false;
      wrote = null;
      if (!cfg.shared && place.state() !== 'none') place.forget();
      if (!here) emit('state');
    }
    if (!cfg.shared)
      PC.onClear((info) => {
        if (!info || !info.keys || info.keys.includes(KEY) || place.state() !== 'none') cleared(true);
      });

    const api = {
      key: KEY,
      page: PAGE,
      id: ID,
      name: cfg.name,
      shared: !!cfg.shared,
      // for values with a version of their own. The name is kept from the first time on, also without a folder: else every visit would add one to the versions
      me: () => {
        if (!st.used) {
          st.used = 1;
          keep();
        }
        return me();
      },
      folder: place,
      lang: lang,
      part: (p) => {
        const i = parts.findIndex((x) => x.id === p.id);
        if (i >= 0) parts.splice(i, 1);
        parts.push(p);
        parts.sort((a, b) => (a.order || 0) - (b.order || 0));
        if (wrote !== null) sync(); // the file had it, and the part is here only now
        return api;
      },
      parts: () => parts.slice(),
      output: (o) => {
        outputs.push(o);
        return api;
      },
      changed: changed,
      write: sync,
      sync: sync,
      flush: () => (timer ? sync() : Promise.resolve(true)),
      idle: () => !timer && !running && !queued,
      state: () => {
        const s = place.state();
        return s === 'live' && state === 'failed' ? 'failed' : s;
      },
      error: () => error,
      saved: () => (state === 'live' ? st.at || 0 : 0),
      waiting: () => Object.values(missing()).reduce((n, l) => n + l.length, 0),
      fileName: fileName,
      fileRef: () => '../' + cfg.sub + '/' + fileName(),
      path: () => cfg.sub + '/' + fileName(),
      // the file's text as it would be written now, for Downloads and a copy
      text: () => {
        read();
        const now = Date.now();
        return compose(whole(lay(null, now), null), now);
      },
      // a file the reader picked: its data, when it is one of this document's kind; other: another page's
      read: parse,
      // what the last file saved in Downloads does not have
      download: () => {
        const f = fileName();
        const text = api.text();
        const u = {};
        Object.entries(collect()).forEach(([p, units]) =>
          Object.keys(units).forEach((n) => (u[p + '/' + n] = DM.print(units[n])))
        );
        // up to date only once the browser has been given the file: another download may go first
        return Promise.resolve(
          PC.download(f, new Blob([text], { type: (FORMAT.plain ? 'application/json' : 'text/markdown') + ';charset=utf-8' }))
        ).then(() => {
          read();
          st.down = { f: f, u: u };
          keep();
          emit('state');
        });
      },
      downloaded: () => {
        if (!st.down) return null;
        const now = {};
        Object.entries(collect()).forEach(([p, units]) =>
          Object.keys(units).forEach((n) => (now[p + '/' + n] = DM.print(units[n])))
        );
        const was = obj(st.down.u);
        return { file: st.down.f, waiting: DM.unitNames(now, was).filter((k) => now[k] !== was[k]).length };
      },
      // the list of Compare…: [{part, unit, label, mine, theirs, at, copy}]; settle(entry, 'mine' | 'theirs')
      conflicts: () => {
        const now = collect();
        const open = missing();
        return st.clash
          .filter((c) => P(c.p))
          .map((c) => ({
            entry: c,
            part: P(c.p),
            unit: c.u,
            label: labelOf(c),
            mine: obj(now[c.p])[c.u],
            theirs: c.x,
            at: c.at,
            copy: c.copy,
            backup: c.backup,
            written: !(open[c.p] || []).includes(c.u), // this page's text is in the file
          }));
      },
      settle: (entry, which) => {
        const was = obj(P(entry.p).units())[entry.u];
        if (which === 'theirs') {
          P(entry.p).apply({ [entry.u]: entry.x }, 'compare');
          changed();
        }
        read();
        st.clash = st.clash.filter((c) => !(c.p === entry.p && c.u === entry.u && PC.laid.alike(c.x, entry.x)));
        keep();
        emit('state');
        // takes the decision back: the text that stood there, and the entry in the list
        return () => {
          read();
          st.clash = st.clash.concat(entry);
          keep();
          if (which === 'theirs') P(entry.p).apply({ [entry.u]: was === undefined ? null : was }, 'undo');
          changed();
        };
      },
      foreign: () => foreign,
      // another text for a place of the page, from the backup saved at that time: into the list of Compare…
      differs: (p, u, x, backup) => {
        read();
        st.clash = st.clash
          .filter((c) => !(c.p === p && c.u === u && PC.laid.alike(c.x, x)))
          .concat({ p: p, u: u, x: x, at: Date.now(), backup: backup || undefined });
        keep();
        emit('state');
      },
      // units brought back on purpose: a deletion made elsewhere does not take them away again
      renew: (p, units) => {
        fresh[p] = Object.assign(fresh[p] || {}, Object.fromEntries(units.map((u) => [u, true])));
        changed();
      },
      // what an earlier version of the tool remembered of its file, taken over once: {file, folder, at, base: {part: {unit: {h}}}, known: {part: {deleted
      // unit: {at, v, h, w}}}}. Without folder: the first folder the page works with. base may hold the earlier tool's own hashes, {part: {unit: {old}}}, with
      // hash(value), which makes them: they are kept until the file is read, so a tool that still has a page of that time gives hash at every visit
      adopt: (o) => {
        read();
        if (o.hash) former = o.hash;
        const base = {};
        const old = {};
        Object.keys(obj(o.base)).forEach((p) =>
          Object.keys(obj(o.base[p])).forEach((u) => {
            const e = obj(o.base[p][u]);
            if (typeof e.h === 'string') (base[p] = base[p] || {})[u] = e;
            else if (e.old !== undefined) (old[p] = old[p] || {})[u] = e.old;
          })
        );
        const first = (p) => !Object.keys(obj(st.base[p])).length && !Object.keys(obj(st.known[p])).length;
        const known = Object.keys(obj(o.known)).filter(first); // each part may bring its own
        known.forEach((p) => (st.known[p] = o.known[p]));
        if (!st.file && !Object.keys(st.base).length) {
          Object.assign(st, {
            file: o.file,
            folder: o.folder || place.name() || undefined,
            at: o.at,
            base: base,
            old: Object.keys(old).length ? old : st.old,
          });
        }
        seenNow();
        keep();
        return !unkept;
      },
      on: (what, f) => {
        (hooks[what] = hooks[what] || []).push(f);
        return api;
      },
      // ---- for together(): the folder's events and the question
      _folder: (why, info) => {
        if (why === 'left' || why === 'downloads') {
          gen++;
          clearTimeout(timer);
          timer = 0;
          wrote = null;
          return set(place.state());
        }
        if (why === 'chosen' && !info.same) {
          read();
          Object.assign(st, { file: undefined, folder: undefined, base: {}, known: {}, old: undefined, ask: true });
          seenNow();
          keep();
          wrote = null;
        }
        if (place.state() === 'live') sync();
        else {
          if (why === 'paused') G.paused();
          if (why === 'missing') G.missing();
          emit('state');
        }
      },
      _asks: () => !!st.ask,
      _empty: () => !!cfg.shared || isEmpty(collect()),
      _peek: async () => {
        try {
          const dir = await place.sub(cfg.sub, true);
          await ownFile(dir);
          const f = await FC.read(dir, st.file);
          const D = f && parse(f.text);
          if (!D || D.other || D.newer || isEmpty(D.parts)) return null;
          // what the page can take of it: what has no place here or is unsound stays in the file
          const takes = (p, [u, x]) => (!p.has || p.has(u)) && (!p.sound || p.sound(u, x) !== undefined);
          const list = Object.keys(D.parts)
            .map((id) => [P(id), P(id) ? Object.entries(obj(D.parts[id])).filter((e) => takes(P(id), e)).length : 0])
            .filter((x) => x[1])
            .map((x) => named(...x));
          return list.length ? { list: list, saved: D.saved } : null;
        } catch (e) {
          return null; // the step that follows says what is wrong
        }
      },
      _answered: (empty) => {
        st.ask = undefined;
        st.empty = empty || undefined;
        keep();
      },
    };
    G.docs.push(api);
    // the folder is known already (another module asked for it first): after the parts are registered
    Promise.resolve(place.ready).then(() => {
      if (place.state() === 'live' && wrote === null && !running) sync();
    });
    return api;
  }

  // another text for a unit, put beside it as a unit of its own; not when it stands there already -> the new unit's name or null
  function beside(p, u, x) {
    const text = (v) => (p.kind ? p.kind(u, v).h : DM.print(v));
    return Object.values(p.units()).some((v) => text(v) === text(x)) ? null : p.second(u, x);
  }

  // a part made from a value a module keeps with PageCore.record: o = {id, title, …, get(): the value, set(value, why): takes it, split(value) -> units,
  // build(units) -> the value}; the part's other rules as in part()
  function recordPart(o) {
    const units = () => obj(o.split(o.get()));
    return Object.assign({}, o, {
      units: units,
      apply: (changes, why) => {
        const all = units();
        Object.keys(changes).forEach((u) => {
          if (changes[u] === null) delete all[u];
          else all[u] = changes[u];
        });
        o.set(o.build(all), why);
      },
    });
  }

  return { of: of, recordPart: recordPart, beside: beside, TEXT: TEXT, documents: () => [...DOCS.values()] };
})();
