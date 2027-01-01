// read-answers.js - the answer files read

// The AI's answers: read from the answer file in the folder (Edge, Chrome) after loading, when the page gets the focus back (the reader returns from the chat) and
// when the folder changes
function readOut(n) {
  return sub('output')
    .then(function (o) {
      return readIn(o, n);
    })
    .catch(function () {
      return '';
    });
}
// the files read for a kind: this page's own, and the usual one when this page has taken a name of its own (answers written before that)
function readNames(m) {
  var a = answerName(m),
    u = usualName(m);
  return a === u ? [a] : [a, u];
}
// mine: the ids of this page's questions: in an answer file that pages with the same title share, another page's answers are left
// out (Codex 16); an answer without an id stays, in this page's own file. ONE: {id: the answer itself} for print
function readAnswers(mine) {
  if (F.state !== 'live') return Promise.resolve({});
  var out = {},
    one = {},
    seen = {};
  answered = {};
  var readHtml = function (t, own) {
    if (!t) return;
    var ours = function (id) {
      return id ? (!mine || mine[id]) && !seen[id] : own;
    };
    var d = new DOMParser().parseFromString(t, 'text/html'),
      got = {};
    [].forEach.call(d.querySelectorAll('article.ai-answer[data-anchor]'), function (a) {
      var id = a.getAttribute('data-id');
      if (!ours(id)) {
        a.setAttribute('data-other', '');
        return;
      }
      if (id) {
        answered[id] = a.hasAttribute('hidden') ? 'hidden' : 'shown';
        seen[id] = 1;
      }
      if (a.hasAttribute('hidden')) return;
      var k = a.getAttribute('data-anchor');
      (out[k] = out[k] || { items: [], ids: [] }).items.push(a.getAttribute('data-asked') || '');
      if (id) {
        out[k].ids.push(id);
        one[id] = { html: a.innerHTML };
      }
      got[k] = 1;
    });
    var vars = [].map
      .call(d.querySelectorAll('style'), function (x) {
        return x.textContent;
      })
      .filter(function (x) {
        return x.indexOf('@font-face') < 0;
      })
      .join('\n')
      .match(/:root\s*\{([^}]*)\}/);
    Object.keys(one).forEach(function (id) {
      if (one[id].vars == null) one[id].vars = vars ? vars[1] : '';
    });
    Object.keys(got).forEach(function (k) {
      var c = d.cloneNode(true);
      [].forEach.call(c.querySelectorAll('article.ai-answer'), function (a) {
        if (a.getAttribute('data-anchor') !== k || a.hasAttribute('hidden') || a.hasAttribute('data-other')) a.remove();
      });
      if (!out[k].doc)
        out[k].doc = '<!DOCTYPE html>\n' + c.documentElement.outerHTML; // a second file's answers go into the first one's page
      else
        out[k].doc = out[k].doc.replace('<\/main>', function (x) {
          return (
            [].map
              .call(c.querySelectorAll('article.ai-answer'), function (a) {
                return a.outerHTML;
              })
              .join('\n') + x
          );
        });
    });
  };
  var readMd = function (t, own) {
    if (!t) return;
    var parts = t.split(/(<!-- ai-answer\b[^>]*-->)/);
    for (var i = 1; i < parts.length; i += 2) {
      var cm = parts[i],
        k = (cm.match(/anchor="([^"]*)"/) || [])[1] || '',
        mi = (cm.match(/\bid="([^"]*)"/) || [])[1],
        hid = /hidden="1"/.test(cm);
      if (mi ? (mine && !mine[mi]) || seen[mi] : !own) continue;
      if (mi) {
        answered[mi] = hid ? 'hidden' : 'shown';
        seen[mi] = 1;
      }
      if (hid) continue;
      var o = (out[k] = out[k] || { items: [], ids: [] });
      o.items.push((cm.match(/asked="([^"]*)"/) || [])[1] || '');
      (o.md = o.md || []).push(parts[i + 1].trim());
      if (mi) {
        o.ids.push(mi);
        one[mi] = { md: parts[i + 1].trim() };
      }
    }
  };
  return Promise.all(
    ['html', 'md'].map(function (m) {
      return Promise.all(readNames(m).map(readOut));
    })
  ).then(function (r) {
    r[0].forEach(function (t, i) {
      readHtml(t, !i);
    });
    r[1].forEach(function (t, i) {
      readMd(t, !i);
    });
    Object.keys(out).forEach(function (k) {
      if (!out[k].md) return;
      out[k].doc = (
        out[k].doc ||
        '<!DOCTYPE html>\n<html lang="' +
          lang() +
          '"><head><meta charset="utf-8"><style>body{font:16px/1.55 -apple-system,system-ui,sans-serif;margin:16px;color-scheme:light dark}pre{white-space:pre-wrap;font:inherit}hr{border:0;border-top:1px solid #8888}<\/style><\/head><body><\/body><\/html>'
      ).replace('<\/body>', function (x) {
        return (
          out[k].md
            .map(function (t) {
              return '<pre>' + escH(t) + '<\/pre>';
            })
            .join('<hr>') + x
        );
      });
    });
    Object.keys(out).forEach(function (k) {
      out[k].doc = out[k].doc.replace(/<\/body>/, function (x) {
        return '<script>' + WORDJS + '<\/script>' + x;
      });
    });
    ONE = one;
    return out;
  });
}
