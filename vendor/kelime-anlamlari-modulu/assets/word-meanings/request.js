// request.js - a request made and taken back; the list

wm.isRequested = function (k, w) {
  var id = k + '|' + w;
  return wm.requests().some(function (r) {
    return r.id === id;
  });
};
// the word box offers Add Meaning for a word without a meaning, in a segment of a text language the data marks
var reqLang = function (c) {
  return (c.key && segLang(c.key)) || (c.info && c.info.wordLang) || D.src || '';
};
var requestable = function (c) {
  if (!reqOn || !c || wm.hasMeaning(c) || !c.key || !c.word || !langsOf(D).length) return false;
  var l = reqLang(c).slice(0, 2),
    tl = wm.textLangs();
  return (
    !tl.length ||
    tl.some(function (x) {
      return x.slice(0, 2) === l;
    })
  );
};
var saveReq = function () {
  keepEd();
  if (listSig() !== builtSig) {
    if (listsEl) wm.buildLists();
    if (cfg.onChange) cfg.onChange('lists');
  } else drawReq();
  wm.counts();
  syncActs();
  saveSoon();
  if (cfg.onEdit) cfg.onEdit({ own: true });
};
wm.request = function (r) {
  if (!r || !r.k || !r.w) return false;
  r = {
    k: String(r.k),
    w: String(r.w).trim(),
    lang: String(r.lang || '').slice(0, 8),
    s: String(r.s || '')
      .trim()
      .slice(0, 500),
  };
  if (wm.isRequested(r.k, r.w)) {
    note(T('Already requested: {w}', { w: r.w }));
    return false;
  }
  if (wm.restore(r.k + '|' + r.w)) return true; // its meaning is in the page: the reader had removed it
  wm.ed.requested = (wm.ed.requested || []).concat([r]);
  saveReq();
  tell(T('Meaning requested: {w}. It is added when the page is made again.', { w: r.w }), function () {
    wm.ed.requested = (wm.ed.requested || []).filter(function (x) {
      return reqId(x) !== reqId(r);
    });
    saveReq();
  });
  return true;
};
wm.unrequest = function (id) {
  var x = wm.requests().filter(function (r) {
    return r.id === id;
  })[0];
  if (!x) return false;
  var back;
  if (x.file) {
    wm.ed.dropped = (wm.ed.dropped || []).concat([id]);
    back = function () {
      wm.ed.dropped = (wm.ed.dropped || []).filter(function (v) {
        return v !== id;
      });
      saveReq();
    };
  } else {
    var own = wm.ed.requested || [],
      at = own.findIndex(function (r) {
        return reqId(r) === id;
      }),
      r0 = own[at];
    wm.ed.requested = own.filter(function (r) {
      return reqId(r) !== id;
    });
    back = function () {
      var L = (wm.ed.requested || []).slice();
      L.splice(Math.min(at, L.length), 0, r0);
      wm.ed.requested = L;
      saveReq();
    };
  }
  saveReq();
  tell(T('Removed from Requested: {w}', { w: x.w }), back);
  return true;
};
if (reqOn)
  (cfg.actions = cfg.actions || []).push({
    id: 'wreqadd',
    label: 'Add Meaning',
    note: 'Goes to the list Requested; the meaning comes when the page is made again.',
    when: requestable,
    state: function (c) {
      return wm.isRequested(c.key, c.word) ? { disabled: true, label: 'Meaning Requested' } : null;
    },
    onClick: function (c) {
      if (!requestable(c) || wm.isRequested(c.key, c.word)) return;
      wm.request({ k: c.key, w: c.word, lang: reqLang(c), s: c.info && c.info.sentence });
      wm.close();
    },
  });
// the Requested list: one card a word (the word in its language's colour, its sentence, the reason a rebuild gave), 🗑 Remove
function drawReq(ul) {
  var L = ul
    ? [ul]
    : [].filter.call(document.querySelectorAll('.wpan[data-req] ul.wreqs'), function (u) {
        return own(u);
      });
  L.forEach(function (u) {
    u.textContent = '';
    wm.requests().forEach(function (r) {
      var li = document.createElement('li');
      li.dataset.id = r.id;
      li.dataset.k = r.k;
      li.dataset.w = r.w;
      var t = document.createElement('div');
      t.className = 'wlt';
      var h = headEl(document.createElement('b'), { head: [r.w, r.lang || D.src || ''] }),
        bd = document.createElement('div');
      bd.className = 'wbd';
      if (r.s) {
        var sx = document.createElement('div');
        sx.className = 'wreq-s';
        sx.append(span(r.s, r.lang || D.src || ''));
        bd.append(sx);
      }
      if (r.why) {
        var y = document.createElement('div');
        y.className = 'wreq-why';
        y.textContent = T('Not added: {why}', { why: T(REQ_WHY[r.why] || 'The meaning did not pass the check.') });
        if (r.detail) y.title = r.detail;
        bd.append(y);
      }
      t.append(h, bd);
      var s = document.createElement('span');
      s.className = 'wlb';
      s.append(delBtn({ e: { w: r.w } }));
      li.append(t, s);
      u.append(li);
    });
  });
  reqFoot();
}
