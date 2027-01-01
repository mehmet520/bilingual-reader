// save.js - ask and write in one step

function download(name, blob) {
  return window.PageCore.download(name, blob);
} // the core's helper (ÖNERİ-523)

// save(o, text) = choose(o), then write(the place, o.file, text, o); a file of that name in the folder stays (keep) unless o.append or o.replace
function save(o, text) {
  return choose(o).then(function (t) {
    return t ? write(t, o.file, text, Object.assign({}, o, { keep: !o.replace })) : null;
  });
}
