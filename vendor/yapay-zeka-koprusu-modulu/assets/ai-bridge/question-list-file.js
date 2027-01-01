// question-list-file.js - the list ai-questions.md: kept, shortened, read

// The question list ai-questions.md (shared by every page that uses the folder)
// in the list a context that one of the last 5 entries already has is written as "= #<its id>" (ai-question.md keeps it whole)
function shorter(text, es) {
  var m = text.match(FENCE);
  if (!m) return text;
  for (var i = es.length - 1; i >= Math.max(0, es.length - 5); i--) {
    var o = es[i].match(FENCE),
      id = (es[i].match(/\nid: (\S+)/) || [])[1];
    if (o && id && o[2] === m[2] && !/^= #/.test(o[2])) return text.replace(m[0], '\n= #' + id);
  }
  return text;
}
function fileOf(e) {
  var m = e.match(/\npage_file: (.*)/);
  if (!m) return '';
  try {
    return JSON.parse(m[1]).normalize('NFC');
  } catch (x) {
    return m[1].trim();
  }
}
// which entries stay: every entry the AI answered, and of this page's unanswered ones the last 2 (the AI reads the newest before it
// answers); other pages' entries are left to those pages; at most 300. A kept "= #<id>" whose entry drops out gets its context back.
function prune(all, ans, mine) {
  var open = [];
  all.forEach(function (e, i) {
    var id = (e.match(/\nid: (\S+)/) || [])[1];
    if (fileOf(e) === mine && !(id && ans && ans[id])) open.push(i);
  });
  var drop = {};
  open.slice(0, -2).forEach(function (i) {
    drop[i] = 1;
  });
  return keepN(
    all.filter(function (e, i) {
      return !drop[i];
    }),
    300,
    all
  );
}
function keepN(all, N, src) {
  var ctx = {};
  (src || all).forEach(function (e) {
    var id = (e.match(/\nid: (\S+)/) || [])[1],
      m = e.match(FENCE);
    if (id && m && !/^= #/.test(m[2])) ctx[id] = m[0];
  });
  var kept = all.slice(-N),
    ids = {};
  kept.forEach(function (e) {
    var id = (e.match(/\nid: (\S+)/) || [])[1];
    if (id) ids[id] = 1;
  });
  return kept.map(function (e) {
    return e.replace(/\n= #(\S+)/, function (r, id) {
      return ids[id] || !ctx[id] ? r : ctx[id];
    });
  });
}
// the ids answered in an answer file: <article data-id> (HTML) and <!-- ai-answer id --> (Markdown)
function answeredIds(html, md) {
  var ids = {};
  (String(html || '').match(/<article\b[^>]*\bdata-id="([^"]+)"/g) || [])
    .concat(String(md || '').match(/<!-- ai-answer\b[^>]*\bid="([^"]+)"/g) || [])
    .forEach(function (t) {
      ids[t.match(/id="([^"]+)"/)[1]] = 1;
    });
  return ids;
}
// the entries of a list (or of ai-question.md): {id, anchor, place, asked, page, file, question, name (of a ready question), style, source, quote}
function parseEntries(t) {
  var parts = String(t || '').split(NEXT);
  parts = parts.length > 1 ? parts.slice(1) : [String(t || '').replace(/^[\s\S]*?(?=---\ntype: )/, '')];
  return parts
    .filter(function (e) {
      return /\nid: /.test('\n' + e);
    })
    .map(function (e) {
      var g = function (k) {
        var m = ('\n' + e).match(new RegExp('\\n' + k + ': (.*)'));
        if (!m) return '';
        var v = m[1].trim();
        try {
          return /^"/.test(v) ? JSON.parse(v) : v;
        } catch (x) {
          return v;
        }
      };
      var body = e
          .split(/\n---\n/)
          .slice(1)
          .join('\n---\n'),
        bl = [];
      var more = false; // a question of several lines: the lines right under its first one belong to it
      body.split('\n').some(function (l) {
        if (/^(> |`{3})/.test(l)) return true;
        var m = l.match(/^\*\*[^*\n]+:\*\* ?(.*)$/);
        if (m) {
          bl.push(m[1]);
          more = true;
        } else if (/^\*\*/.test(l)) return true;
        else if (!l.trim()) more = false;
        else if (more) bl[bl.length - 1] += '\n' + l;
        return false;
      });
      var qt = (e.match(/\n> (.*)/) || [])[1] || '',
        src = g('question_source');
      return {
        id: g('id'),
        anchor: g('anchor'),
        place: g('place'),
        asked: g('asked'),
        page: g('page'),
        file: String(g('page_file') || '').normalize('NFC'),
        name: g('question_name'),
        question: src === 'typed' || src === 'ready' || !src ? bl[0] || '' : '',
        style: (src === 'preset' ? bl[0] : bl[1]) || '',
        source: src,
        quote: qt,
        mode: g('answer_mode'),
      };
    });
}
