// page-name.js - the page's title and file, the answer file's name

function pageInfo() {
  var p = cfg.page ? cfg.page() : {},
    file =
      p.file || PageCore.safeDecode(location.protocol === 'file:' ? location.pathname : location.href.split('#')[0]);
  return { title: p.title || document.title, file: String(file).normalize('NFC') };
}
function base() {
  return (
    pageInfo()
      .title.normalize('NFC')
      .replace(/\s+[–-]\s+/, '_')
      .replace(/[\/\\:*?"<>|]+/g, '-')
      .trim()
      .slice(0, 120) || 'page'
  );
}
// the file's usual name comes from the title (cfg.answerFile: the host's); two pages with one title in one folder do not share it: the
// second takes a name of its own (the page core's ownName), kept for the page
function answerName(m) {
  m = m === 'md' ? 'md' : 'html';
  return own2[m] || store.get('answerfile:' + m + ':' + pageInfo().file) || usualName(m);
}
var own2 = {};
function usualName(m) {
  if (cfg.answerFile) return cfg.answerFile(m);
  var de = String(cfg.pageLang || document.documentElement.lang || '').slice(0, 2) === 'de';
  return base() + '_' + (de ? 'KI-Antworten' : 'AI answers') + (m === 'md' ? '.md' : '.html');
}
B.answerName = answerName;
// whose an answer file is: the page written into it when it was made (PAGEMARK), else (a file made before that) the page whose questions it
// answers; a file with neither belongs to whoever writes next
function pageMark(m) {
  return m === 'md'
    ? '<!-- ai-answers-page ' + JSON.stringify(pageInfo().file).replace(/--/g, '-\\u002d') + ' -->'
    : '<meta name="ai-answers-page" content="' + escH(pageInfo().file) + '">';
}
function others(t, m, qs) {
  if (!t) return false;
  var mine = pageInfo().file,
    k =
      m === 'md'
        ? t.match(/<!-- ai-answers-page ("(?:[^"\\]|\\.)*") -->/)
        : t.match(/<meta name="ai-answers-page" content="([^"]*)">/),
    page = null;
  if (k && m === 'md') {
    try {
      page = JSON.parse(k[1]);
    } catch (e) {}
  } else if (k)
    page = k[1]
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&');
  if (page != null) return String(page).normalize('NFC') !== mine;
  var ids = answeredIds(t, t),
    of = {};
  qs.forEach(function (q) {
    if (ids[q.id]) of[q.file === mine ? 'mine' : 'other'] = 1;
  });
  return !!of.other && !of.mine;
}
// before a write and at each reading: this page's own names in a folder (dir), for both kinds of answer file
function ownNames(dir) {
  var qs = null,
    out = null,
    file = pageInfo().file;
  var read = function (n) {
    return out ? readIn(out, n) : Promise.resolve('');
  };
  return dir
    .getDirectoryHandle('ai')
    .then(function (d) {
      return readIn(d, 'ai-questions.md');
    })
    .catch(function () {
      return '';
    })
    .then(function (t) {
      qs = parseEntries(t);
      return dir.getDirectoryHandle('output').then(
        function (o) {
          out = o;
        },
        function () {}
      );
    })
    .then(function () {
      return Promise.all(
        ['html', 'md'].map(function (m) {
          return PageCore.ownName({
            name: usualName(m),
            now: answerName(m),
            page: file,
            taken: function (n) {
              return read(n).then(function (t) {
                return others(t, m, qs);
              });
            },
            renamed: function (n) {
              own2[m] = n;
              store.set('answerfile:' + m + ':' + file, n);
            },
          });
        })
      );
    });
}
