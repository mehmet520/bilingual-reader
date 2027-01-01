// folder-window.js - choosing the folder, coming back to it, leaving it

// Clear This File's Browser Data… (the page core's 'clear' event): the page's choice "save in Downloads" goes from memory too; the
// questions and answers live in the chosen folder's files (ai/, output/) and stay
// (its key is named to the page core, else no Clear… removed it; a folder key the tool shares between pages is not this page's; Gemini 37)
if (!cfg.store && PageCore.pageKeys)
  PageCore.pageKeys.add(function () {
    return (cfg.folderKey ? [] : [SK + 'downloads:' + key]).concat(SK + OWED);
  });
if (window.PageCore && PageCore.onClear)
  PageCore.onClear(function (info) {
    if (info.keys && info.keys.indexOf(SK + 'downloads:' + key) < 0) return;
    emit();
  });
B.folder = function () {
  return {
    state: F.state,
    name: F.dir ? F.dir.name : '',
    handle: F.state === 'live' ? F.dir : null,
    sub: function (n, make) {
      return F.dir.getDirectoryHandle(n, { create: !!make });
    },
  };
};
B.place = PL; // for the page's other modules (the folder document module)
B.ready = Promise.resolve(PL && PL.ready).then(function () {
  setTimeout(emit, 0);
});
if (PL)
  PL.on(function (why) {
    if (why !== 'restored') emit();
  });
// the folder window (klasor-secimi-modulu) asks a general question and lists the sub-folders the page makes; the host says what
// it keeps there (cfg.folder: {title, description}, each a text or a function of nothing), a call may give its own
// (chooseFolder({title, description}): e.g. a host's own command that uses the same folder for another purpose)
var val = function (x) {
  return typeof x === 'function' ? x() : x;
};
function inSubs() {
  return T('The page keeps its files in sub-folders here: {list}.', { list: SUBS.join(', ') });
}
// what the chosen folder holds, for the line of the setting: the host's words (the folder may have notes and answers too), else the sub-folders' names
function folderHolds() {
  return val((cfg.folder || {}).description) || inSubs();
}
function chooseFolder(o) {
  if (!FC) return Promise.resolve(false);
  o = o && typeof o === 'object' && !o.target ? o : {}; // a click handler's event is no option
  var hf = cfg.folder || {};
  // functions, so that the open window follows the display language; a host's plain text stays one
  var say = function (n, dflt) {
    var x = o[n] || hf[n];
    return typeof x === 'string'
      ? x
      : function () {
          return val(x) || dflt();
        };
  };
  var title = say('title', function () {
    return T('Where should this page keep its files?');
  });
  var desc = say('description', inSubs);
  return PL.choose({ title: title, description: desc });
}
function resume() {
  if (!F.dir) return chooseFolder();
  return PL.resume();
}
// the page no longer uses the folder (a host's "Clear …" that keeps the files in it: nothing empty is written over them afterwards)
B.forgetFolder = function () {
  return PL ? PL.forget() : Promise.resolve(false);
};
B.chooseFolder = chooseFolder;
B.resume = resume;

// was: the text the new one was made from; when the file is another one by now, nothing is written and the step is done once more (FC.again)
function putIn(d, name, text, was) {
  return FC.put(d, name, text, was === undefined ? null : { was: was });
}
