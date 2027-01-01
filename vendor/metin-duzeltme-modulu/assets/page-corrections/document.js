// document.js - a part of the page's document in the chosen folder

// the records as a part of the page's document in the chosen folder (klasordeki-belge-modulu: doc.part, doc.output)
function part() {
  return {
    id: 'corrections',
    order: 3,
    title: (l) => PC.T(TEXT, 'Corrections', null, l),
    named: (n, l) => PC.T(TEXT, n === 1 ? '1 correction or flag' : '{n} corrections and flags', { n: n }, l),
    md: () =>
      listed()
        .map(
          (x) =>
            `- ${placeNow(x) ? placeNow(x) + ': ' : ''}${x.kind === 'edit' ? `“${x.old}” → “${x.new}”` : `⚑ “${quoteOf(x)}”`}${[
              reasonText(x),
              x.note,
            ]
              .filter(Boolean)
              .map((t) => ' · ' + t)
              .join('')}`
        )
        .join('\n'),
    units: () => items,
    apply: (changes) => {
      for (const id of Object.keys(changes)) {
        const x = changes[id] && sound(id, changes[id]);
        if (x) items[id] = x;
        else if (!changes[id]) delete items[id];
      }
      rec.save();
      refresh();
    },
    has: () => true,
    sound: (id, v) => {
      const x = sound(id, v);
      return x && x.done && Date.now() - Date.parse(x.done.at) > KEEP_DONE ? undefined : x;
    },
    busy: (id) => open() && !!cur && cur.x.id === id,
    // Compare… and the notices of the document: the section alone names two corrections in it alike
    label: (id) => {
      const x = items[id];
      if (!x) return id;
      const at = placeNow(x);
      return (at ? at + ' · ' : '') + short(quoteOf(x), 50);
    },
    // what Compare… shows of a record: the text as corrected or the flagged words, then the reason and the note
    show: (x) =>
      [x.kind === 'edit' ? x.new : '⚑ ' + (x.quote || x.old), reasonText(x), x.note].filter(Boolean).join('\n'),
    newer: (mine, theirs) =>
      mine.updated > theirs.updated ? 'mine' : mine.updated < theirs.updated ? 'theirs' : 'both',
  };
}
