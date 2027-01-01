// compare.js - the window of Compare…

function compare(docs) {
  docs = docs ? [].concat(docs) : ALL;
  const lang = () => docs[0].lang();
  const T = (s, v) => text(s, v, lang());
  const list = () => docs.flatMap((d) => d.conflicts().map((c) => Object.assign(c, { doc: d })));
  if (!list().length) return PC.notify(T('Nothing is left to compare.'), { lang: lang() });
  let rows = list();
  // both texts of a place as they are shown: another tab, the file or the reader may change them while the window is open
  const sign = (c) => JSON.stringify([c.doc.key, c.part.id, c.unit, shown(c.part, c.mine), shown(c.part, c.theirs)]);
  const where = (c) => JSON.stringify([c.doc.key, c.part.id, c.unit]);
  const CHANGED = 'This text changed while the window was open. Here it is as it is now.';
  const since = new Set(); // the places whose text changed while the window was open
  function look() {
    const now = list();
    if (now.map(sign).join() === rows.map(sign).join()) return;
    const was = new Set(rows.map(sign));
    const known = new Set(rows.map(where));
    const changed = now.filter((c) => !was.has(sign(c)) && known.has(where(c)));
    changed.forEach((c) => since.add(where(c)));
    rows = now;
    // the line stands in what is drawn again: a screen reader is told here
    if (changed.length) PC.say(T(CHANGED) + ' ' + changed.map((c) => c.label).join(', '), { lang: lang() });
    if (rows.length) w.redraw();
    else w.close();
  }
  // where this page's text stands, and where the other one came from: each under its own text
  const here = (c) =>
    c.mine === undefined
      ? ''
      : c.doc.folder.state() === 'none'
        ? T('In this browser only')
        : c.written
          ? T('In “{file}”', { file: c.doc.fileName() })
          : T('Not in “{file}” yet; it stays in this browser.', { file: c.doc.fileName() });
  // the same said of all of them, above the list
  const top = () => {
    const mine = rows.filter((c) => c.mine !== undefined);
    if (mine.length && mine.every((c) => c.doc.folder.state() === 'none'))
      return T(
        'The text on this page is in this browser only. Choose for each place which one stays; what you do not decide stays in this list.'
      );
    if (mine.every((c) => c.doc.folder.state() !== 'none' && c.written))
      return T(
        'The text on this page is in the file. Choose for each place which one stays; what you do not decide stays in this list.'
      );
    return T(
      'Under each text it says where it is. Choose for each place which one stays; what you do not decide stays in this list.'
    );
  };
  const there = (c) =>
    c.filed
      ? T('In “{file}”, under the text of this page', { file: c.doc.fileName() })
      : c.copy
        ? T('Saved {date} in “{file}”', { date: date(c.at, lang()), file: c.copy })
        : c.backup
          ? T('From the backup of {date}. It stays in this list until you choose.', { date: date(c.backup, lang()) })
          : c.at
            ? T('It was on this page until {date} and stays in this list until you choose.', {
                date: date(c.at, lang()),
              })
            : '';
  // a text and its button are named with the place they belong to: "Keep This, 5.1 Why …"; a list of places has many of each
  const side = (head, value, from, i, which, label, tip) => {
    const id = (k) => 'fd-' + k + '-' + which + i;
    return (
      '<div class="fd-side"><h4 id="' +
      id('h') +
      '">' +
      esc(head) +
      '</h4><div class="fd-text" tabindex="0" role="group" id="' +
      id('t') +
      '" aria-labelledby="' +
      id('h') +
      ' fd-q-' +
      i +
      '" aria-describedby="' +
      id('s') +
      '">' +
      (value === '' ? '<i>' + esc(T('(empty)')) + '</i>' : esc(value)) +
      '</div><p class="pc-hint" id="' +
      id('s') +
      '">' +
      esc(from) +
      '</p><button type="button" class="pc-hit" id="' +
      id('b') +
      '" data-do="' +
      which +
      '" data-i="' +
      i +
      '" aria-labelledby="' +
      id('b') +
      ' fd-q-' +
      i +
      '" aria-describedby="' +
      id('s') +
      '" title="' +
      esc(tip) +
      '">' +
      esc(label) +
      '</button></div>'
    );
  };
  const w = live(
    {
      title: () => T('Changed here and elsewhere'),
      onClose: () => clearInterval(timer),
      className: 'fd-wide',
      focus: 'h2', // read from its beginning
      buttons: () => [['close', T('Close')]],
      run: (what, b) => {
        const c = rows[+b.dataset.i];
        if (!c) return;
        // a text that is another one than the window shows was neither chosen nor given up: shown first
        if (!list().some((x) => sign(x) === sign(c))) return look();
        const undo = c.doc.settle(c.entry, what);
        if (what === 'theirs')
          PC.notify(T('The other text is on this page now: {what}', { what: c.label }), { lang: lang(), undo: undo });
        rows = list();
        if (rows.length) return w.redraw();
        w.close();
        if (what === 'mine') PC.notify(T('Everything is compared.'), { lang: lang() });
      },
    },
    () =>
      '<p>' +
      esc(top()) +
      '</p>' +
      rows
        .map(
          (c, i) =>
            '<section class="fd-c" role="group" aria-labelledby="fd-q-' +
            i +
            '"><h3 id="fd-q-' +
            i +
            '">' +
            esc(c.label) +
            '</h3>' +
            (since.has(where(c)) ? '<p class="pc-hint">' + esc(T(CHANGED)) + '</p>' : '') +
            '<div class="fd-pair">' +
            side(
              T('On this page'),
              shown(c.part, c.mine),
              here(c),
              i,
              'mine',
              T('Keep This'),
              T('Keeps the text of this page')
            ) +
            side(
              T('The other text'),
              shown(c.part, c.theirs),
              there(c),
              i,
              'theirs',
              T('Use the Other'),
              T('Puts the other text on this page')
            ) +
            '</div></section>'
        )
        .join('')
  );
  const timer = setInterval(look, 500);
  return w;
}
