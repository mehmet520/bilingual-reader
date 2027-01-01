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
    label: (id) => (items[id] && items[id].place) || id,
    newer: (mine, theirs) =>
      mine.updated > theirs.updated ? 'mine' : mine.updated < theirs.updated ? 'theirs' : 'both',
  };
}
