// requests-file.js - the requests in a file of the chosen folder

// WM.saveWith(AI): the requests also as a file for the agent or the script that makes the page again: <folder>/ai/<page title>_word requests.json in the
// folder of the AI bridge (yapay-zeka-koprusu-modulu), written at every change ({v, page, page_file, tool, written} with editPayload()'s fields). It is
// read by `python3 -m word_meanings requests`. Without a folder the list Requested offers Choose Folder… and Copy for an AI
var AIB = null,
  saveT = 0,
  docked = false, // the lists are a part of the page's document (document.js): that is where they come from, the requests file is only written
  savedTo = '',
  wrote = false;
var REQ_SUFFIX = '_word requests.json';
function requestsText() {
  var p = AIB && AIB.page ? AIB.page() : { title: document.title, file: window.PageCore.pagePath() },
    e = wm.editPayload() || {};
  return (
    JSON.stringify(
      Object.assign(
        {
          v: 1,
          page: p.title,
          page_file: p.file,
          tool: cfg.tool || (AIB && AIB.cfg && AIB.cfg.tool) || '',
          written: new Date().toISOString(),
        },
        docked ? { from: 'document' } : {},
        {
          requested: e.requested || [],
          dropped: e.dropped || [],
          order: wm.ed.order || {},
          removed: wm.ed.removed || [],
          count: wm.ed.count || {},
        }
      ),
      null,
      1
    ) + '\n'
  );
}
// What this browser last wrote into the file ({requested: [{k, w}], dropped, removed, order, count}; w: 1, a file was written): a request in the file that is not here
// and is not in it was made in another browser, or before this browser's data was cleared: it is taken over, never written away
var baseMem = null;
function edState() {
  var e = wm.ed;
  return {
    requested: (e.requested || []).map(function (r) {
      return { k: r.k, w: r.w };
    }),
    dropped: e.dropped || [],
    removed: e.removed || [],
    order: e.order || {},
    count: e.count || {},
  };
}
function fileBase() {
  try {
    var b = JSON.parse(store.get(FILEK) || 'null');
    return b && typeof b === 'object' ? mendEd(b) : baseMem;
  } catch (e) {
    return baseMem;
  }
}
function setBase(b) {
  baseMem = b;
  store.set(FILEK, JSON.stringify(b));
}
function written() {
  return wrote || !!(fileBase() || {}).w;
}
function fromFile(t) {
  var f = null;
  try {
    f = JSON.parse(t);
  } catch (e) {}
  if (!f || typeof f !== 'object' || Array.isArray(f)) return;
  if (docked && f.from === 'document') return; // made from the page's document: that one is asked. A file without the mark is of a version of the page that had none
  mendEd(f);
  var was = JSON.parse(JSON.stringify(wm.ed));
  take(
    mergeEd(wm.ed, fileBase() || EMPTY(), {
      requested: f.requested || [],
      dropped: f.dropped || [],
      removed: f.removed || [],
      order: f.order,
      count: f.count,
    })
  );
  if (PageCore.laid.alike(wm.ed, was)) return;
  settleRequests();
  keepEd();
  redrawEd();
  if (cfg.onEdit) cfg.onEdit({ own: true });
}
function writeRequests() {
  saveT = 0;
  if (!AIB || !AIB.saveFile) return Promise.resolve(false);
  var now = '',
    b = null; // the page's own file as it is there now (the bridge reads it to tell whose it is, just before it asks for the text)
  return AIB.saveFile({
    sub: 'ai',
    suffix: REQ_SUFFIX,
    text: function () {
      if (now) fromFile(now);
      b = Object.assign(edState(), { w: 1 });
      return requestsText();
    },
    whose: function (t) {
      now = '';
      try {
        var f = JSON.parse(t).page_file || null;
        if (
          f &&
          String(f).normalize('NFC') === String(AIB.page ? AIB.page().file : PageCore.pagePath()).normalize('NFC')
        )
          now = t;
        return f;
      } catch (e) {
        return '';
      }
    },
  }) // not a requests file: never written over
    .then(function (path) {
      savedTo = path || '';
      if (path) {
        wrote = true;
        setBase(b);
      }
      reqFoot();
      return path;
    });
}
function saveSoon() {
  if (AIB) {
    clearTimeout(saveT);
    saveT = setTimeout(writeRequests, 400);
  }
}
window.addEventListener('pagehide', function () {
  if (saveT) {
    clearTimeout(saveT);
    writeRequests();
  }
});
wm.saveWith = function (AI) {
  if (!AI || !AI.saveFile || AIB) return wm;
  if (AI.onWord)
    AI.onWord(function (q) {
      return wm.openAt(q);
    }); // a double-click on a word of an AI's answer
  AIB = AI;
  if (!fileBase() && edRec.load()) setBase(edState()); // edits of an earlier version, which kept no such record: the file is theirs
  var closed = settled === null ? (settled = settleRequests()) : settled;
  if (closed) reqDrawn();
  var look = function () {
    if (AI.folder().state === 'live' && (closed || (!wrote && wm.editCount()))) {
      closed = false;
      writeRequests();
    } else reqFoot();
  };
  AI.onFolder(look);
  Promise.resolve(AI.ready).then(look);
  return wm;
};
// Downloads chosen, or a browser without the folder window: the page cannot write there by itself, the reader saves the file with a button. What was in
// the last one ({f: its name, ids, sig}) is kept, so that the line under the list says what is not in it yet
if (reqOn) PageCore.pageKeys.add(pkey(REQK)).add(pkey(FILEK));
// Clear This File's Browser Data… names what the reader made, with its number (the settings module's pageData; cfg.settings): the requested words and the changes of the lists, both in one record
if (cfg.settings && cfg.settings.pageData) {
  var ek = cfg.edits || pkey(EDK),
    asked = function () {
      return (wm.ed.requested || []).length;
    };
  cfg.settings.pageData({
    keys: function () {
      return asked() ? [ek, ek + '.unreadable', pkey(REQK), pkey(FILEK)] : [];
    },
    label: function () {
      return T(asked() === 1 ? '1 requested word' : '{n} requested words', { n: asked() });
    },
  });
  cfg.settings.pageData({
    keys: function () {
      return listChanges() ? [ek, ek + '.unreadable'].concat(asked() ? [] : [pkey(REQK), pkey(FILEK)]) : [];
    },
    label: function () {
      var n = listChanges();
      return T(n === 1 ? '1 change to the word lists' : '{n} changes to the word lists', { n: n });
    },
  });
}
if (reqOn && cfg.page)
  takeOver('wordReqSaved', REQK, function (o) {
    return Array.isArray(o.ids) ? o.ids : [];
  });
