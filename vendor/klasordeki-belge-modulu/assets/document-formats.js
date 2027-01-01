// document-formats.js - how a document stands in its file (klasordeki-belge-modulu): a text a person or an AI can read, and one line at its end the page
// reads back: <!-- name {data} -->. The line is the last sound one of its kind, so a note or an answer may quote such a line itself; "--" in it is written
// "-\u002d", so that it never ends the comment. The data of every format becomes the same object:
//   {id, path, title: whose file it is; saved: when it was written (ms); parts: {part: {unit: value}}; versions: {part: {unit: {v, h}}};
//    deleted: {part: {unit: {at, v, h, w}}}; md: the hash of the readable text as it was written, null when the writer did not say; readable: that text now}
// Formats: 'page-data' (any parts), 'json' (the same without a readable text, the whole file is the data), 'study-page-answers' (the answers of a study
// page) and 'page-notes' (the notes module's file). The last two are as earlier versions write them, with fields added: pages built before go on reading
// them, and what those leave out when they write is taken as not said, never as deleted. One global: DocumentFormats; needs DocumentMerge and DocumentMarks
// The notes file is of the kind a person may edit (document-marks.js); its earlier forms, which had every text in the last line too, are read here
var DocumentFormats = (function () {
  'use strict';
  const DM = window.DocumentMerge;
  const V = DM.version;
  const obj = DM.obj;
  const time = (x) => (typeof x === 'number' ? x : Date.parse(x) || 0);

  // the readable text's hash: line ends and spaces at the end of a line, which editors change by themselves, do not count
  const readableHash = (text) =>
    DM.hash(
      String(text || '')
        .replace(/\r/g, '')
        .split('\n')
        .map((l) => l.trimEnd())
        .join('\n')
        .trim()
    );

  // the last sound line <!-- name [v1] {…} --> of one of these names: {name, v, data, readable} or null
  function lastLine(text, names) {
    const L = String(text || '').split('\n');
    const re = new RegExp('^<!-- (' + names.join('|') + ')(?: v(\\d+))? (\\{.*\\}) -->\\s*$');
    for (let i = L.length - 1; i >= 0; i--) {
      const m = L[i].startsWith('<!-- ') && L[i].match(re);
      if (!m) continue;
      try {
        const data = JSON.parse(m[3]);
        if (obj(data) !== data) continue;
        L.splice(i, 1);
        return { name: m[1], v: +(m[2] || 0), data: data, readable: L.join('\n') };
      } catch (e) {
        // an earlier line may be sound
      }
    }
    return null;
  }
  const line = (name, data) => '<!-- ' + name + ' ' + JSON.stringify(data).replace(/--/g, '-\\u002d') + ' -->';

  // ---- names of deleted units: {part: {unit: {at, v, h, w}}} and as they stand in a file, deleted {…: time} and deletedSeen {…: {v, h, w}}
  function namesIn(deleted, seen) {
    const out = {};
    Object.keys(obj(deleted)).forEach((p) => {
      const n = V.names(deleted[p], obj(seen)[p]);
      if (Object.keys(n).length) out[p] = n;
    });
    return out;
  }
  // w, the hashes of earlier texts the deletion knew beside h: a list. one: the notes module's file has room for a single one, the text before the first version
  function namesOut(data, deleted, one) {
    const at = {};
    const seen = {};
    Object.keys(obj(deleted)).forEach((p) =>
      Object.keys(deleted[p]).forEach((u) => {
        const g = deleted[p][u];
        (at[p] = at[p] || {})[u] = g.at;
        if (g.v || g.h) (seen[p] = seen[p] || {})[u] = { v: g.v, h: g.h, w: one ? [].concat(g.w || [])[0] : g.w };
      })
    );
    if (Object.keys(at).length) data.deleted = at;
    if (Object.keys(seen).length) data.deletedSeen = seen;
    return data;
  }
  const filled = (o) => {
    const out = {};
    Object.keys(obj(o)).forEach((p) => {
      if (obj(o[p]) === o[p] && Object.keys(o[p]).length) out[p] = o[p];
    });
    return Object.keys(out).length ? out : undefined;
  };

  const NEWEST = 1; // of 'page-data' and 'json'
  function fromData(d, v, readable) {
    if (v > NEWEST) return { newer: true };
    const parts = {};
    Object.keys(obj(d.parts)).forEach((p) => (parts[p] = obj(d.parts[p])));
    return {
      id: d.id || null,
      path: d.page || null,
      title: d.title || null,
      saved: time(d.saved),
      parts: parts,
      versions: obj(d.versions),
      deleted: namesIn(d.deleted, d.deletedSeen),
      md: d.md || null,
      readable: readable,
    };
  }
  const toData = (D) =>
    namesOut(
      {
        id: D.id || undefined,
        page: D.path,
        title: D.title,
        saved: new Date(D.saved).toISOString(),
        md: D.md || undefined,
        parts: D.parts,
        versions: filled(D.versions),
      },
      D.deleted
    );

  const F = {};
  F['page-data'] = {
    read: (text) => {
      const l = lastLine(text, ['page-data']);
      return l && l.v ? fromData(l.data, l.v, l.readable) : null;
    },
    write: (D, readable) => readable + '\n\n' + line('page-data v' + NEWEST, toData(D)) + '\n',
  };
  F.json = {
    plain: true,
    read: (text) => {
      try {
        const d = JSON.parse(text);
        return obj(d) === d && d.format === 'page-data' ? fromData(d, d.v || 1, '') : null;
      } catch (e) {
        return null;
      }
    },
    write: (D) => JSON.stringify(Object.assign({ format: 'page-data', v: NEWEST }, toData(D)), null, 1) + '\n',
  };

  // ---- the answers of a study page: one part, 'answers', whose units are the answer fields. Its names of deleted answers have no part above them
  const ANSWERS = 'answers';
  F['study-page-answers'] = {
    parts: [ANSWERS],
    read: (text) => {
      let l = lastLine(text, ['study-page-answers', 'lernseite-answers']);
      if (!l) {
        // an older file whose data stands on several lines
        const m = String(text || '').match(/<!-- (?:study-page|lernseite)-answers (\{[\s\S]*\}) -->/);
        try {
          l = m && { data: JSON.parse(m[1]), readable: text.replace(m[0], '') };
        } catch (e) {
          l = null;
        }
      }
      const d = l && l.data;
      if (!d || obj(d.values) !== d.values) return null;
      const values = {};
      Object.keys(d.values).forEach((u) => {
        if (String(d.values[u] == null ? '' : d.values[u]).trim()) values[u] = String(d.values[u]);
      });
      return {
        id: d.id || d.store || null,
        path: d.path || null,
        title: d.page || null,
        saved: time(d.saved),
        parts: { [ANSWERS]: values },
        versions: { [ANSWERS]: obj(d.versions) },
        deleted: namesIn({ [ANSWERS]: obj(d.deleted) }, { [ANSWERS]: obj(d.deletedSeen) }),
        md: d.md || null,
        readable: l.readable,
      };
    },
    write: (D, readable) => {
      const names = namesOut({}, D.deleted);
      const data = {
        type: 'answers',
        page: D.title,
        store: D.id || undefined,
        path: D.path,
        saved: new Date(D.saved).toISOString(),
        md: D.md || undefined,
        values: obj(D.parts[ANSWERS]),
        versions: (filled(D.versions) || {})[ANSWERS],
        deleted: obj(names.deleted)[ANSWERS],
        deletedSeen: obj(names.deletedSeen)[ANSWERS],
      };
      return readable + '\n\n' + line('study-page-answers', data) + '\n';
    },
  };

  // ---- the notes file: the parts 'notes' (sticky notes: a list, a note's name is its id) and 'scratch' (the Scratchpad: {notes: a list}, the name is the
  // uid, "~<number>" for a note of an earlier version). Each note carries its version itself. Parts of other modules stand there as they are
  const padName = (n) => String(n.uid || '~' + n.id);
  const list = (a, name) => {
    const out = {};
    (Array.isArray(a) ? a : []).forEach((n) => {
      if (obj(n) === n && name(n)) out[name(n)] = n;
    });
    return out;
  };
  const shapes = {
    notes: { from: (x) => list(x, (n) => n.id && String(n.id)), to: (u) => Object.values(u) },
    scratch: { from: (x) => list(obj(x).notes, padName), to: (u) => ({ notes: Object.values(u) }) },
  };
  const formerNotes = {
    read: (text) => {
      const l = lastLine(text, ['page-notes', 'study-page-notes']);
      if (!l) return null;
      const d = l.data;
      const D = { id: d.id || null, path: d.page || null, title: d.title || null, saved: time(d.saved) };
      Object.assign(D, { parts: {}, versions: {}, md: d.md || null, readable: l.readable });
      D.deleted = namesIn(d.deleted, d.deletedSeen);
      if (l.name === 'study-page-notes') {
        // the notepad of a study page before the notes module: its notes are Scratchpad notes
        Object.assign(D, { id: d.store || null, path: null, title: d.page || null });
        D.parts.scratch = list(
          (Array.isArray(d.notes) ? d.notes : []).map(
            (n) => obj(n) === n && { id: n.id, name: String(n.name || ''), md: String(n.text || '') }
          ),
          padName
        );
      } else if (l.v > 2) return { newer: true };
      else if (l.v === 1) D.parts.notes = shapes.notes.from(d.notes);
      else
        Object.keys(obj(d.sections)).forEach(
          (p) => (D.parts[p] = shapes[p] ? shapes[p].from(d.sections[p]) : d.sections[p])
        );
      return D;
    },
  };
  // a format whose texts stand in the readable part alone. o: name and v of its last line, word of its marks, old(text) of its earlier forms
  const marked = (o) =>
    window.DocumentMarks.format(
      Object.assign(
        {
          lastLine: lastLine,
          line: line,
          readableHash: readableHash,
          head: (D) => ({ page: D.path, id: D.id || undefined, title: D.title, saved: D.saved }),
          body: (d) => ({ id: d.id || null, path: d.page || null, title: d.title || null, saved: time(d.saved) }),
          named: (d) => namesIn(d.deleted, d.deletedSeen),
          names: (data, deleted) => namesOut(data, deleted, true),
          oldTop: /^(Page|Sayfa|Seite|Saved|Kaydedildi|Gespeichert): /,
        },
        o
      )
    );
  F['page-notes'] = marked({ name: 'page-notes', v: 3, word: 'note', old: formerNotes.read });

  return { formats: F, marked: marked, readableHash: readableHash, lastLine: lastLine, line: line };
})();
