// What this browser keeps: simple values (store, FK: the key of this file), the page's name for the shared modules (PAGE), and the reader's own records
// (kept: two open tabs are laid together; laid, laidSet, refill, mendList, mendRec). RESET: what Reset and Clear read again (reset.js runs it).
// Uses: PC.record, note and T.

// Read marks, reading position, folded modules and flags belong to the file: in Edge all file:// pages share the same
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

// What the reader made (read marks, flags, text edits, palettes) is a record of the page core (PC.record): two open tabs are laid together before every write and
// at once when the other one writes, what cannot be read is kept aside, a full storage is said. what: its name in the notices, copy: a button that saves it another way.
// save(true): the page's own writing at its opening, which says nothing when it is not kept
const KEPTN = {},
  UNREAD = new Set();
function notKept(what, copy) {
  const w = what();
  if (KEPTN[w] && KEPTN[w].el.isConnected) return;
  KEPTN[w] = note(
    T(
      'Not kept in this browser (its storage is full or blocked): {what}. The change stays until this page is closed.',
      { what: w }
    ),
    true,
    copy ? { action: { label: T(copy[0]), run: () => byId(copy[1]).click() } } : {}
  );
}
function kept(key, o) {
  const rec = PC.record(
    key,
    Object.assign(
      {
        unreadable: () => {
          UNREAD.add(o.what);
          setTimeout(() => {
            rec.save();
            if (UNREAD.size)
              note(
                T('Some of what this browser had kept could not be read; it was kept aside: {what}.', {
                  what: [...new Set([...UNREAD].map((f) => f()))].join(', '),
                }),
                true
              );
            UNREAD.clear();
          }, 0);
        },
      },
      o
    )
  );
  return {
    load: rec.load,
    save: (quiet) => {
      const ok = rec.save();
      if (!ok && !quiet) notKept(o.what, o.copy);
      return ok;
    },
  };
}
// Three states laid together by key: mine as this page has it, was as it last read or wrote it, theirs as it is stored now. What was changed or removed here stays
// so, the rest is theirs; both(k, m, w, t): changed on both sides and not alike (mine stays, or what it returns)
const alike = (a, b) => JSON.stringify(a) === JSON.stringify(b),
  asMap = (a) => Object.fromEntries((a || []).map((k) => [k, 1]));
function laid(mine, was, theirs, both) {
  const o = {};
  new Set([theirs, was, mine].flatMap((x) => Object.keys(x))).forEach((k) => {
    const m = mine[k],
      w = was[k],
      t = theirs[k];
    let v = alike(m, w) ? t : m;
    if (both && !alike(m, w) && !alike(t, w) && !alike(m, t)) {
      const b = both(k, m, w, t);
      if (b !== undefined) v = b;
    }
    if (v !== undefined) o[k] = v;
  });
  return o;
}
function refill(o, by) {
  Object.keys(o).forEach((k) => {
    if (!(k in by)) delete o[k];
  });
  return Object.assign(o, by);
}
function laidSet(S, was, theirs) {
  const o = laid(asMap([...S]), asMap(was), asMap(theirs));
  S.clear();
  Object.keys(o).forEach((k) => S.add(k));
}
const isRec = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
// the damaged members of a list or record are taken out (PC.record keeps the text aside)
const mendList = (ok) => (v, lost) => v.filter((x) => ok(x) || (lost(), false)),
  mendRec = (ok) => (v, lost) => {
    Object.keys(v).forEach((k) => {
      if (!ok(v[k])) {
        delete v[k];
        lost();
      }
    });
    return v;
  },
  isStr = (x) => typeof x === 'string';
// Reset All Settings… and Clear This File's Browser Data… (ÖNERİ-280): the keys are removed, then every setting is read again and applied
// in place by the same code as a change by hand (no reload: a moved file reloads as "File not found"); f(true): Clear…, what the reader made goes too
const RESET = [];
// keys of the storage that are no rows of the settings module and go with Reset All Settings…: names or patterns
const RESETKEYS = [];
