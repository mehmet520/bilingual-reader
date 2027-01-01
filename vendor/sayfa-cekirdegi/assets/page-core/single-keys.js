// single-keys.js - the keys: names, conflicts, when they rest

// single-key shortcuts (§10.13): a module registers a key with what it
// does and its name; the same key twice is a conflict (the second is refused, with a warning). A key runs only while the Single-key
// shortcuts switch is on: the settings module owns the switch (setEnabled); a page without it has none, so its keys stay off
// unless the host registered them with {standalone: true}. Paused while the focus is in a text field, a menu, panel or dialog is
// open (pause() hooks) or the host is busy
// Every key has a name (o.id: stickyNote, scratchpad, find, contents, shortcutList, noteWindow.goTo …): the host changes or
// turns off any of them in one place at setup, keys.configure({stickyNote: 'x', scratchpad: false}); only the host does (the reader
// has no such setting). System keys never change: Esc, Tab, Enter, the arrows and anything with ⌘ / Ctrl / ⌥. A key taken twice is
// a conflict: the second is refused, kept in keys.conflicts(), said in the console, and on a page in development (keys.configure(map,
// {dev: true}) or PageCore.dev = true) in a notice once the page has started
// Two lists (the user's decision 28.12.2026; ui-template §10.13): SYSTEM keys no module or host takes as a page key: anything with
// ⌘ / Ctrl / ⌥, Esc, Tab (⇧ Tab), the arrows, Enter, Space (it scrolls the page; play / pause only inside a player, a scoped key), Home,
// End, Page Up, Page Down. FIXED keys keep one meaning everywhere: a page offering that function uses this key, and a page key of
// another meaning on it is said at startup (console, the dev notice): / find, ? shortcutList, J / K next / previous item of a list,
// N / P next / previous section or text, < / > slower / faster. The meaning is the key's name (or its last part:
// study.next); keys scoped to a window (the note window's P) are that window's
var KEYS = [],
  INFO = [],
  ENABLED = null,
  pauses = [],
  keyHooks = [],
  KMAP = {},
  REFUSED = [],
  MISUSED = [];
var FIXED = {
  '/': 'find',
  '?': 'shortcutList',
  j: 'nextItem',
  k: 'previousItem',
  n: 'next',
  p: 'previous',
  '<': 'slower',
  '>': 'faster',
};
function sysKey(k) {
  return (
    !k ||
    /^(Escape|Esc|Tab|Enter|ArrowLeft|ArrowRight|ArrowUp|ArrowDown| |Spacebar|Home|End|PageUp|PageDown)$/.test(k) ||
    /[⌘⌃⌥]|Ctrl|Meta|Cmd|Alt/.test(k)
  );
}
function misuse(x) {
  var m = FIXED[x.key];
  if (!m || x.scope || x.off) return;
  var id = x.id || '',
    last = id.split('.').pop();
  if (id === m || last === m) return;
  MISUSED.push({ id: id, key: x.key, meaning: m, owner: x.owner || '' });
  console.warn(
    'PageCore: the key "' +
      x.key +
      '" means ' +
      m +
      ' (ui-template §10.13); ' +
      (id || x.owner || 'a registration') +
      ' gives it another meaning'
  );
}
function shownOf(k) {
  if (k === 'Backspace') return '⌫';
  if (k === 'Delete') return MAC ? '⌦' : 'Del';
  if (k === ' ') return 'Space';
  if (k.length === 1 && k.toLowerCase() !== k.toUpperCase())
    return k === k.toUpperCase() ? combo('shift', k) : k.toUpperCase();
  return k;
}
function byId(id) {
  for (var i = 0; i < KEYS.length; i++) if (KEYS[i].id === id) return KEYS[i];
  return null;
}
function keyShownId(id) {
  var x = byId(id);
  if (!x)
    return INFO.reduce(function (was, y) {
      return y.id === id ? y.key : was;
    }, '');
  return !x.off ? (x.shown && x.key === x.key0 ? x.shown : shownOf(x.key)) : '';
}
function taken(k, x) {
  return (
    KEYS.filter(function (y) {
      return y !== x && !y.off && y.key === k && !y.scope === !x.scope && (!x.scope || y.scope === x.scope);
    })[0] || null
  );
}
function refuse(x, other) {
  var r = { id: x.id || '', key: x.key, owner: x.owner || '', by: other.id || other.owner || '' };
  REFUSED.push(r);
  x.off = true;
  x.refused = true;
  console.warn(
    'PageCore: the key "' +
      x.key +
      '" of ' +
      (x.id || x.owner || 'a registration') +
      ' is taken by ' +
      (other.id || other.owner || 'another one') +
      '; it does not run'
  );
}
function hooks() {
  keyHooks.slice().forEach(function (f) {
    try {
      f();
    } catch (e) {
      console.error(e);
    }
  });
}
var keys = {
  add: function (k, fn, o) {
    o = o || {};
    // o.scope (an element or a function giving one): the key runs only while the focus is inside it (a window's own keys, ÖNERİ-524);
    // a scoped key may share its letter with a page key, it wins inside its scope. o.shown: how "?" shows the default key ("⌫").
    // o.when(): the key runs only while it is true (the player is open), else it is left to the browser
    var x = {
      key: k,
      key0: k,
      fn: fn,
      id: o.id || '',
      label: o.label,
      tip: o.tip,
      owner: o.owner,
      standalone: !!o.standalone,
      scope: o.scope || null,
      when: o.when || null,
      shown: o.shown,
      off: false,
    };
    if (x.id && byId(x.id)) {
      console.warn('PageCore: the key name "' + x.id + '" is registered twice; the second was refused');
      return false;
    }
    if (!x.scope && sysKey(k)) {
      console.warn(
        'PageCore: "' +
          k +
          '" is a system key (Esc, Tab, Enter, Space, the arrows, Home, End, Page Up, Page Down, ⌘ / Ctrl / ⌥ keys); ' +
          (x.id || x.owner || 'a registration') +
          ' was refused'
      );
      return false;
    }
    if (x.id && x.id in KMAP && !sysKey(k)) {
      if (KMAP[x.id] === false) x.off = true;
      else x.key = KMAP[x.id];
    }
    var other = !x.off && taken(x.key, x);
    KEYS.push(x);
    if (other) {
      refuse(x, other);
      hooks();
      return false;
    }
    misuse(x);
    hooks();
    return true;
  },
  // the host's keys, once at setup (before or after the modules registered theirs): {id: 'a single key' | false (off) | null (default)}
  configure: function (map, opt) {
    if (opt && opt.dev) PageCore.dev = true;
    Object.keys(map || {}).forEach(function (id) {
      var v = map[id],
        x = byId(id);
      if (
        v != null &&
        v !== false &&
        (typeof v !== 'string' || sysKey(v) || (v.length !== 1 && !/^(Backspace|Delete|F\d{1,2})$/.test(v)))
      ) {
        console.warn(
          'PageCore: "' +
            v +
            '" cannot be the key of ' +
            id +
            " (one character; Esc, Tab, Enter, the arrows and ⌘ / Ctrl / ⌥ stay the system's)"
        );
        return;
      }
      if (x && sysKey(x.key0)) {
        console.warn('PageCore: ' + id + ' is a system key and stays ' + x.key0);
        return;
      }
      if (v == null) delete KMAP[id];
      else KMAP[id] = v;
      if (!x) return;
      x.key = v == null || v === false ? x.key0 : v;
      x.off = v === false;
      x.refused = false;
      REFUSED = REFUSED.filter(function (r) {
        return r.id !== id;
      });
      MISUSED = MISUSED.filter(function (r) {
        return r.id !== id;
      });
      var other = !x.off && taken(x.key, x);
      if (other) refuse(x, other);
      else misuse(x);
    });
    hooks();
    return keys;
  },
  key: function (id) {
    var x = byId(id);
    return x && !x.off ? x.key : '';
  },
  shown: function (id) {
    return keyShownId(id);
  },
  shownOf: shownOf,
  conflicts: function () {
    return REFUSED.slice();
  },
  misused: function () {
    return MISUSED.slice();
  },
  fixed: function () {
    var o = {};
    Object.keys(FIXED).forEach(function (k) {
      o[k] = FIXED[k];
    });
    return o;
  },
  system: sysKey,
  remove: function (k) {
    KEYS = KEYS.filter(function (x) {
      return x.key !== k && x.id !== k;
    });
    INFO = INFO.filter(function (x) {
      return x.key !== k;
    });
    return keys;
  },
  // a shortcut with ⌘, ⌃ or ⇧ that a module handles itself, only listed in "?" (ui-template §10.13: the list holds every key that
  // works on the page; Gemini 22): info(shown, label) with shown as combo() gives it ("⌃ ⌘ S", "⌘ P")
  info: function (shown, label, o) {
    o = o || {};
    INFO = INFO.filter(function (x) {
      return x.key !== shown;
    });
    INFO.push({ key: shown, label: label, owner: o.owner, id: o.id || '', info: true });
    keyHooks.slice().forEach(function (f) {
      try {
        f();
      } catch (e) {
        console.error(e);
      }
    });
    return keys;
  },
  infos: function () {
    return INFO.slice();
  },
  // [[key, name]]: the keys that run on this page now ("?" lists them); name: the label (a function of the language or a text)
  list: function () {
    return KEYS.filter(function (x) {
      return !x.off && keys.works(x);
    }).map(function (x) {
      return [x.key, typeof x.label === 'function' ? x.label(lang()) : x.label || ''];
    });
  },
  all: function () {
    return KEYS.filter(function (x) {
      return !x.off;
    });
  },
  count: function () {
    return KEYS.filter(function (x) {
      return !x.off;
    }).length;
  },
  works: function (x) {
    return ENABLED === true || (ENABLED === null && x.standalone);
  },
  setEnabled: function (v) {
    ENABLED = v == null ? null : !!v;
    return keys;
  },
  enabled: function () {
    return ENABLED;
  },
  pause: function (f) {
    pauses.push(f);
    return keys;
  },
  onChange: function (f) {
    keyHooks.push(f);
    return keys;
  },
};
document.addEventListener('keydown', function (e) {
  if (!KEYS.length || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
  if (
    editable(document.activeElement) ||
    modalOpen() ||
    pauses.some(function (f) {
      try {
        return f();
      } catch (er) {
        return false;
      }
    })
  )
    return;
  // a letter is matched by the letter and ⇧, not by its case: Caps Lock does not turn N into ⇧ N (Claude L22)
  var k = e.key;
  if (k.length === 1 && k.toLowerCase() !== k.toUpperCase()) k = e.shiftKey ? k.toUpperCase() : k.toLowerCase();
  var a = document.activeElement,
    inScope = function (x) {
      var sc = typeof x.scope === 'function' ? x.scope() : x.scope;
      return !!(sc && a && sc.contains(a));
    };
  var hit =
    KEYS.filter(function (x) {
      return !x.off && x.key === k && x.scope && inScope(x);
    })[0] ||
    KEYS.filter(function (x) {
      return !x.off && x.key === k && !x.scope;
    })[0];
  if (hit && hit.when && !hit.when()) return;
  if (!hit || !keys.works(hit)) return;
  e.preventDefault();
  try {
    hit.fn(e);
  } catch (er) {
    console.error(er);
  }
});

// the conflicts once the page has started (the modules registered their keys at their create()): a notice on a page in development
function startCheck() {
  setTimeout(function () {
    if (!PageCore.dev) return;
    if (REFUSED.length)
      notify(
        'Key conflict: ' +
          REFUSED.map(function (r) {
            return r.id + ' (' + r.key + ') taken by ' + r.by;
          }).join(', '),
        { stay: true }
      );
    if (MISUSED.length)
      notify(
        'Key with a fixed meaning used otherwise: ' +
          MISUSED.map(function (r) {
            return r.key + ' (' + r.meaning + ') by ' + (r.id || r.owner);
          }).join(', '),
        { stay: true }
      );
  }, 0);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startCheck);
else setTimeout(startCheck, 0);
// a shortcut as it is shown: combo('mod', 'Z') -> "⌘ Z" on a Mac, "Ctrl+Z" elsewhere; mods: mod (⌘ or Ctrl), ctrl, alt, shift
function combo(mods, k) {
  var m = String(mods || '')
      .split(/[+ ]/)
      .filter(Boolean),
    mac = { mod: '⌘', ctrl: '⌃', alt: '⌥', shift: '⇧', meta: '⌘' },
    pc = { mod: 'Ctrl', ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', meta: 'Win' };
  var order = ['ctrl', 'alt', 'shift', 'mod', 'meta'];
  m.sort(function (a, b) {
    return order.indexOf(a) - order.indexOf(b);
  });
  return MAC
    ? m
        .map(function (x) {
          return mac[x] || x;
        })
        .concat([k])
        .join(' ')
    : m
        .map(function (x) {
          return pc[x] || x;
        })
        .concat([k])
        .join('+');
}
// a text field: a single key there is typing, not a command (ui-template.md §10.13)
function editable(el) {
  if (!el || el.nodeType !== 1) return false;
  if (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  return el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file|image)$/i.test(el.type);
}
