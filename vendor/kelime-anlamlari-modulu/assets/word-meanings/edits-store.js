// edits-store.js - the reader's changes of the lists in the browser: read, mended, merged

// The list edits ({order: {kind: [id]}, removed: [id], count: {kind: n}}, an id "<segment key>|<word>") stay in the store under the key
// cfg.edits (a text; default: "wordEdits@<this page's path>": they belong to this page; an earlier page-less "wordEdits"
// that names this page's segments is taken over once)
// cfg.page: what tells this page from others where the address does not (as in the other modules; default: the page core's path)
var PAGE = cfg.page || PageCore.pagePath(),
  EDK = cfg.edits || 'wordEdits@' + PAGE,
  REQK = 'wordReqSaved@' + PAGE,
  FILEK = 'wordReqFile@' + PAGE;
// what an earlier version kept under another key: this page's path in its older form; the path alone, where the host gives a page name now; no page at
// all. Copied once to the key of today (the old one may be another page's too), the last two only when it names a word of this page; "taken:<key>" keeps
// it from coming back after the edits were undone or this page's data cleared
var OLDP = !cfg.page && PageCore.oldPath() ? '@' + PageCore.oldPath() : '',
  BYPATH = cfg.page && cfg.page !== PageCore.pagePath() ? '@' + PageCore.pagePath() : '';
var olds = function (n) {
  return [OLDP && n + OLDP, BYPATH && n + BYPATH, n].filter(Boolean);
};
var ours = function (ids) {
  return ids.some(function (id) {
    var i = String(id).indexOf('|'),
      el = i > 0 && elOf(id.slice(0, i));
    return (
      !!el &&
      partsOf(el).some(function (e) {
        return e.textContent.indexOf(id.slice(i + 1)) >= 0;
      })
    );
  });
};
function takeOver(name, key, ids) {
  // -> the record taken over, or null
  if (store.get(key) || store.get('taken:' + key)) return null;
  var got = null;
  olds(name).some(function (o) {
    var t = store.get(o),
      v = null;
    try {
      v = JSON.parse(t || 'null');
    } catch (e) {}
    if (!v || typeof v !== 'object' || !((OLDP && o === name + OLDP) || ours(ids(v)))) return false;
    store.set(key, t);
    if (store.get(key) === t) store.set('taken:' + key, '1'); // no room: read there again at the next opening
    got = v;
    return true;
  });
  return got;
}
function noTakeOver(name, key) {
  if (
    olds(name).some(function (o) {
      return store.get(o);
    })
  )
    store.set('taken:' + key, '1');
}
// the edits without their broken members, wherever they were read (this browser, an older key, the requests file): lists of ids, orders of ids, numbers,
// requests with a segment and a word
function mendEd(o, lost) {
  var miss = lost || function () {},
    obj = function (x) {
      return !!x && typeof x === 'object' && !Array.isArray(x);
    },
    text = function (x) {
      return typeof x === 'string';
    };
  var part = function (at, n, ok) {
    if (at[n] == null) {
      delete at[n];
      return;
    }
    if (!Array.isArray(at[n])) {
      miss();
      delete at[n];
      return;
    }
    at[n] = at[n].filter(function (x) {
      if (ok(x)) return true;
      miss();
      return false;
    });
  };
  part(o, 'removed', text);
  part(o, 'dropped', text);
  part(o, 'requested', function (r) {
    return obj(r) && text(r.k) && text(r.w) && !!r.k && !!r.w;
  });
  (o.requested || []).forEach(function (r) {
    ['lang', 's'].forEach(function (f) {
      if (r[f] != null && !text(r[f])) {
        miss();
        delete r[f];
      }
    });
  });
  ['order', 'count'].forEach(function (n) {
    if (o[n] != null && !obj(o[n])) miss();
    if (!obj(o[n])) o[n] = {};
  });
  Object.keys(o.order).forEach(function (k) {
    part(o.order, k, text);
  });
  Object.keys(o.count).forEach(function (k) {
    if (typeof o.count[k] !== 'number' || !isFinite(o.count[k])) {
      if (o.count[k] != null) miss();
      delete o.count[k];
    }
  });
  return o;
}
var edIds = function (o) {
  return [].concat
    .apply(
      o.removed || [],
      Object.keys(o.order || {}).map(function (k) {
        return o.order[k];
      })
    )
    .concat(
      (o.requested || []).map(function (r) {
        return r.k + '|' + r.w;
      })
    );
};
// the keys are this page's (the page core's register): Clear This File's Browser Data… removes them with the page's own keys and names them in the 'clear'
// event (a host with cfg.edits gives a key of its own and clears it itself)
var pkey = function (k) {
  return cfg.store ? k : 'wm.' + k;
};
// The data's own "edits": the reader's edits a rebuild took from the requests file (word_meanings requests). The entries stay in the data, the lists are shown
// with these edits; this browser's own state, once there is one, is the whole state and replaces them (an edit it has not was undone)
var fileEd = function () {
  var f = (D && D.edits) || {};
  return JSON.parse(JSON.stringify({ order: f.order || {}, removed: f.removed || [], count: f.count || {} }));
};
var listsOf = function (e) {
  return JSON.stringify([
    ['abbr', 'word', 'term'].map(function (k) {
      return [(e.order || {})[k] || 0, (e.count || {})[k] == null ? -1 : e.count[k]];
    }),
    e.removed || [],
  ]);
};
// Another open copy of this page, and the requests file, may hold changes this copy does not know: three states are laid together (mine: here, was: as
// this copy last read or wrote it, theirs: as it is there now). An id only here is new and stays, one only there is taken over, one taken off on
// either side goes; an order and its number are theirs unless they were changed here
function mergeEd(mine, was, theirs) {
  var rid = function (r) {
      return r.k + '|' + r.w;
    },
    self = function (x) {
      return x;
    };
  var ids = function (n, id) {
    var A = theirs[n] || [],
      W = new Set((was[n] || []).map(id)),
      M = new Set((mine[n] || []).map(id)),
      T = new Set(A.map(id));
    return A.filter(function (x) {
      return M.has(id(x)) || !W.has(id(x));
    }).concat(
      (mine[n] || []).filter(function (x) {
        return !W.has(id(x)) && !T.has(id(x));
      })
    );
  };
  var o = Object.assign({}, mine, {
    order: {},
    count: {},
    removed: ids('removed', self),
    requested: ids('requested', rid),
    dropped: ids('dropped', self),
  });
  ['abbr', 'word', 'term'].forEach(function (k) {
    var at = function (e) {
        return [(e.order || {})[k], (e.count || {})[k]];
      },
      v = JSON.stringify(at(mine)) === JSON.stringify(at(was)) ? at(theirs) : at(mine);
    if (v[0]) o.order[k] = v[0];
    if (v[1] != null) o.count[k] = v[1];
  });
  return o;
}
var moved = false; // the merge changed the lists, not only the requests: the marks are made again
function take(ed) {
  if (listsOf(ed) !== listsOf(wm.ed)) moved = true;
  wm.ed = ed;
  ver++;
  fresh = false;
}
var EMPTY = function () {
  return Object.assign(fileEd(), { requested: [], dropped: [] });
};
// the reader's edits in this browser (cfg.edits: the host's own key), as a record of the page core: read again before every write
var edRec = PageCore.record(EDK, {
  store: store,
  valid: function (v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
  },
  mend: mendEd,
  unreadable: function () {
    setTimeout(function () {
      PageCore.notify(
        T('Some requested words or list changes stored in this browser could not be read; they were kept aside.'),
        { stay: true, lang: uiLang() }
      );
    }, 0);
  },
  value: function () {
    return wm.editCount() || written() || reqSaved() ? wm.ed : null;
  }, // written: the file may be in the page already, so an undone edit is kept as undone
  merge: function (theirs, was) {
    take(mergeEd(wm.ed, was || EMPTY(), theirs));
  },
  clear: function (was) {
    take(mergeEd(wm.ed, was || EMPTY(), EMPTY()));
  },
  changed: function () {
    redrawEd();
    if (cfg.onEdit) cfg.onEdit({ own: false });
  },
  failed: notKept,
});
if (!cfg.edits)
  PageCore.pageKeys.add(function () {
    return edRec
      .keys()
      .concat(OLDP ? 'wordEdits' + OLDP : [])
      .map(pkey);
  });
var tookEd = cfg.edits
  ? null
  : takeOver('wordEdits', EDK, function (o) {
      return edIds(mendEd(o));
    });
wm.ed = edRec.load() || tookEd || fileEd();
var keepEd = function () {
  var ok = edRec.save();
  if (moved) redrawEd();
  return ok;
};
// what another copy or the file brought: the marks and lists again only when they changed
function redrawEd() {
  if (!moved) {
    reqDrawn();
    syncActs();
    return;
  }
  moved = false;
  Object.keys(UNDO).forEach(function (k) {
    UNDO[k] = [];
    undoUi(k);
  });
  wm.remark();
  reqDrawn();
  wm.printOptions();
  if (setEl) wm.settings();
}
var keptNote = null;
function notKept() {
  if (keptNote && keptNote.el.isConnected) return;
  keptNote = PageCore.notify(
    T(
      'The requested words and list changes could not be kept in this browser (its storage is full or blocked). They stay until this page is closed.'
    ),
    {
      stay: true,
      lang: uiLang(),
      action: wm.requests().length ? { label: T('Copy for an AI'), run: copyReq } : null,
    }
  );
}
