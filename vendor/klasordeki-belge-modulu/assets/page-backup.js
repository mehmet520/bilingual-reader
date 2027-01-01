// page-backup.js - everything the reader made on a page in one file, and back (klasordeki-belge-modulu): the parts of the page's documents, further parts a
// tool gives, and, when he wants them, the page's settings. Works without a folder (Safari). The file is made to hold several pages; today it holds the
// one that is open. Nothing of the browser's storage is taken that no part gave: no keys, no paths of this computer.
//   PageBackup.create({key, id, title, page, documents, parts, settings, shared, tool, lang}) -> {text(), save(), read(text), restore(found, how, o), last()}
// The file: pages: [{id, file, title, documents: {document: {part: {unit: value}}}, parts: {part: …} of no document}]. Two documents may have a part of one
// name (the Scratchpad of a page and the one of its folder)
//   read(text)  -> {page: {title, saved}, parts: [{part, units, n, add, differ, gone}], settings, other: the file is another page's, none: no backup, newer}
//   restore(found, 'add' | 'replace', {settings}) -> {added, changed, removed, differ, undo()}
// A file of a document of this page (_my answers.md, _my notes.md, also of earlier versions) is read like a backup of its parts. API: README.md.
// One global: PageBackup; needs PageCore, FolderChoice, DocumentMerge, FolderDocument
var PageBackup = (function () {
  'use strict';
  const PC = window.PageCore;
  const DM = window.DocumentMerge;
  const obj = DM.obj;
  const VERSION = 2; // of the file: 2 keeps the parts under the name of their document, 1 had them all side by side
  const nfc = (x) => String(x || '').normalize('NFC');

  function create(cfg) {
    const docs = cfg.documents || [];
    const PAGE = cfg.page || PC.pagePath();
    const ID = cfg.id || (docs[0] && docs[0].id) || null;
    const KEY = (cfg.key || 'page') + '@' + PAGE + '.backup';
    const lang = () => PC.norm(typeof cfg.lang === 'function' ? cfg.lang() : cfg.lang || PC.lang());
    const T = (s, v) => PC.T(window.FolderDocument.TEXT, s, v, lang());
    const title = () => String((typeof cfg.title === 'function' ? cfg.title() : cfg.title) || document.title || 'page');
    const parts = () =>
      docs
        .flatMap((d) => d.parts().map((p) => ({ part: p, doc: d })))
        .concat((cfg.parts || []).map((p) => ({ part: p, doc: null })));
    // the names the documents have in the file: their own, a second one of a name with a number
    function docName(doc) {
      const same = docs.filter((d) => d.name === doc.name);
      const n = same.indexOf(doc);
      return doc.name + (n > 0 ? ' ' + (n + 1) : '');
    }
    const shared = () => (typeof cfg.shared === 'function' ? cfg.shared() : cfg.shared) || []; // keys every page of the tool has (theme edits, palettes)
    let last = null; // {at, name}: the last backup
    const rec = PC.record(KEY, {
      page: true,
      valid: (v) => obj(v) === v && typeof v.at === 'number',
      value: () => last,
      merge: (theirs) => {
        last = theirs;
      },
      clear: () => {
        last = null;
      },
    });
    last = rec.load();

    const raw = (k) => {
      try {
        return localStorage.getItem(k);
      } catch (e) {
        return null;
      }
    };
    function settings() {
      const out = { rows: cfg.settings ? cfg.settings.values() : {}, shared: {} };
      shared().forEach((k) => {
        if (raw(k) !== null) out.shared[k] = raw(k);
      });
      return out;
    }
    function text() {
      const loose = {}; // the parts of no document
      const all = {};
      const into = (doc) => (doc ? (all[docName(doc)] = all[docName(doc)] || {}) : loose);
      parts().forEach((x) => {
        const u = obj(x.part.units());
        if (Object.keys(u).length) into(x.doc)[x.part.id] = u;
      });
      // what a file has and this version of the page has no place for
      docs.forEach((d) =>
        Object.entries(d.foreign()).forEach(([p, u]) => {
          const o = into(d);
          o[p] = Object.assign({}, u, o[p]);
        })
      );
      const page = { id: ID || undefined, file: PAGE.split('/').pop(), title: title(), documents: all, parts: loose };
      return (
        JSON.stringify(
          {
            format: 'page-backup',
            v: VERSION,
            tool: cfg.tool,
            saved: new Date().toISOString(),
            settings: settings(),
            pages: [page],
          },
          null,
          1
        ) + '\n'
      );
    }
    // the title without the signs a file name cannot have, the day: several backups stand side by side
    function fileName() {
      const d = new Date();
      const z = (n) => String(n).padStart(2, '0');
      const name = title()
        .normalize('NFC')
        .replace(/[\\/:*?"<>|]+/g, '-')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);
      return (
        (name || 'page') + '_backup ' + d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + '.json'
      );
    }
    async function save() {
      const r = await window.FolderChoice.save(
        {
          key: 'backup:' + (cfg.key || 'page'), // one place for the backups of all pages of the tool
          title: () => T('Where should the backup be saved?'),
          description: () =>
            T('The backup is one file. Keep it outside this browser: it brings back what you made on this page.'),
          file: fileName(),
          lang: cfg.lang,
          type: 'application/json;charset=utf-8',
        },
        text()
      );
      if (!r) return null;
      last = { at: Date.now(), name: r.name };
      rec.save();
      return r;
    }

    // ---- reading: a backup, or the file of one of the documents
    function read(t) {
      let d = null;
      try {
        d = JSON.parse(t);
      } catch (e) {
        d = null;
      }
      if (obj(d) === d && d.format === 'page-backup') {
        if (d.v > VERSION) return { newer: true };
        const pages = (Array.isArray(d.pages) ? d.pages : []).filter((p) => obj(p) === p);
        const here = pages.find((p) =>
          p.id && ID ? p.id === ID : nfc(p.file) === nfc(PAGE.split('/').pop()) && nfc(p.title) === nfc(title())
        );
        const what = { saved: Date.parse(d.saved) || 0, settings: obj(d.settings) };
        if (!here) return { other: true, page: { title: (pages[0] || {}).title || '?', saved: what.saved } };
        const from = d.v > 1 ? inDocuments(obj(here.documents), obj(here.parts)) : sideBySide(obj(here.parts));
        return found(from, { title: here.title, saved: what.saved }, what.settings);
      }
      let other = null;
      for (const doc of docs) {
        const D = doc.read(t);
        if (!D) continue;
        if (D.newer) return { newer: true };
        if (!D.parts) continue;
        if (D.other || (doc.shared && lastName(D.path) !== lastName(doc.page))) {
          other = other || { other: true, page: { title: D.title || '?', saved: D.saved } };
          continue; // perhaps the file of another document of this page
        }
        const from = (x) => ({ units: x.doc === doc ? D.parts[x.part.id] : undefined });
        return found(from, { title: D.title || title(), saved: D.saved }, null);
      }
      return other || { none: true };
    }
    // a document several pages share takes any page's file; here the reader picked one: it has to be that document's (its folder may have moved)
    const lastName = (path) => nfc(path).split('/').filter(Boolean).pop();

    // ---- where a part of the page finds its units in a backup: (x: {part, doc}) -> {units, unsure}
    function inDocuments(all, loose) {
      const named = (x) => (x.doc ? obj(all[docName(x.doc)]) : loose)[x.part.id];
      const taken = new Set(parts().map(named));
      return (x) => {
        const own = named(x);
        if (own !== undefined) return { units: own };
        // the part stood in another document when the backup was made
        const moved = [loose, ...Object.values(all)].map((d) => obj(d)[x.part.id]).filter((u) => u && !taken.has(u));
        return { units: moved.length === 1 ? moved[0] : undefined };
      };
    }
    // the first form of the file: of two documents with a part of one name it had only one. It goes where the page has the most of its entries, else to the
    // first, and nothing is removed for it
    function sideBySide(all) {
      return (x) => {
        const units = all[x.part.id];
        const same = parts().filter((y) => y.part.id === x.part.id);
        if (same.length < 2 || obj(units) !== units) return { units: units };
        const known = (y) => Object.keys(obj(y.part.units())).filter((u) => units[u] !== undefined).length;
        const best = same.reduce((a, b) => (known(b) > known(a) ? b : a));
        return { units: best.part === x.part ? units : undefined, unsure: true };
      };
    }
    // the same note, when only its version differs (it was written here again)
    const alike = (p, a, b) => {
      const bare = (x) => (p.kind && obj(x) === x ? Object.assign({}, x, { v: 0, h: 0, was: 0, updated: 0 }) : x);
      return PC.laid.alike(bare(a), bare(b));
    };
    function found(from, page, set) {
      const list = parts()
        .map((x) => Object.assign({}, x, { from: from(x) }))
        .filter((x) => obj(x.from.units) === x.from.units)
        .map((x) => {
          const p = x.part;
          const now = obj(p.units());
          const units = {};
          let away = 0; // units this version of the page has no place for, and unsound ones
          Object.entries(x.from.units).forEach(([u, v]) => {
            const s =
              u === '__proto__' || (now[u] === undefined && p.has && !p.has(u))
                ? undefined
                : p.sound
                  ? p.sound(u, v)
                  : v;
            if (s === undefined) away++;
            else units[u] = s;
          });
          const names = Object.keys(units);
          return {
            part: p,
            doc: x.doc,
            units: units,
            unsure: !!x.from.unsure,
            away: away,
            n: names.length,
            add: names.filter((u) => now[u] === undefined).length,
            differ: names.filter((u) => now[u] !== undefined && !alike(p, now[u], units[u])).length,
            gone: x.from.unsure ? 0 : Object.keys(now).filter((u) => units[u] === undefined).length,
          };
        });
      const some = set && (Object.keys(obj(set.rows)).length || Object.keys(obj(set.shared)).length);
      return { page: page, parts: list, settings: some ? set : null };
    }

    // ---- restoring. 'add': what is missing comes back, what differs stays and goes into the list of Compare…; 'replace': the page as in the backup
    function restore(f, how, o) {
      const before = parts().map((x) => [x, JSON.parse(JSON.stringify(obj(x.part.units())))]);
      const rows = f.settings && o && o.settings ? settings() : null;
      const sum = { added: 0, changed: 0, removed: 0, differ: 0 };
      const listed = [];
      f.parts.forEach((x) => {
        const p = x.part;
        const now = obj(p.units());
        const changes = {};
        Object.keys(x.units).forEach((u) => {
          const M = now[u];
          const B = x.units[u];
          if (M === undefined) {
            changes[u] = B;
            sum.added++;
          } else if (alike(p, M, B)) return;
          else if (how === 'replace') {
            changes[u] = B;
            sum.changed++;
          } else if (p.join) {
            const J = p.join(u, M, B);
            if (PC.laid.alike(J, M)) return;
            changes[u] = J;
            sum.changed++;
          } else if (p.second) {
            if (window.FolderDocument.beside(p, u, B)) sum.added++;
          } else if (x.doc) {
            x.doc.differs(p.id, u, B, f.page.saved);
            listed.push([x.doc, { p: p.id, u: u, x: B }]);
            sum.differ++;
          }
        });
        if (how === 'replace' && !x.unsure)
          Object.keys(now).forEach((u) => {
            if (x.units[u] !== undefined || (p.has && !p.has(u))) return;
            changes[u] = null;
            sum.removed++;
          });
        put(x, changes, 'restore');
      });
      if (rows) setSettings(f.settings);
      sum.undo = () => {
        before.forEach(([x, was]) => {
          const now = obj(x.part.units());
          const changes = {};
          DM.unitNames(now, was).forEach((u) => {
            if (!PC.laid.alike(now[u], was[u])) changes[u] = was[u] === undefined ? null : was[u];
          });
          put(x, changes, 'undo');
        });
        listed.forEach(([doc, entry]) => doc.settle(entry, 'mine'));
        if (rows) setSettings(rows);
      };
      return sum;
    }
    function put(x, changes, why) {
      const names = Object.keys(changes);
      if (!names.length) return;
      x.part.apply(Object.assign({}, changes), why);
      if (x.doc)
        x.doc.renew(
          x.part.id,
          names.filter((u) => changes[u] !== null)
        );
    }
    function setSettings(s) {
      shared().forEach((k) => {
        if (typeof obj(s.shared)[k] !== 'string') return;
        try {
          localStorage.setItem(k, s.shared[k]);
        } catch (e) {
          // no room: the page keeps its own
        }
      });
      const rows = obj(s.rows);
      if (cfg.settings) {
        const own = cfg.settings.values();
        Object.keys(rows).forEach((k) => {
          if (k in own && !PC.laid.alike(own[k], rows[k])) cfg.settings.set(k, rows[k]);
        });
      }
      PC.stored();
      if (cfg.onShared) cfg.onShared();
    }

    return {
      text: text,
      save: save,
      read: read,
      restore: restore,
      fileName: fileName,
      lang: lang,
      last: () => last,
      counts: () => parts().map((x) => ({ part: x.part, n: Object.keys(obj(x.part.units())).length })),
    };
  }

  return { create: create };
})();
