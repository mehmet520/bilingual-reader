// question-sets.js - the tool's own questions and answer styles

// The ready questions (kind 'questions') and the answer styles (kind 'styles'): one list each, made of the tool's own (cfg.questions,
// cfg.styles; else the page's question set, cfg.questionSet) and what the reader changed. Only the difference is stored (LISTS: {edit: {id: {name,
// text}}, hide: [id], order: [id], own: [{id, name, text}]}), so an untouched row follows the display language and the module's or the tool's later
// wording. An item: {id, name, text, add, suits, chatOnly}; name and text: a text, {en, tr, de} or a function (x, lang), x null in Settings; a text
// for each kind of place: {word: {en …}, sentence: {…}, paragraph: {…}, any: {…}}. Every question is always in the row, at its place: only the reader
// hides one. suits says for which place it is recommended (marked, never moved or left out)
var LISTS = { questions: 'questionlist', styles: 'stylelist' };
var setName = cfg.questionSet || 'general';
if (!SETS[setName]) {
  console.error(
    'AiBridge: the question set “' +
      setName +
      '” is not in this page (head(question_set=…)); the page has: ' +
      Object.keys(SETS)
        .filter(function (n) {
          return n !== 'shared';
        })
        .join(', ')
  );
  setName = 'general';
}
function word(v, x, l) {
  if (typeof v === 'function') {
    try {
      v = v(x || null, l);
    } catch (e) {
      console.error(e);
      v = '';
    }
  }
  if (v && typeof v === 'object' && v.any) v = (x && (v[x.kind] || (x.kind === 'phrase' && v.word))) || v.any;
  if (v && typeof v === 'object') v = v[l] || v.en || '';
  return String(v == null ? '' : v).trim();
}
// a text of a set with its placeholders filled from cfg.questionValues ({exam: a text, {en, tr, de} or a function (x, lang)}): " ({level})" goes when
// the tool gives no value; any other text with a placeholder left takes the wording for any place, or is empty (a line not written)
function fill(t, x, l) {
  var vals = cfg.questionValues || {},
    miss = false,
    val = function (n) {
      return Object.prototype.hasOwnProperty.call(vals, n) ? word(vals[n], x, l) : '';
    };
  t = t
    .replace(/ \(\{([a-z][a-z0-9_]*)\}\)/g, function (m, n) {
      var v = val(n);
      return v ? ' (' + v + ')' : '';
    })
    .replace(/\{([a-z][a-z0-9_]*)\}/g, function (m, n) {
      var v = val(n);
      if (!v) miss = true;
      return v;
    });
  return miss ? '' : t;
}
function setText(v, x, l) {
  return v ? fill(word(v, x, l), x, l) || (v.any ? fill(word(v.any, x, l), x, l) : '') : '';
}
function byId(list, id) {
  return (list || []).filter(function (o) {
    return (o.id || o) === id;
  })[0];
}
// an item every set may take by its id: the general set's, then the shared ones
function common(k, id) {
  return byId((SETS.general || {})[k], id) || byId((SETS.shared || {})[k], id);
}
// the page's set, each item whole: what the set says over what the common item says; a text of the set's own takes no "add" from there
function setItems(k) {
  var S = SETS[setName] || {},
    g = SETS.general || {};
  return (S[k] || g[k] || []).map(function (o) {
    if (S === g || !S[k]) return o;
    if (typeof o === 'string') o = { id: o };
    return Object.assign({}, common(k, o.id), { retired: false }, o);
  });
}
function hostPrompt(k, l) {
  var p = cfg.prompts || {};
  return (p[l] || {})[k] || (p.en || {})[k] || null;
}
// the id of a style written as "Name: instruction": the known style with this English name, else made of the name
function lineId(p, known, i) {
  var n = styleName(p),
    m = known.filter(function (o) {
      return o.name && o.name.en === n;
    })[0];
  return m
    ? m.id
    : n
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 's' + i;
}
// the tool's list in one language, before the reader's changes. An item of the set marked "retired" is no longer offered: a tool may still name it,
// and a reader who had changed it keeps it (all: every item, for reading an older setting)
function baseItems(k, x, l, all) {
  var mod = setItems(k),
    list = cfg[k];
  if (list == null && k === 'styles' && !cfg.questionSet && hostPrompt('styles', l)) {
    // the older option prompts.<lang>.styles: "Name: instruction", the same order in every language
    var en = hostPrompt('styles', 'en') || [];
    return hostPrompt('styles', l).map(function (p, i) {
      if (typeof p !== 'string') return { id: p.id, name: word(p.name, x, l), text: word(p.text, x, l) };
      return { id: lineId(typeof en[i] === 'string' ? en[i] : p, mod, i), name: styleName(p), text: styleTip(p) };
    });
  }
  // a tool with its own default question (the older option prompts.<lang>.def) and neither a list nor a set shows no row of general questions
  if (list == null) {
    var ed = load(k).edit;
    list =
      k === 'questions' && !cfg.questionSet && hostPrompt('def', l)
        ? []
        : mod
            .filter(function (o) {
              return !o.retired || all || ed[o.id];
            })
            .map(function (o) {
              return o.id;
            });
  }
  var seen = {};
  return list
    .map(function (o) {
      if (typeof o === 'string') o = { id: o };
      var m = byId(mod, o.id) || common(k, o.id),
        mine = o.text != null,
        add = o.add != null ? o.add : mine || !m ? null : m.add,
        name,
        text;
      if (!o.id || seen[o.id] || !(m || o.name || mine)) {
        console.error('AiBridge ' + k + ': no such item in the set “' + setName + '”, or twice: ' + o.id);
        return null;
      }
      seen[o.id] = 1;
      m = m || {};
      text = mine ? word(o.text, x, l) : setText(m.text, x, l);
      if (!text && x) {
        text = mine ? word(o.text, null, l) : setText(m.text, null, l);
        console.error('AiBridge ' + k + ': no text of “' + o.id + '” for this place (' + x.kind + ')');
      }
      if (text && add) {
        add = setText(add, x, l);
        if (add) text += ' ' + add;
      }
      name = word(o.name, x, l) || word(m.name, x, l);
      return {
        id: o.id,
        name: name || styleName(text),
        text: text,
        suits: o.suits !== undefined ? o.suits : m.suits,
        note: m.note,
        chatOnly: !!(o.chatOnly !== undefined ? o.chatOnly : m.chatOnly),
        was: m.was,
      };
    })
    .filter(Boolean);
}
// the set's lines for the AI (its note), before the tool's own; one with a value the tool does not give is left out, or its "else" is written
function noteLines(x) {
  var n = [].concat((SETS[setName] || {}).note || []),
    l = lang();
  baseItems('questions', x, l).forEach(function (q) {
    n = n.concat(q.note || []);
  }); // what a question of the page asks for whenever it is used
  return n
    .map(function (o) {
      return setText(o.text || o, x, l) || setText(o.else, x, l);
    })
    .filter(Boolean);
}
