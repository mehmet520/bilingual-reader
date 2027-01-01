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
// out (Codex 16); an answer without an id stays, in this page's own file. A question may have several answers in a file (--again): all of them, in their order;
// the same question in a second file is a copy of the first one's, and only the first file counts. ONE: {id: the answers themselves} for print
function readAnswers(mine) {
  if (F.state !== 'live') return Promise.resolve({});
  var out = {},
    one = {},
    seen = {}, // ids of the files read before
    hid = {};
  answered = {};
  counts = {};
  // one file: its answers in order -> whether the page shows this one. bare: the file itself says hidden (versions before 1.18.0 wrote that into it)
  var take = function (own) {
    var here = {};
    return {
      shows: function (id, bare) {
        if (id ? (mine && !mine[id]) || seen[id] : !own) return false;
        if (!id) return !bare;
        here[id] = 1;
        counts[id] = (counts[id] || 0) + 1;
        var h = hid[id] ? counts[id] <= hid[id].n : bare;
        if (answered[id] !== 'shown') answered[id] = h ? 'hidden' : 'shown';
        return !h;
      },
      end: function () {
        Object.keys(here).forEach(function (id) {
          seen[id] = 1;
        });
      },
    };
  };
  var put = function (k, id, asked) {
    var o = (out[k] = out[k] || { items: [], ids: [] });
    o.items.push(asked || '');
    if (id && o.ids.indexOf(id) < 0) o.ids.push(id);
    return o;
  };
  var readHtml = function (t, own) {
    if (!t) return;
    var file = take(own),
      d = new DOMParser().parseFromString(t, 'text/html'),
      got = {},
      arts = [].slice.call(d.querySelectorAll('article.ai-answer[data-anchor]'));
    arts.forEach(function (a) {
      var id = a.getAttribute('data-id'),
        k = a.getAttribute('data-anchor');
      if (!file.shows(id, a.hasAttribute('hidden'))) return;
      put(k, id, a.getAttribute('data-asked'));
      if (id) {
        if (one[id]) one[id].html += '<hr>' + a.innerHTML;
        else one[id] = { html: a.innerHTML };
      }
      (got[k] = got[k] || []).push(a);
    });
    file.end();
    var css = [].map
      .call(d.querySelectorAll('style'), function (x) {
        return x.closest('article.ai-answer') || x.textContent.indexOf('@font-face') >= 0 ? '' : x.textContent;
      })
      .join('\n');
    var vars = css.match(/:root\s*\{([^}]*)\}/);
    Object.keys(one).forEach(function (id) {
      if (one[id].vars == null) one[id].vars = vars ? vars[1] : '';
    });
    css = cleanSheet(css);
    Object.keys(got).forEach(function (k) {
      var o = out[k];
      if (o.body) {
        // a second file's answers go into the first one's page
        got[k].forEach(function (a) {
          o.more += a.outerHTML;
        });
        return;
      }
      arts.forEach(function (a, i) {
        a.setAttribute('data-nr', i);
      });
      var c = d.body.cloneNode(true),
        keep = got[k].map(function (a) {
          return a.getAttribute('data-nr');
        });
      [].forEach.call(c.querySelectorAll('article.ai-answer'), function (a) {
        if (keep.indexOf(a.getAttribute('data-nr')) < 0) a.remove();
        a.removeAttribute('data-nr');
      });
      o.body = c.innerHTML;
      o.css = css;
      o.lang = d.documentElement.lang;
      o.more = '';
    });
  };
  var readMd = function (t, own) {
    if (!t) return;
    var file = take(own),
      parts = t.split(/(<!-- ai-answer\b[^>]*-->)/);
    for (var i = 1; i < parts.length; i += 2) {
      var cm = parts[i],
        k = (cm.match(/anchor="([^"]*)"/) || [])[1] || '',
        id = (cm.match(/\bid="([^"]*)"/) || [])[1],
        text = parts[i + 1].trim();
      if (!file.shows(id, /hidden="1"/.test(cm))) continue;
      var o = put(k, id, (cm.match(/asked="([^"]*)"/) || [])[1]);
      (o.md = o.md || []).push(text);
      if (id) {
        if (one[id] && one[id].md != null) one[id].md += '\n\n———\n\n' + text;
        else if (!one[id]) one[id] = { md: text };
      }
    }
    file.end();
  };
  return Promise.all([
    hiddenAnswers(),
    Promise.all(readNames('html').map(readOut)),
    Promise.all(readNames('md').map(readOut)),
  ]).then(function (r) {
    hid = r[0];
    r[1].forEach(function (t, i) {
      readHtml(t, !i);
    });
    r[2].forEach(function (t, i) {
      readMd(t, !i);
    });
    Object.keys(out).forEach(function (k) {
      var o = out[k],
        doc = '';
      // the page of an answer is made when it is opened (it carries the formulas' script and fonts)
      Object.defineProperty(o, 'doc', {
        enumerable: true,
        get: function () {
          return doc || (doc = answerDoc(o));
        },
      });
    });
    ONE = one;
    return out;
  });
}
// the answers of one place as a page for the sandboxed frame
function answerDoc(o) {
  var b = o.body ? cleanAnswer(o.body) : document.createElement('div'),
    md = (o.md || [])
      .map(function (t) {
        return '<pre>' + escH(t) + '<\/pre>';
      })
      .join('<hr>');
  if (o.more) {
    var to = b.querySelector('main') || b,
      m = cleanAnswer(o.more);
    while (m.firstChild) to.appendChild(m.firstChild);
  }
  return answerPage(b.innerHTML + md, { css: o.css, lang: o.lang, plain: !o.body, script: WORDJS });
}
