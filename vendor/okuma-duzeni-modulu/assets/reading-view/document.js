// document.js - the read marks as a part of the page's document in the chosen folder

// for doc.part() of klasordeki-belge-modulu: a unit is a section, its value true. The tool says when one changed: RV.on('read', doc.changed)
function part() {
  return {
    id: 'read',
    order: 1,
    title: (l) => PC.T(TEXT, 'Sections read', null, l),
    named: (n, l) => PC.T(TEXT, n === 1 ? '1 read mark' : '{n} read marks', { n: n }, l),
    units: () => Object.fromEntries(secs.filter((s) => isRead(s.id)).map((s) => [s.id, true])),
    has: (u) => !!byId(u),
    sound: (u, v) => (v ? true : undefined),
    apply: (changes) => Object.keys(changes).forEach((u) => markRead(u, !!changes[u])),
    label: (u) => RV.title(u) || u,
    md: () =>
      secs
        .filter((s) => isRead(s.id))
        .map((s) => '- ' + (titleOf(s) || s.id))
        .join('\n'),
  };
}
