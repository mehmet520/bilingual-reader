// document.js - the requested words and the list changes in the page's document in a folder and in its backup (klasordeki-belge-modulu, doc.part)

// WM.part() -> the part "word-lists" of a document. Its units: "requested/<segment key>|<word>" {k, w, lang, s}; "dropped/<id>" and "removed/<id>" 1 (an open
// request of the page's data taken off, an entry removed); "order/<kind>" {order: [id], count: n}, a list as the reader put it. The units are the whole state,
// also what a rebuild has put into the page's data: page and file then agree after the page was made again. The record in this browser stays as it is, and the
// requests file (saveWith) becomes an output of the part: written for the agent, no longer read back
var DOCKINDS = ['word', 'term'];
function inLang(l) {
  return function (s, o) {
    if (!l || cfg.t || l === uiLang()) return T(s, o);
    var t = (l !== 'en' && I18N[s] && I18N[s][l]) || s;
    return t.replace(/\{(\w+)\}/g, function (m, k) {
      return o && k in o ? o[k] : m;
    });
  };
}
function docUnits() {
  var out = {},
    ed = wm.ed;
  (ed.requested || []).forEach(function (r) {
    out['requested/' + reqId(r)] = { k: r.k, w: r.w, lang: r.lang || '', s: r.s || '' };
  });
  ['dropped', 'removed'].forEach(function (n) {
    (ed[n] || []).forEach(function (id) {
      out[n + '/' + id] = 1;
    });
  });
  DOCKINDS.forEach(function (k) {
    var o = (ed.order || {})[k],
      n = (ed.count || {})[k];
    if (!o && n == null) return;
    out['order/' + k] = Object.assign({}, o ? { order: o.slice() } : {}, n != null ? { count: n } : {});
  });
  return out;
}
// "order/word" -> ["order", "word"]: only the first stroke parts, a segment key may have one of its own
function unitOf(u) {
  var i = String(u).indexOf('/');
  return [String(u).slice(0, i), String(u).slice(i + 1)];
}
// the value as the page can use it, or undefined
function docSound(u, v) {
  var p = unitOf(u);
  if (p[0] === 'dropped' || p[0] === 'removed') return v && p[1] ? 1 : undefined;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  if (p[0] === 'requested') {
    var r = mendEd({ requested: [{ k: v.k, w: v.w, lang: v.lang || '', s: v.s || '' }] }).requested[0];
    return r && reqId(r) === p[1] ? { k: r.k, w: r.w, lang: r.lang || '', s: r.s || '' } : undefined;
  }
  if (p[0] !== 'order' || DOCKINDS.indexOf(p[1]) < 0) return undefined;
  var e = mendEd({ order: { x: v.order }, count: { x: v.count } }),
    o = {};
  if (e.order.x) o.order = e.order.x;
  if (e.count.x != null) o.count = e.count.x;
  return o.order || o.count != null ? o : undefined;
}
// a list as the page's data gives it, without the reader's changes in this browser
function madeList(kind) {
  var ed = wm.ed;
  wm.ed = fileEd();
  wm.invalidate();
  var o = { order: ranked(kind), count: shown(kind).length };
  wm.ed = ed;
  wm.invalidate();
  return o;
}
// The same list changed in two places: word by word. Where this page changed a word (into the list, out of it, removed) its choice stays, for every other word
// the other place's; the order is this page's, and what only the other one has follows
function joinLists(kind, mine, theirs) {
  var was = madeList(kind);
  if (!mine.order || !theirs.order || mine.count == null || theirs.count == null)
    return JSON.stringify(mine) === JSON.stringify(was) ? theirs : mine;
  var at = function (l) {
    var m = new Map();
    l.order.forEach(function (id, i) {
      m.set(id, i < l.count ? 1 : 0);
    });
    return m;
  };
  var M = at(mine),
    H = at(theirs),
    W = at(was),
    on = [],
    off = [];
  mine.order
    .concat(
      theirs.order.filter(function (id) {
        return !M.has(id);
      })
    )
    .forEach(function (id) {
      var s = M.get(id) !== W.get(id) ? M.get(id) : H.get(id);
      if (s != null) (s ? on : off).push(id);
    });
  return { order: on.concat(off), count: on.length };
}
function docApply(changes) {
  var ed = JSON.parse(JSON.stringify(wm.ed));
  ed.order = ed.order || {};
  ed.count = ed.count || {};
  Object.keys(changes).forEach(function (u) {
    var p = unitOf(u),
      v = changes[u] === null ? null : docSound(u, changes[u]);
    if (v === undefined) return;
    if (p[0] === 'order') {
      delete ed.order[p[1]];
      delete ed.count[p[1]];
      if (v && v.order) ed.order[p[1]] = v.order.slice();
      if (v && v.count != null) ed.count[p[1]] = v.count;
      return;
    }
    var id = p[0] === 'requested' ? reqId : String,
      L = (ed[p[0]] = ed[p[0]] || []),
      i = L.findIndex(function (x) {
        return id(x) === p[1];
      }),
      x = p[0] === 'requested' ? v : p[1];
    if (v === null) {
      if (i >= 0) L.splice(i, 1);
    } else if (i < 0) L.push(x);
    else L[i] = x;
  });
  take(ed);
  keepEd();
  redrawEd();
  if (written() || wm.editCount()) saveSoon();
  if (cfg.onEdit) cfg.onEdit({ own: false });
  // a request this page has the meaning of by now is closed here, and then in the file
  if (settled !== null && settleRequests()) {
    reqDrawn();
    if (cfg.onEdit) cfg.onEdit({ own: true });
  }
}
function docText(l) {
  var L = inLang(l),
    out = [],
    names = function (ids) {
      return ids.map(nameOf).join(', ');
    };
  if ((wm.ed.requested || []).length)
    out.push(
      '### ' + L(REQ_NAME),
      '',
      wm.ed.requested
        .map(function (r) {
          return '- ' + r.w + (r.lang ? ' (' + r.lang + ')' : '') + (r.s ? ': ' + r.s : '');
        })
        .join('\n'),
      ''
    );
  DOCKINDS.forEach(function (k) {
    if (!docUnits()['order/' + k]) return;
    var ids = ranked(k).slice(0, shown(k).length);
    out.push('### ' + L(LIST_NAMES[k]) + ' (' + ids.length + ')', '', names(ids), '');
  });
  if ((wm.ed.removed || []).length) out.push(L('Removed from the list: {w}', { w: names(wm.ed.removed) }), '');
  if ((wm.ed.dropped || []).length) out.push(L('Removed from Requested: {w}', { w: names(wm.ed.dropped) }), '');
  return out.join('\n').trim();
}
// WM.part(name) with a name is the word box's part of that name (word-box.js)
var boxPart = wm.part;
wm.part = function (name) {
  return name ? boxPart(name) : documentPart();
};
function documentPart() {
  docked = true;
  return {
    id: 'word-lists',
    title: function (l) {
      return inLang(l)('Word lists');
    },
    named: function (n, l) {
      return inLang(l)(n === 1 ? '1 requested word or list change' : '{n} requested words and list changes', { n: n });
    },
    units: docUnits,
    sound: docSound,
    join: function (u, mine, theirs) {
      var p = unitOf(u);
      return p[0] === 'order' ? joinLists(p[1], mine, theirs) : mine && mine.k ? Object.assign({}, theirs, mine) : mine;
    },
    label: function (u) {
      var p = unitOf(u);
      return p[0] === 'order' ? T(LIST_NAMES[p[1]] || 'Word lists') : nameOf(p[1]);
    },
    show: function (v) {
      return v && v.order ? v.order.slice(0, v.count).map(nameOf).join(', ') : (v && v.w) || '';
    },
    md: docText,
    apply: docApply,
  };
}
