// restore-question.js - the question before a backup is restored

const leftOut = (x) => T('{what}: {n}', x);
function question(f, name) {
  const no = (s, v) => PC.notify(T(s, v), { stay: true, lang: lang() });
  if (f.none) return no('{name} is neither a backup nor a file of this page.', { name: name });
  if (f.newer)
    return no('{name} was written by a newer version of this page. Open the newer page to restore it.', {
      name: name,
    });
  if (f.other) return no('{name} belongs to another page: “{title}”.', { name: name, title: f.page.title });
  const sum = (k) => f.parts.reduce((n, x) => n + x[k], 0);
  const pick = { how: 'add', settings: false };
  const row = (type, value, head, small, on) =>
    '<label class="fd-o"><input type="' +
    type +
    '" name="fd-' +
    type +
    '" value="' +
    value +
    '"' +
    (on ? ' checked' : '') +
    '><span><b>' +
    esc(head) +
    '</b><span class="pc-hint">' +
    esc(small) +
    '</span></span></label>';
  const draw = () => {
    const list = f.parts
      .filter((x) => x.n)
      .map(
        (x) =>
          '<li>' +
          esc(named(x.part, x.n, lang())) +
          (x.n && !x.add && !x.differ ? ' <span class="fd-n">(' + esc(T('the same as here')) + ')</span>' : '') +
          '</li>'
      );
    return (
      '<p>' +
      esc(
        f.page.saved
          ? T('“{file}”, saved {date}, has:', { file: name, date: date(f.page.saved, lang()) })
          : T('“{file}” has:', { file: name })
      ) +
      '</p><ul class="pc-list">' +
      list.join('') +
      (f.others.length
        ? '<li>' +
          esc(
            f.others.length === 1
              ? T('1 other text for Compare…')
              : T('{n} other texts for Compare…', { n: f.others.length })
          ) +
          '</li>'
        : '') +
      (list.length || f.left.length || f.others.length
        ? ''
        : '<li>' + esc(T('Nothing: the page was empty.')) + '</li>') +
      f.left
        .map(
          (x) =>
            '<li>' +
            esc(leftOut(x)) +
            ' <span class="fd-n">(' +
            esc(T('no place on this page, left out')) +
            ')</span></li>'
        )
        .join('') +
      '</ul>' +
      '<div role="radiogroup" aria-label="' +
      esc(T('How to restore')) +
      '">' +
      row(
        'radio',
        'add',
        T('Add what is missing here'),
        T('Added: {add}. Nothing on this page is changed or removed.', { add: sum('add') }) +
          (sum('differ')
            ? ' ' +
              T('Texts that differ: {differ}. Compare… will then show the ones of the backup too.', {
                differ: sum('differ'),
              })
            : ''),
        pick.how === 'add'
      ) +
      row(
        'radio',
        'replace',
        T('Bring this page back to the backup'),
        T('Added: {add}. Changed: {differ}. Removed, because the backup does not have it: {gone}.', {
          add: sum('add'),
          differ: sum('differ'),
          gone: sum('gone'),
        }) +
          (f.missing.length
            ? ' ' +
              T('The backup does not say what was there, so it stays: {list}.', {
                list: f.missing.map(leftOut).join(', '),
              })
            : ''),
        pick.how === 'replace'
      ) +
      '</div>' +
      // a choice of its own, not a third way
      (f.settings
        ? '<div class="fd-also">' +
          row(
            'checkbox',
            'settings',
            T('Settings and themes too'),
            T('They apply to the other pages in this browser as well.'),
            pick.settings
          ) +
          '</div>'
        : '')
    );
  };
  const q = live(
    {
      title: () => T('Restore from Backup'),
      kind: 'choice',
      buttons: () => [
        ['cancel', T('Cancel')],
        ['restore', T('Restore')],
      ],
      main: 'restore', // with Undo in its notice
      onClose: (v) => {
        if (v !== 'restore') return;
        const r = backup.restore(f, pick.how, { settings: pick.settings });
        const s =
          pick.how === 'replace'
            ? f.page.saved
              ? T('This page is as in the backup of {date}.', { date: date(f.page.saved, lang()) })
              : T('This page is as in “{file}”.', { file: name })
            : T('Restored from the backup: {n}.', { n: r.added + r.changed });
        PC.notify(
          s +
            (r.differ === 1
              ? ' ' + T('1 place differs: Compare… shows both texts.')
              : r.differ
                ? ' ' + T('{n} places differ: Compare… shows both texts.', { n: r.differ })
                : '') +
            (pick.how === 'replace' && f.missing.length
              ? ' ' +
                T('The backup does not say what was there, so it stays: {list}.', {
                  list: f.missing.map(leftOut).join(', '),
                })
              : '') +
            (r.left.length
              ? ' ' +
                T('Left out, because this page has no place for it: {list}.', {
                  list: r.left.map(leftOut).join(', '),
                })
              : ''),
          {
            stay: true,
            lang: lang(),
            undo: () => r.undo(),
            action: undefined,
          }
        );
        redraw();
      },
    },
    draw
  );
  q.el.addEventListener('change', (e) => {
    if (e.target.type === 'radio') pick.how = e.target.value;
    else pick.settings = e.target.checked;
  });
  return q;
}
