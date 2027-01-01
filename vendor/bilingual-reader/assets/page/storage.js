// What this browser keeps: simple values (store, FK: the key of this file) and the page's name for the shared modules (PAGE). RESET: what Reset and Clear read
// again (reset.js runs it).

// Read marks, reading position, folded modules and corrections belong to the file: in Edge all file:// pages share the same
// storage; texts with the same id (a0-0) showed as read in another file too. Preferences (language, text size) are shared.
// In a reader page (web/) all files open at the same address; ?f=<file name> in the address tells them apart.
// A name typed with a combined letter (macOS hands over ü as u and two dots) is the same file as the one with a single letter.
const WEBF = (new URLSearchParams(location.search).get('f') || '').normalize('NFC');
const FKP =
    'f:' +
    location.pathname.replace(/[^%\/](?:%CC%[89AB][0-9A-F]|%CD%[89A][0-9A-F])+/gi, (m) => {
      try {
        return encodeURIComponent(decodeURIComponent(m).normalize('NFC'));
      } catch (e) {
        return m;
      }
    }) +
    WEBF +
    ':',
  FK = (k) => FKP + k;
{
  const old = 'f:' + location.pathname + (new URLSearchParams(location.search).get('f') || '') + ':';
  if (old !== FKP)
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith(old))
        .forEach((k) => {
          const to = FKP + k.slice(old.length);
          if (localStorage.getItem(to) === null) {
            localStorage.setItem(to, localStorage.getItem(k));
            localStorage.removeItem(k);
          }
        });
    } catch (e) {}
}
const store = {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch (e) {}
  },
  remove: (k) => {
    try {
      localStorage.removeItem(k);
    } catch (e) {}
  },
};
// a stored list; one that cannot be read counts as empty, it does not stop the page
function savedList(k) {
  try {
    const a = JSON.parse(store.get(k) || '[]');
    return Array.isArray(a) ? a : [];
  } catch (e) {
    return [];
  }
}
// The same for the modules, which know a page by its path alone: in a reader page each file has its own notes, Scratchpad, timer, fold state and choices.
// What the files kept together until now is copied into each file once, and the shared copy stays: nobody can tell any more which file it came from
const PAGE = PC.pagePath() + (WEBF ? '?f=' + WEBF : '');
if (WEBF)
  try {
    const DONE = 'reading-page.webFiles',
      done = savedList(DONE),
      a = 'reading-page@' + PC.pagePath() + '.';
    if (!done.includes(PAGE)) {
      Object.keys(localStorage)
        .filter((k) => k.startsWith(a) && !k.endsWith('.timer'))
        .forEach((k) => {
          const to = 'reading-page@' + PAGE + '.' + k.slice(a.length);
          if (localStorage.getItem(to) === null) localStorage.setItem(to, localStorage.getItem(k));
        });
      localStorage.setItem(DONE, JSON.stringify(done.concat(PAGE)));
    }
  } catch (e) {}

// Reset All Settings… and Clear This File's Browser Data… (ÖNERİ-280): the keys are removed, then every setting is read again and applied
// in place by the same code as a change by hand (no reload: a moved file reloads as "File not found"); f(true): Clear…, what the reader made goes too
const RESET = [];
// keys of the storage that are no rows of the settings module and go with Reset All Settings…: names or patterns
const RESETKEYS = [];
