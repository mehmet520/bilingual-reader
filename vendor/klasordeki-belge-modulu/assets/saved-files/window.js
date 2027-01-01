// window.js - the window Saving and Backup…, what its buttons do

function draw() {
  const s = state();
  const byHand = s === 'downloads' || !can();
  const n = docs.reduce((k, d) => k + d.conflicts().length, 0);
  const first = s === 'paused' ? 'resume' : byHand ? 'down' : s === 'none' || s === 'missing' ? 'choose' : 'save'; // the one filled button
  const b = (id, label) => button(id, label, id === first ? 'fd-primary' : '');
  const last = backup && backup.last();
  return (
    '<section><h3>' +
    esc(T('Folder')) +
    '</h3><p>' +
    esc(status()) +
    '</p>' +
    files() +
    '<div class="fd-b pc-hits">' +
    (s === 'paused' ? b('resume', T('Resume Saving…')) : '') +
    (s === 'live' || s === 'failed' ? b('save', T('Save Now')) : '') +
    (byHand ? b('down', T('Save to Downloads')) : '') +
    (can() ? b('choose', T('Choose Folder…')) : '') +
    '</div></section>' +
    (n
      ? '<section><h3>' +
        esc(T('Changed here and elsewhere')) +
        '</h3><p>' +
        esc(n === 1 ? T('The texts differ in 1 place.') : T('The texts differ in {n} places.', { n: n })) +
        '</p><div class="fd-b pc-hits">' +
        button('compare', T('Compare…')) +
        '</div></section>'
      : '') +
    (backup
      ? '<section><h3>' +
        esc(T('Backup')) +
        '</h3><p>' +
        esc(T('One file with everything you made on this page, also what stays in this browser only.')) +
        '</p><p>' +
        esc(last ? T('Last backup: {date}', { date: date(last.at, lang()) }) : T('No backup yet.')) +
        '</p><div class="fd-b pc-hits">' +
        button('backup', T('Back Up This Page…')) +
        button('restore', T('Restore from Backup…')) +
        '</div></section>'
      : '')
  );
}
// the line under "Folder" is drawn again and is no live region: what a button of the window has done is said; saving that stops by itself has a notice of the document
const sayState = (ok) => ok && PC.say(status(), { lang: lang() });
const run = {
  resume: () => Promise.resolve(place.resume()).then(sayState),
  choose: () => Promise.resolve(place.choose()).then(sayState),
  save: () =>
    Promise.all(docs.map((d) => d.sync())).then(() => {
      if (state() === 'live' && docs.every((d) => !d.waiting()))
        PC.notify(T('Saved in “{f}”.', { f: place.name() }), { lang: lang() });
      else sayState(true);
    }),
  down: () =>
    Promise.all(docs.map((d) => d.download())).then(() =>
      PC.notify(
        docs.length === 1 ? T('1 file saved in Downloads.') : T('{n} files saved in Downloads.', { n: docs.length }),
        {
          lang: lang(),
        }
      )
    ),
  compare: () => compare(docs),
  backup: () => back(),
  restore: () => pick(),
};
function open() {
  if (w) return w;
  w = live(
    {
      title: () => api.label().replace(/\s*…$/, ''),
      buttons: () => [['close', T('Close')]],
      run: (what) => run[what] && run[what](),
      onClose: () => (w = null),
    },
    draw
  );
  return w;
}
