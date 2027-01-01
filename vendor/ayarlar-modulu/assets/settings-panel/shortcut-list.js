// shortcut-list.js - the list of the keyboard shortcuts

// a key as the list shows it: a capital letter is ⇧ and the letter ("⇧ N", Apple's notation; "N" alone was n and N alike, Gemini 26)
function keyShown(x) {
  var k = x.key;
  if (x.info) return k;
  if (x.shown && x.key === x.key0) return x.shown;
  if (PC.keys.shownOf) return PC.keys.shownOf(k);
  if (k === ' ') return 'Space';
  if (k.length === 1 && k !== k.toLowerCase()) return PC.combo ? PC.combo('shift', k) : '⇧ ' + k;
  return k.length === 1 ? k.toUpperCase() : k;
}
// Keyboard Shortcuts (?): the single keys of the page core's registry and the ⌘ / ⌃ shortcuts the modules list (Gemini 22); "?" last
function showShortcuts() {
  if (cfg.showShortcuts) {
    cfg.showShortcuts(shortcuts());
    return api;
  }
  dialog(mt('Keyboard Shortcuts'), keysHtml({}), [['close', mt('Close')]]);
  return api;
}
// the list itself, for the window above and for a host's own place (a view of the side panel, ui-template §2): SP.shortcutsList(el, {groups, rest}).
// groups: [{title, rows: [[label, keys, text]]}], what the host sorts and explains itself: keys is a list of key names of the registry ('find',
// 'readAloud.space', also a shortcut a module only lists: shown as they are now, a key turned off goes) and of keys written out ({key: 'Space'}); a row without a key left goes. Every other key of the
// page follows under rest (a title). Drawn again when a key or the display language changes, while el is in the page
var KL = [];
function keysHtml(o) {
  var off = byKey.keys && get('keys') === false,
    all = PC.keys.all().filter(function (x) {
      return !x.scope || !o.groups;
    }),
    used = {},
    h = '';
  var kb = function (s) {
      return '<kbd>' + esc(s) + '</kbd>';
    },
    li = function (l, k, t) {
      return (
        '<li><span>' +
        esc(l) +
        (t ? '<small>' + esc(t) + '</small>' : '') +
        '</span> <span class="pc-kbs">' +
        k +
        '</span></li>'
      );
    };
  (typeof o.groups === 'function' ? o.groups() : o.groups || []).forEach(function (g) {
    var rows = g.rows
      .map(function (r) {
        var ks = []
          .concat(r[1] || [])
          .map(function (k) {
            if (k && typeof k === 'object') return kb(k.key);
            used[k] = 1;
            var s = PC.keys.shown(k);
            return s ? kb(s) : '';
          })
          .filter(Boolean);
        return ks.length ? li(ht(r[0]), ks.join(' '), r[2] ? ht(r[2]) : '') : '';
      })
      .join('');
    if (rows) h += '<h3 class="pc-keysh">' + esc(ht(g.title)) + '</h3><ul class="pc-keys">' + rows + '</ul>';
  });
  var rest =
    all
      .filter(function (x) {
        return x.key !== '?' && x.label && !used[x.id];
      })
      .concat(
        PC.keys.infos().filter(function (x) {
          return !used[x.id];
        }),
        all.filter(function (x) {
          return x.key === '?' && !used[x.id];
        })
      )
      .map(function (x) {
        return li(ht(x.label), kb(keyShown(x)));
      })
      .join('') + li(mt('Close a panel or box'), kb('Esc'));
  return (
    (off && o.groups
      ? '<p class="pc-hint">' + esc(mt('Single-key shortcuts are off (Settings > General).')) + '</p>'
      : '') +
    h +
    (o.rest ? '<h3 class="pc-keysh">' + esc(ht(o.rest)) + '</h3>' : '') +
    '<ul class="pc-keys">' +
    rest +
    '</ul>' +
    (off && !o.groups
      ? '<p class="pc-hint">' + esc(mt('Single-key shortcuts are off (Settings > General).')) + '</p>'
      : '')
  );
}
function shortcutsList(e, o) {
  if (!e) return api;
  KL = KL.filter(function (x) {
    return x[0] !== e;
  });
  KL.push([e, o || {}]);
  e.classList.add('pc-keylist');
  e.innerHTML = keysHtml(o || {});
  return api;
}
function redrawKeys() {
  KL.forEach(function (x) {
    if (x[0].isConnected) x[0].innerHTML = keysHtml(x[1]);
  });
}
// renamed storage keys: an old key's value is carried over once into a row (the old key stays; a flag keeps it from coming back
