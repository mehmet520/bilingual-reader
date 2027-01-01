// requests.js - Requested: the words the reader wants a meaning for, and which ones are settled

// Add Meaning and the Requested list (cfg.requests)
// Any word opens the word box (wm.openWord); one without a meaning gets Add Meaning: the word
// with its segment, language and sentence ({k, w, lang, s}) joins the Requested list, kept with the list edits (wm.ed.requested)
// and sent with them (editPayload; Bilingual Reader: Apply in Bilingual Reader); the producer writes its meaning when the page is
// made again and files it by its kind (engine.requested_meanings). A request it could not fill comes back in the data's
// "requested" with the reason (why) and stays listed; taking one off is an edit too (wm.ed.dropped). Adding and removing: Undo in
// a notice (the page core's)
var reqOn = !!cfg.requests,
  reqId = function (r) {
    return r.k + '|' + r.w;
  };
var tell = function (text, undo) {
  if (undo && window.PageCore && PageCore.notify) PageCore.notify(text, { undo: undo, lang: uiLang() });
  else note(text);
};
wm.requests = function () {
  var own = wm.ed.requested || [],
    ids = new Set(own.map(reqId)),
    dr = new Set(wm.ed.dropped || []);
  var file = (Array.isArray(D.requested) ? D.requested : [])
    .filter(function (r) {
      return r && r.k && r.w && !dr.has(reqId(r)) && !ids.has(reqId(r));
    })
    .map(function (r) {
      return Object.assign({}, r, { id: reqId(r), file: true });
    });
  return file.concat(
    own.map(function (r) {
      return Object.assign({}, r, { id: reqId(r) });
    })
  );
};
// A new page made with the requests: the reader's own request is closed when the page has the word's meaning now (in the same segment; when the
// segments' keys moved, in the segment with the request's sentence) or when the page's data lists it with the reason it could not be
// filled; an id taken off the data's list goes once the data no longer has it. Looked at once, when the page's marks are made
var letters = function (s) {
  return clean(s)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
};
var settled = null;
function settleRequests() {
  var own = wm.ed.requested || [],
    file = Array.isArray(D.requested) ? D.requested : [],
    dr = wm.ed.dropped || [];
  if (!own.length && !dr.length) return false;
  var has = function (k, w) {
    return ((D.items || {})[k] || []).some(function (e) {
      return e && e.w && (e.w === w || e.w.toLowerCase() === w.toLowerCase());
    });
  };
  var filled = function (r) {
    if (has(r.k, r.w)) return true;
    var s = letters(r.s || '');
    if (!s) return false;
    return Object.keys(D.items || {}).some(function (k) {
      return has(k, r.w) && letters(textOf(k)).indexOf(s) >= 0;
    });
  };
  var left = own.filter(function (r) {
    return (
      !filled(r) &&
      !file.some(function (f) {
        return f && f.w === r.w && (f.k === r.k || letters(f.s || '') === letters(r.s || '-'));
      })
    );
  });
  var ids = file.map(reqId),
    dl = dr.filter(function (id) {
      return ids.indexOf(id) >= 0;
    });
  if (left.length === own.length && dl.length === dr.length) return false;
  // a filled request's word is no longer removed, nor at its former place in the off-list
  own.forEach(function (r) {
    if (left.indexOf(r) >= 0 || !has(r.k, r.w)) return;
    var id = reqId(r),
      o = wm.ed.order || {};
    wm.ed.removed = (wm.ed.removed || []).filter(function (v) {
      return v !== id;
    });
    Object.keys(o).forEach(function (k) {
      if (wm.ed.count && wm.ed.count[k] != null && o[k].indexOf(id) >= wm.ed.count[k])
        o[k] = o[k].filter(function (v) {
          return v !== id;
        });
    });
  });
  wm.ed.requested = left;
  wm.ed.dropped = dl;
  keepEd();
  return true;
}
