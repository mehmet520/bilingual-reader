// file-part.js - the page's part of the notes file

function placesMd() {
  return kept()
    .map(function (n) {
      return (
        '### ' +
        (n.place || mt('Note')) +
        (n.lost ? ' (' + mt('place not found') + ')' : '') +
        '\n\n> ' +
        String(n.quote).replace(/\n/g, '\n> ') +
        (n.text && n.text.trim() ? '\n\n' + n.text.trim() : '') +
        '\n\n<sub>' +
        dateStr(n.updated || n.created) +
        (n.anchor ? ' · #' + n.anchor : '') +
        '</sub>'
      );
    })
    .join('\n\n');
}
// the page's part of the notes file: a unit is a note, its name the note's id
doc.part({
  id: 'notes',
  order: 1,
  title: function (l) {
    return PC.T(TEXT, 'Sticky Notes', null, l);
  },
  named: function (n, l) {
    return n === 1 ? PC.T(TEXT, '1 sticky note', null, l) : PC.T(TEXT, '{n} sticky notes', { n: n }, l);
  },
  label: function (u, l) {
    var n = byId(u);
    return (n && n.place) || PC.T(TEXT, 'Sticky Note', null, l);
  },
  show: textOf,
  md: placesMd,
  // the notes in the file (DocumentMarks): under the place its words and the date, then the text, which a person may change there
  file: {
    text: 'text',
    title: 'place',
    quote: 'quote',
    heading: function (u, x, l) {
      return x.place || PC.T(TEXT, 'Note', null, l);
    },
    lead: function (u, x, l) {
      var n = byId(u);
      return (
        x.quote +
        '\n\n*' +
        (n && n.lost ? PC.T(TEXT, 'place not found', null, l) + ' · ' : '') +
        new Date(x.updated || x.created || 0).toLocaleString(l, { dateStyle: 'medium', timeStyle: 'short' }) +
        '*'
      );
    },
    sort: function (names) {
      var order = sorted().map(function (n) {
        return n.id;
      });
      return names.slice().sort(function (a, b) {
        return order.indexOf(a) - order.indexOf(b);
      });
    },
    fromHand: NotesFile.unescape,
    // written into the file by a person: a note of the page when it has a quotation that stands on the page
    fresh: function (s) {
      if (!s.quote || !s.text) return null;
      var n = { id: s.unit, quote: s.quote, text: s.text, anchor: '', offset: 0, created: s.at, updated: s.at },
        range = resolve(n);
      if (!range) return null;
      var at = placeOf(range, s.quote);
      return Object.assign(n, {
        anchor: at.anchor,
        offset: at.offset,
        before: at.before,
        after: at.after,
        place: s.title || at.place,
      });
    },
  },
  units: function () {
    var o = {};
    notes.forEach(function (n) {
      if (!empty(n)) o[n.id] = bare(n);
    });
    return o;
  },
  sound: function (u, x) {
    return outside(x) || undefined;
  },
  // a text changed without its version (a page of an earlier version, a person): a version of its own
  kind: function (u, x) {
    return kind(sane(bare(x)) || {});
  },
  stamp: function (u, x, v) {
    return Object.assign({}, x, { v: v, h: textHash(textOf(x)) });
  },
  // a file without the page's name: this page's when a note's words stand on it
  knows: function (u, x) {
    var n = outside(x);
    return !!n && !!resolve(n);
  },
  second: function (u, x) {
    var c = secondOf(outside(x), 'from the notes file');
    take([c]);
    came();
    return c.id;
  },
  apply: function (changes) {
    var gone = [],
      list = [];
    Object.keys(changes).forEach(function (u) {
      var m = changes[u] === null ? null : outside(changes[u]);
      if (m) list.push(m);
      else if (changes[u] === null) gone.push(u);
    });
    notes = notes.filter(function (n) {
      if (gone.indexOf(n.id) < 0) return true;
      delete ranges[n.id];
      return false;
    });
    take(list);
    came();
  },
  load: load,
});
file.parts.notes = true;
file.parts.toScratch = function (r) {
  return toScratch(r);
}; // the scratch pad's ⇧ S uses the place notes' place names
doc.on('state', function () {
  drawLists();
});
function download() {
  doc.download();
}
