// ai-bridge.js - the AI bridge (yapay-zeka-koprusu-modulu skill): a reader marks a place on a page and asks an AI about it. The place
// becomes one record (YAML header + question, answer style, quote, context, the host's extra fields and sections) that goes three
// parallel ways: saved for the AI in the folder the reader chose (ai/ai-question.md, newest; ai/ai-questions.md, the list), into the
// input field of a browser AI (any service with a prompt address; else copied and the service opened) or only to the clipboard. The
// AI's answers come back in one answer file per page (output/<title>_AI answers.html or .md) that the page reads and lists.
// The host tells the module where things are through hooks (placeOf, current, quoteOf, ...); nothing here knows a tool's class names.
// The texts, notices (the Undo ones too), the dialogs' behaviour (name, Esc, focus back, an outside click by the kind of window) and
// light dismiss are the page core's (sayfa-cekirdegi, PageCore). One global: AiBridge; needs PageCore and uses FolderChoice
// (klasor-secimi-modulu) for the folder; both come with its head(); no network. README.md of the skill: API and hooks.
var AiBridge = (function () {
  'use strict';
  var VERSION = '1.16.1';
  var TEXT = []; // [[en, tr, de]] interface strings (ai-bridge-text.json)
  var PROMPTS = {}; // {en: {preamble, chatintro, ...}, tr, de} (ai-bridge-prompts.json)
  var SETS = {}; // the question sets of the page: {general, shared, science …} (question-sets/*.json; head() puts in general and the ones the page asks for)
  var SERVICES = []; // the built-in AI services (ai-services.json)
  var SEP = '\n\n<!-- next entry -->\n\n',
    NEXT = /\n\n<!-- next entry -->\n\n(?=---\ntype: )/; // NEXT: where a list is split: the line between two records, not one a question quotes (Gemini 37)
  var FENCE = /\n(`{3,})text\n([\s\S]*?)\n\1(?=\n|$)/;
  var END = '<!-- ai-answers:end -->';
  var MAXQ = 2000,
    RECENT = 2 * 3600 * 1000;

  // ---------------------------------------------------------------- small helpers (pure; also used by the tests)
  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }
  function stamp(d) {
    var off = -d.getTimezoneOffset();
    return (
      d.getFullYear() +
      '-' +
      pad(d.getMonth() + 1) +
      '-' +
      pad(d.getDate()) +
      'T' +
      pad(d.getHours()) +
      ':' +
      pad(d.getMinutes()) +
      ':' +
      pad(d.getSeconds()) +
      (off >= 0 ? '+' : '-') +
      pad(Math.floor(Math.abs(off) / 60)) +
      ':' +
      pad(Math.abs(off) % 60)
    );
  }
  // time and a random part: unique across browsers, computers and cleared storage (261227-103455-k3q8)
  function newId(d) {
    return (
      String(d.getFullYear()).slice(2) +
      pad(d.getMonth() + 1) +
      pad(d.getDate()) +
      '-' +
      pad(d.getHours()) +
      pad(d.getMinutes()) +
      pad(d.getSeconds()) +
      '-' +
      (Math.random().toString(36) + '0000').slice(2, 6)
    );
  }
  var y = function (v) {
    return JSON.stringify(String(v == null ? '' : v));
  };
  function yv(v) {
    return typeof v === 'number' && isFinite(v) ? String(v) : typeof v === 'boolean' ? String(v) : y(v);
  }
  function fence(t) {
    var f = '```';
    while (t.indexOf(f) >= 0) f += '`';
    return f + 'text\n' + t + '\n' + f;
  }
  // cuts at a code point (never between the halves of an emoji) and marks the cut with " …"
  function cut(t, n) {
    if (t.length <= n) return t;
    var out = '',
      a = Array.from(t);
    for (var k = 0; k < a.length && out.length + a[k].length <= n - 2; k++) out += a[k];
    return out + ' …';
  }
  function wellFormed(t) {
    return t.toWellFormed
      ? t.toWellFormed()
      : t.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD');
  }
  var escH = PageCore.esc; // the page core's (no copies; Gemini 34)
  // 🗑 of a button that deletes data: boxed, never an unboxed ✕; its name in the tooltip and the aria-label (ui-template §10.2)
  var TRASH =
    '<svg class="aib-ic" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4.5h11M6.3 4.5V2.8h3.4v1.7M4 4.5l.7 8.7h6.6l.7-8.7M6.7 6.8v4.4M9.3 6.8v4.4"/></svg>';
  // a style's tip: what the AI is told, without the name the chip already shows (Gemini 40)
  function styleTip(p) {
    var n = styleName(p);
    return p.indexOf(n) === 0 ? p.slice(n.length).replace(/^\s*:\s*/, '') || p : p;
  }
  // the chip's tooltip says what it does, the AI's instruction quoted (not an order to the reader; Claude L15)
  function styleName(p) {
    var i = p.indexOf(':');
    return (i > 0 && i <= 30 ? p.slice(0, i) : p.split(/\s+/).slice(0, 3).join(' ')).trim();
  }
  function plain(t) {
    return String(t || '')
      .replace(/\$([^$]*)\$/g, '$1')
      .replace(/\\([A-Za-z]+)/g, '$1')
      .replace(/[{}]/g, '');
  }
  function langName(code, ui) {
    try {
      var n = new Intl.DisplayNames([ui], { type: 'language' }).of(code);
      if (n) return n.charAt(0).toLocaleUpperCase(ui) + n.slice(1);
    } catch (e) {}
    return code;
  }
  function typing(e) {
    return PageCore.editable(e.target);
  } // a text field (a checkbox or a range is not one: the page core's rule)

  // one record (no preamble) from its parts; the Python twin is scripts/ai_bridge/record.py build_record (the tests compare them)
  // r: {type, id, kind, asked, tool, page, page_file, place, anchor, link, ui_language, answer_language, question_source, answer_mode,
  //     answer_file, extra: {k: v}, question, style, quote, context, context_label, sections: [{label, text, fence}], labels: {q, style, ctx, chatq}};
  //     question_id and question_name only with question_source ready (a question of the row Ready questions, its text unchanged)
  function buildRecord(r) {
    var L = r.labels,
      head = [
        '---',
        'type: ' + (r.type || 'ai-question'),
        'id: ' + r.id,
        'kind: ' + (r.kind || 'question'),
        'asked: ' + r.asked,
        'tool: ' + y(r.tool),
        'page: ' + y(r.page),
        'page_file: ' + y(r.page_file),
        'place: ' + y(r.place),
        'anchor: ' + y(r.anchor),
        'link: ' + y(r.link),
        'ui_language: ' + r.ui_language,
        'answer_language: ' + r.answer_language,
        'question_source: ' + r.question_source,
      ].concat(r.question_id ? ['question_id: ' + y(r.question_id), 'question_name: ' + y(r.question_name)] : [], [
        'answer_mode: ' + r.answer_mode,
        'answer_file: ' + y(r.answer_file),
      ]);
    var ex = r.extra || {},
      keys = Object.keys(ex).filter(function (k) {
        return /^[a-z][a-z0-9_]*$/.test(k) && ex[k] != null;
      });
    if (keys.length) {
      head.push('extra:');
      keys.forEach(function (k) {
        head.push('  ' + k + ': ' + yv(ex[k]));
      });
    }
    head.push('---');
    var q = r.question || '',
      style = r.style || '',
      body = [''];
    body.push('**' + L.q + ':** ' + (q || (style ? '' : L.chatq)).trim());
    if (style) body.push('**' + L.style + ':** ' + style);
    var qt = r.quote || '';
    if (qt.replace(/^[^:]{0,40}:\s*$/, '').trim().length >= 3) body.push('', '> ' + qt.replace(/\n/g, '\n> ')); // not a bare label ("Calculation:")
    if (r.context)
      body.push(
        '',
        '**' + L.ctx + '**' + (r.context_label ? ' (' + r.context_label + ')' : '') + ':',
        fence(r.context)
      );
    (r.sections || []).forEach(function (s) {
      if (!s || !s.label || !String(s.text || '').trim()) return;
      if (s.fence) body.push('', '**' + s.label + ':**', fence(String(s.text)));
      else body.push('', '**' + s.label + ':** ' + String(s.text).replace(/\s*\n\s*/g, ' '));
    });
    return (
      head.join('\n') +
      '\n' +
      body
        .join('\n')
        .replace(/\*\*[^*\n]+:\*\* \n/g, '')
        .replace(/<!-- next entry -->/g, '&lt;!-- next entry -->') +
      '\n'
    );
  }

  // ---- the question list ai-questions.md (shared by every page that uses the folder)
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

  // ================================================================ an instance on a page
  function create(cfg) {
    cfg = cfg || {};
    var B = { cfg: cfg },
      mounted = { settings: [], language: [], list: [] },
      uid = 'aib' + Math.random().toString(36).slice(2, 7); // ids per instance (Claude L20)
    var rootEl = function () {
      var r = typeof cfg.root === 'function' ? cfg.root() : cfg.root;
      return r || document.querySelector('main') || document.body;
    };
    var lang = function () {
      var l = String((cfg.lang && cfg.lang()) || PageCore.lang() || 'en').slice(0, 2);
      return PROMPTS[l] ? l : 'en';
    };
    var V = PageCore.combo ? PageCore.combo('mod', 'V') : '⌘ V'; // the paste key of this computer ({v} in the texts; Gemini 41)
    function T(s, v) {
      // the host's translator first, else the module's table through the page core
      if (/\{v\}/.test(s)) {
        var w = {};
        for (var k in v || {}) w[k] = v[k];
        if (w.v == null) w.v = V;
        v = w;
      }
      if (cfg.t) {
        var h = cfg.t(s, v);
        if (h != null && h !== s) return h;
      }
      return PageCore.T(TEXT, s, v, lang());
    }
    B.t = T;
    function quoted(t, n) {
      return T('“{q}”', { q: t.length > n ? t.slice(0, n) + '…' : t });
    } // in the quotation marks of the display language
    // the prompts in the display language; a host may replace parts per language (cfg.prompts.tr.styles …)
    function P() {
      var l = lang(),
        o = {},
        a = PROMPTS[l] || PROMPTS.en || {},
        b = (cfg.prompts && cfg.prompts[l]) || {};
      Object.keys(a).forEach(function (k) {
        o[k] = a[k];
      });
      Object.keys(b).forEach(function (k) {
        o[k] = b[k];
      });
      return o;
    }
    B.prompts = function () {
      var o = P();
      o.def = defText();
      return o;
    };

    // ---- settings (the host may give its own store: {get(k), set(k, v)}; values are strings)
    // the tool's own prefix (cfg.key; two tools on file:// share one storage: their answer styles and service stay apart; Claude L17)
    var SK = (cfg.key || 'ai-bridge') + '.';
    var store = cfg.store || {
      get: function (k) {
        try {
          return localStorage.getItem(SK + k);
        } catch (e) {
          return null;
        }
      },
      set: function (k, v) {
        try {
          if (v == null) localStorage.removeItem(SK + k);
          else localStorage.setItem(SK + k, v);
        } catch (e) {}
      },
    };
    // Reset All Settings… of the settings module resets the AI choices too; what the reader made (own services, questions, answer styles) and
    // the folder stay (ui-template §4; Claude L19)
    if (cfg.settings && cfg.settings.resetKeys && !cfg.store)
      cfg.settings.resetKeys(
        ['askbtn', 'answer', 'service', 'ailang'].map(function (k) {
          return SK + k;
        })
      );
    function get(k, d) {
      var v = store.get(k);
      return v == null || v === '' ? d : v;
    }
    function set(k, v) {
      store.set(k, v);
      if (cfg.onSettings) cfg.onSettings(k, v);
      renderSettings();
    }
    B.get = get;
    B.set = set;
    var mode = function () {
      var m = get('answer', cfg.answerMode || 'html');
      return m === 'md' || m === 'chat' ? m : 'html';
    };

    // ---- the ready questions (kind 'questions') and the answer styles (kind 'styles'): one list each, made of the tool's own (cfg.questions,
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
    // what a question suits: one of 'word', 'phrase', 'sentence', 'paragraph' (x.kind; a phrase counts as a word too), 'formula' (one in the marked text; with
    // nothing marked, in the block asked about), 'answer' (the tool gives a section {kind: 'answer'}), a list of them, or a function (x) -> true, or the reason as a text
    var MATH = 'math,.katex,mjx-container,.MathJax';
    // the marked text decides, not the text around it: on a page with many formulas nearly every place would be marked. Nothing marked: the block; a
    // heading stands for what is under it (the place's context)
    function hasFormula(x, place) {
      var R = /\$\$|\$(?=[^\s$])[^$\n]*[^\s$]\$(?!\d)|\\\(|\\\[|\s[=≈≤≥∝]\s/;
      if (x.text) {
        if (R.test(quoteOf(x))) return true;
        var c = x.range && x.range.commonAncestorContainer;
        if (c && c.nodeType !== 1) c = c.parentElement;
        return !!(
          c &&
          (c.closest(MATH) ||
            [].some.call(x.range.cloneContents().querySelectorAll(MATH), function (e) {
              return e.textContent.trim();
            }))
        ); // not a formula the marking only touches
      }
      var el = x.el;
      if (!el || !el.closest) return R.test(place().context || '');
      if (el.closest('h1,h2,h3,h4,h5,h6'))
        return R.test(place().context || '') || !!el.closest('h1,h2,h3,h4,h5,h6').querySelector(MATH);
      var bl = el.closest('p,li,dd,dt,blockquote,td,th,figure') || el;
      return !!(bl.closest(MATH) || bl.querySelector(MATH)) || R.test(textOf(bl, { tex: true }));
    }
    var SUITS = {
      word: 'Suits a marked word',
      phrase: 'Suits a few marked words',
      sentence: 'Suits a marked sentence',
      paragraph: 'Suits a marked paragraph',
      here: 'Suits this paragraph',
      formula: 'Suits a place with a formula',
      answer: 'Suits a place with your answer',
    };
    function kindReason(x) {
      return T(SUITS[x.kind === 'paragraph' && !x.text ? 'here' : x.kind] || SUITS.here);
    }
    // {id: why} of the questions to mark for a place. When every one suits it, a mark says nothing: none
    function recommended(qs, x) {
      var out = {},
        n = 0,
        p = null,
        place = function () {
          return p || (p = placeInfo(x));
        };
      withKind(x);
      qs.forEach(function (q) {
        var why = '',
          s = q.suits;
        if (!s) return;
        if (typeof s === 'function') {
          try {
            s = s(x);
          } catch (e) {
            console.error(e);
            s = false;
          }
          why = s === true ? kindReason(x) : word(s || '', x, lang());
        } else
          [].concat(s).some(function (w) {
            if (w === 'answer') {
              if (
                (place().sections || []).some(function (c) {
                  return c && c.kind === 'answer' && String(c.text || '').trim();
                })
              )
                why = T(SUITS.answer);
            } else if (w === 'formula') {
              if (hasFormula(x, place)) why = T(SUITS.formula);
            } else if (w === x.kind || (w === 'word' && x.kind === 'phrase')) why = kindReason(x);
            return why;
          });
        if (why) {
          out[q.id] = why;
          n++;
        }
      });
      return n === qs.length ? {} : out;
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
    function load(k) {
      var o = {};
      try {
        o = JSON.parse(get(LISTS[k], '') || '{}') || {};
      } catch (e) {}
      return { edit: o.edit || {}, hide: o.hide || [], order: o.order || [], own: o.own || [] };
    }
    // ids in the reader's order; one the order does not know yet (new in the module) stands after the one before it in the tool's list, a new one of the reader's at the end
    function inOrder(ids, order) {
      var out = order.filter(function (id) {
        return ids.indexOf(id) >= 0;
      });
      ids.forEach(function (id, i) {
        if (out.indexOf(id) < 0) out.splice(/^own-/.test(id) ? out.length : i ? out.indexOf(ids[i - 1]) + 1 : 0, 0, id);
      });
      return out;
    }
    // every row, also the hidden ones: {id, name, text, base, own, hidden, changed, suits, chatOnly}
    function items(k, x) {
      var o = load(k),
        by = {},
        ids = [];
      baseItems(k, x, lang()).forEach(function (b) {
        var e = o.edit[b.id] || {};
        ids.push(b.id);
        by[b.id] = {
          id: b.id,
          name: e.name || b.name,
          text: e.text || b.text,
          base: b,
          own: false,
          changed: !!(e.name || e.text),
          suits: b.suits,
          chatOnly: b.chatOnly,
        };
      });
      // [] of the tool: no row at all, the reader's own ones neither
      if (ids.length)
        o.own.forEach(function (q) {
          ids.push(q.id);
          by[q.id] = {
            id: q.id,
            name: q.name || styleName(q.text),
            text: q.text,
            base: null,
            own: true,
            changed: false,
          };
        });
      return inOrder(ids, o.order).map(function (id) {
        by[id].hidden = o.hide.indexOf(id) >= 0;
        return by[id];
      });
    }
    function shown(k, x) {
      if (x) withKind(x);
      return items(k, x).filter(function (q) {
        return !q.hidden && q.text;
      });
    }
    // the ids this page shows. The store is the tool's, and another page of it may use another set: what is kept for ids unknown here stays as it is
    function hereIds(k, o) {
      return baseItems(k, null, lang())
        .map(function (b) {
          return b.id;
        })
        .concat(
          o.own.map(function (q) {
            return q.id;
          })
        );
    }
    // a new order of the ids shown here; an id only another page shows stays behind the one it stood behind
    function setOrder(o, ids) {
      var out = ids.slice();
      o.order.forEach(function (u, i) {
        if (out.indexOf(u) < 0) out.splice(i ? out.indexOf(o.order[i - 1]) + 1 : 0, 0, u);
      });
      o.order = out;
    }
    function moved(k, o) {
      var ids = hereIds(k, o);
      return inOrder(ids, o.order).join('\n') !== ids.join('\n');
    }
    function keep(k, o) {
      // without drawing the settings again: the list draws itself, a field being typed in stays
      Object.keys(o.edit).forEach(function (id) {
        if (!o.edit[id].name && !o.edit[id].text) delete o.edit[id];
      });
      var ids = hereIds(k, o);
      if (
        !moved(k, o) &&
        o.order.every(function (id) {
          return ids.indexOf(id) >= 0;
        })
      )
        o.order = [];
      var n = {},
        any = false;
      Object.keys(o).forEach(function (p) {
        if (Object.keys(o[p]).length) {
          n[p] = o[p];
          any = true;
        }
      });
      // '{}': moved over from the older setting and back at the default (the older value stays for pages made with an older module)
      var v = any ? JSON.stringify(n) : k === 'styles' && get('styles', '') ? '{}' : null;
      store.set(LISTS[k], v);
      if (cfg.onSettings) cfg.onSettings(LISTS[k], v);
    }
    // the older setting <key>.styles (one text, a style per line, in the language of that day) read once into the list: a line as it came is
    // untouched, one with a known name or a known text is changed, every other one is the reader's own. One that is missing is hidden only when the
    // reader's older list had it: the tool's own older styles (cfg.oldStyles: {en: ['Name: instruction', …], tr, de}), else the module's five; a style
    // that came later is shown
    var OLDFIVE = ['brief', 'steps', 'detail', 'example', 'drawing'];
    function oldText(old) {
      var gen = (SETS.general || {}).styles || [],
        O = { all: [], here: {}, host: [], had: [] };
      var same = function (a, n) {
        return a.name === n.name && a.text === n.text;
      };
      O.lines = old
        .split('\n')
        .map(function (l) {
          return l.trim();
        })
        .filter(Boolean)
        .map(function (l) {
          return { name: styleName(l), text: styleTip(l) };
        });
      Object.keys(PROMPTS).forEach(function (l) {
        baseItems('styles', null, l, true).forEach(function (b) {
          O.here[b.id] = 1;
          [b.text]
            .concat(
              (b.was || []).map(function (t) {
                return word(t, null, l);
              })
            )
            .forEach(function (t) {
              O.all.push({ id: b.id, name: b.name, text: t });
            });
        });
        gen.forEach(function (o) {
          [o.text].concat(o.was || []).forEach(function (t) {
            O.all.push({ id: o.id, name: word(o.name, null, l), text: word(t, null, l), gen: true });
          });
        });
        ((cfg.oldStyles || {})[l] || []).forEach(function (p, i) {
          O.host.push({ id: lineId((cfg.oldStyles.en || [])[i] || p, gen, i), name: styleName(p), text: styleTip(p) });
        });
      });
      O.all = O.all.concat(O.host);
      O.known = function (n) {
        return O.all.some(function (a) {
          return same(a, n);
        });
      };
      O.fromHost = function (n) {
        return O.host.some(function (a) {
          return same(a, n);
        });
      };
      if (cfg.oldStyles)
        O.had = O.host.map(function (b) {
          return b.id;
        });
      else if (!cfg.questionSet && hostPrompt('styles', 'en')) O.had = Object.keys(O.here);
      // a text without one line of the module's as it came is from a list the module does not know: nothing in it says what the reader took out
      else if (
        O.lines.some(function (n) {
          return O.all.some(function (a) {
            return a.gen && same(a, n);
          });
        })
      )
        O.had = OLDFIVE;
      O.had = O.had.filter(function (id, i) {
        return O.had.indexOf(id) === i;
      });
      return O;
    }
    function readOld(O) {
      var o = { edit: {}, hide: [], order: [], own: [] },
        used = {},
        res = [];
      var take = function (same, put) {
        O.lines.forEach(function (n, i) {
          if (res[i]) return;
          var b = O.all.filter(function (a) {
            return !used[a.id] && same(a, n);
          })[0];
          if (!b) return;
          used[b.id] = 1;
          res[i] = b.id;
          if (put) o.edit[b.id] = put(n);
        });
      };
      var low = function (t) {
        return t.toLocaleLowerCase();
      };
      take(function (a, n) {
        return a.name === n.name && a.text === n.text;
      });
      take(
        function (a, n) {
          return O.here[a.id] && low(a.name) === low(n.name);
        },
        function (n) {
          return { text: n.text };
        }
      );
      take(
        function (a, n) {
          return O.here[a.id] && a.text === n.text;
        },
        function (n) {
          return { name: n.name };
        }
      );
      O.lines.forEach(function (n, i) {
        if (!res[i]) {
          res[i] = newOwn() + i;
          o.own.push({ id: res[i], name: n.name, text: n.text });
        }
      });
      o.hide = O.had.filter(function (id) {
        return !used[id];
      });
      o.order = res;
      return o;
    }
    // a list moved over before the module knew the tool's older styles: they were taken for the reader's changes, and a style that came later was
    // hidden. Read again once, only when that shows and the reader has not touched the list since; nothing is hidden that is not hidden now
    function mend(O) {
      var o = load('styles'),
        at = {},
        bad = false,
        wrong = false;
      var line = function (id, fits) {
        var i = -1;
        O.lines.some(function (n, k) {
          if (at[k] || !fits(n)) return false;
          i = k;
          return true;
        });
        if (i < 0) bad = true;
        else {
          at[i] = id;
          if (O.fromHost(O.lines[i])) wrong = true;
        }
      };
      o.own.forEach(function (q) {
        line(q.id, function (n) {
          return n.name === q.name && n.text === q.text;
        });
      });
      Object.keys(o.edit).forEach(function (id) {
        var e = o.edit[id];
        line(id, function (n) {
          return (!e.text || n.text === e.text) && (!e.name || n.name === e.name);
        });
      });
      O.lines.forEach(function (n, i) {
        if (at[i]) return;
        var b = O.all.filter(function (a) {
          return a.name === n.name && a.text === n.text;
        })[0];
        if (b) at[i] = b.id;
        else bad = true;
      });
      var ids = O.lines.map(function (n, i) {
          return at[i];
        }),
        now = inOrder(hereIds('styles', o), o.order).filter(function (id) {
          return ids.indexOf(id) >= 0;
        });
      if (
        bad ||
        !wrong ||
        o.hide.some(function (id) {
          return ids.indexOf(id) >= 0;
        }) ||
        now.join('\n') !==
          ids
            .filter(function (id) {
              return now.indexOf(id) >= 0;
            })
            .join('\n')
      )
        return;
      var n = readOld(O);
      n.hide = n.hide.filter(function (id) {
        return o.hide.indexOf(id) >= 0;
      });
      keep('styles', n);
    }
    function moveStyles() {
      var old = get('styles', '');
      if (!old) return;
      if (!store.get(LISTS.styles)) keep('styles', readOld(oldText(old)));
      else if (cfg.oldStyles && !store.get('stylesmoved')) mend(oldText(old));
      if (cfg.oldStyles) store.set('stylesmoved', '1');
    }
    function newOwn() {
      return 'own-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    }
    moveStyles();
    // a style as the AI is told it: "Briefly: State the core idea …"
    function styleLine(q) {
      return q.text.indexOf(q.name) === 0 ? q.text : q.name + ': ' + q.text;
    }
    var styles = function () {
      return shown('styles').map(styleLine);
    };
    B.styles = styles;
    // the ready questions the reader sees for a target; AI.save, send, copyOnly, record and chatText take one in place of a text. suits: why it is
    // recommended for this place ('': not marked)
    B.questions = function (x) {
      x = x || target();
      var qs = shown('questions', x),
        why = x ? recommended(qs, x) : {};
      return qs.map(function (q) {
        return { id: q.id, name: q.name, text: q.text, chatOnly: !!q.chatOnly, suits: why[q.id] || '' };
      });
    };
    // the default question (nothing typed, no style): the tool's own, the set's, else the ready question "explain" as the reader has it
    function defText(x) {
      var own = hostPrompt('def', lang());
      if (own) return word(own, x, lang());
      own = setText((SETS[setName] || {}).default, x, lang());
      if (own) return own;
      var q =
        items('questions', x).filter(function (i) {
          return i.id === 'explain' && i.text;
        })[0] || 0;
      return q ? q.text : setText((common('questions', 'explain') || {}).text, x, lang());
    }
    // a question of any form -> {text, id, name, chatOnly}: a text, or a ready question
    function asked(q) {
      return q && typeof q === 'object' ? q : { text: String(q == null ? '' : q) };
    }

    // ---- the page: its title and file; the answer file's name
    function pageInfo() {
      var p = cfg.page ? cfg.page() : {},
        file =
          p.file ||
          PageCore.safeDecode(location.protocol === 'file:' ? location.pathname : location.href.split('#')[0]);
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

    // ---- services: the built-in list and the reader's own (Settings > AI > AI services)
    function own() {
      try {
        return JSON.parse(get('services', '[]')) || [];
      } catch (e) {
        return [];
      }
    }
    function services() {
      return SERVICES.concat(
        own().map(function (s) {
          return {
            id: s.id,
            name: s.name,
            url: s.url,
            fills: /\{q\}/.test(s.url) ? 'unknown' : 'copy',
            max: 6000,
            own: true,
          };
        })
      );
    }
    function service(id) {
      var all = services();
      return (
        all.filter(function (s) {
          return s.id === (id || get('service', cfg.service || 'chatgpt'));
        })[0] || all[0]
      );
    }
    B.services = services;
    B.service = service;

    // ================================================================ the folder (FolderChoice: the folder chosen before, this page's
    // folder, Downloads, another folder). Each page has its own folder (template § 7); several pages may choose the same one.
    var FC = window.FolderChoice,
      SUBS = ['ai', 'output'].concat(cfg.subfolders || []);
    var key = cfg.folderKey || 'ai:' + pageInfo().file,
      OWED = 'deleted:' + pageInfo().file;
    // the folder itself (chosen, paused, left) is the folder choice module's (FolderChoice.folder): every module of the page that writes into it shares it. A folder
    // that is gone counts as live here, as before: the write that fails says so
    var PL =
      FC && FC.folder
        ? FC.folder({
            key: key,
            subfolders: SUBS,
            lang: lang,
            page: cfg.folderPage,
            kept: {
              key: SK + 'downloads:' + key,
              get: function () {
                return get('downloads:' + key, '') === '1';
              },
              set: function (on) {
                store.set('downloads:' + key, on ? '1' : null);
              },
            },
            inside: function (f) {
              note(
                T('“{f}” is a folder this page makes inside the chosen folder. Choose the folder above it.', { f: f }),
                [{ label: T('Choose Folder…'), run: chooseFolder }, { label: T('Not Now') }]
              );
            },
          })
        : null;
    var F = {
      get state() {
        var s = PL ? PL.state() : 'none';
        return s === 'missing' ? 'live' : s;
      },
      get dir() {
        return PL ? PL.dir() : null;
      },
    };
    var folderHooks = [];
    function emit() {
      renderSettings();
      B.reload();
      if (cfg.onFolder) cfg.onFolder(B.folder());
      folderHooks.forEach(function (f) {
        try {
          f(B.folder());
        } catch (e) {
          console.error(e);
        }
      });
    }
    // for another module that keeps a file of the page in the same folder (the word meanings module's word requests):
    // B.onFolder(f): told when the folder or its state changes. B.saveFile({sub, suffix, whose(text), text(name)}) -> Promise of the path written, or
    // false (no folder, or it cannot be written): <folder>/<sub>/<page title><suffix>; whose(text) gives the page a file that is there belongs to (null: nobody's),
    // another page's is left alone and this page takes a name of its own (the page core's ownName). One write after the other with the questions' writes
    B.onFolder = function (f) {
      if (folderHooks.indexOf(f) < 0) folderHooks.push(f);
      return B;
    };
    B.fileName = function (suffix) {
      return store.get('file:' + suffix + ':' + pageInfo().file) || base() + suffix;
    };
    B.page = function () {
      return pageInfo();
    };
    B.saveFile = function (o) {
      if (F.state !== 'live') return Promise.resolve(false);
      var dir = F.dir,
        name0 = F.dir.name,
        mine = pageInfo().file,
        d = null;
      var job = function () {
        return dir
          .getDirectoryHandle(o.sub, { create: true })
          .then(function (x) {
            d = x;
            return PageCore.ownName({
              name: base() + o.suffix,
              now: B.fileName(o.suffix),
              page: mine,
              suffix: new RegExp(o.suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'),
              taken: function (n) {
                return readIn(d, n).then(function (t) {
                  if (!t) return false;
                  var w = o.whose ? o.whose(t) : null;
                  return w != null && String(w).normalize('NFC') !== mine;
                });
              },
              renamed: function (n) {
                store.set('file:' + o.suffix + ':' + mine, n);
              },
            });
          })
          .then(function (n) {
            return putIn(d, n, o.text(n)).then(function () {
              return name0 + '/' + o.sub + '/' + n;
            });
          });
      };
      return inTurn(job).catch(function (e) {
        denied(e, dir);
        return false;
      });
    };
    // one write after the other, also across open pages; every file is read and written by the folder choice module (its put gives up a failed write)
    function inTurn(job) {
      return FC.inTurn('ai-bridge-questions', job);
    }
    function denied(e, dir) {
      var no = FC.kindOf(e) === 'paused';
      if (no && dir === F.dir) PL.trouble(e);
      return no;
    } // the access ended: saving is paused, the page says so
    // the same file into Downloads, for the reader's own click only (Downloads chosen, or a browser without the folder window: the page cannot write there by
    // itself). -> the file's name; the browser numbers a second one ("… (1).json")
    B.downloadFile = function (o) {
      var n = base() + o.suffix;
      PageCore.download(n, new Blob([o.text(n)], { type: o.type || 'application/json;charset=utf-8' }));
      return n;
    };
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
      var desc = say('description', function () {
        return T('The page keeps its files in sub-folders here: {list}.', { list: SUBS.join(', ') });
      });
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

    function putIn(d, name, text) {
      return FC.put(d, name, text);
    }
    // a file that is not there reads as empty; any other reading error stops the write that needed it (the list is never replaced by
    // a list read as empty; Codex 18)
    function readIn(d, name) {
      return FC.read(d, name).then(function (f) {
        return f ? f.text : '';
      });
    }
    function sub(n, make) {
      return F.dir.getDirectoryHandle(n, { create: !!make });
    }
    function newAnswerFile(m) {
      var t = pageInfo().title,
        ul = lang(),
        h = T('AI answers'),
        lead = T('Answers of an AI to questions asked on the page “{t}”. The newest is at the end.', { t: t });
      if (m === 'md')
        return (
          '# ' +
          t +
          ' – ' +
          h +
          '\n' +
          pageMark('md') +
          '\n\n' +
          lead +
          '\n\n_' +
          T(
            'For the AI: append each answer at the end: first a line <!-- ai-answer id="ID" anchor="ANCHOR" asked="ASKED" --> with the values id, anchor and asked of the question record, then a heading ## with the place, the question as a quote (>), then the answer; formulas $…$; never change earlier answers.'
          ) +
          '_\n'
        );
      return (
        AiBridge.TEMPLATE ||
        '<!DOCTYPE html>\n<html lang="{{LANG}}"><head><meta charset="utf-8"><title>{{TITLE}}<\/title><\/head><body><main><h1>{{HEADING}}<\/h1><p class="lead">{{LEAD}}<\/p>\n' +
          END +
          '\n<\/main><\/body><\/html>\n'
      )
        .replace('{{KATEX}}', function () {
          return '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css"><script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"><\/script><script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js" onload="renderMathInElement(document.body,{delimiters:[{left:\'$$\',right:\'$$\',display:true},{left:\'$\',right:\'$\',display:false}],throwOnError:false})"><\/script>';
        })
        .replace('{{LANG}}', function () {
          return ul;
        })
        .replace('{{TITLE}}', function () {
          return escH(t + ' – ' + h);
        })
        .replace('{{HEADING}}', function () {
          return escH(t + ' – ' + h);
        })
        .replace('{{LEAD}}', function () {
          return escH(lead);
        }); // a function: "$&" or "$$" in a title stays as it is (Gemini 25)
    }
    // the page's name goes into the file's head: another page with the same title then leaves this file alone
    var newAnswerText = function (m) {
      var t = newAnswerFile(m);
      return m === 'md'
        ? t
        : t.replace(/<title>/, function (x) {
            return pageMark('html') + '\n' + x;
          });
    };
    B.newAnswerFile = newAnswerText;

    // the job keeps the folder and mode it was asked with.
    // Resolves: the path written ("Folder/ai/ai-question.md"), false (no folder), {error: 'denied' | 'failed', partly}
    function writeRecord(text, note0, m) {
      if (F.state !== 'live') return Promise.resolve(F.state === 'paused' ? { error: 'denied' } : false);
      var to = { dir: F.dir, name: F.dir.name, m: m || mode() };
      return inTurn(function () {
        return write1(text, note0, to);
      });
    }
    function write1(text, note0, to) {
      var first = false,
        ai,
        out,
        mine = pageInfo().file;
      var fail = function (e) {
        return { error: denied(e, to.dir) ? 'denied' : 'failed', partly: first };
      };
      // the record names the answer file: when the page has just taken a name of its own, the record says that one
      return ownNames(to.dir)
        .then(function () {
          if (to.m !== 'chat')
            text = text.replace(/\nanswer_file: .*/, function () {
              return '\nanswer_file: ' + y('../output/' + answerName(to.m));
            });
          return to.dir.getDirectoryHandle('ai', { create: true });
        })
        .then(function (d) {
          ai = d;
          return putIn(ai, 'ai-question.md', note0 + '\n' + text);
        })
        .then(function () {
          first = true;
          // In Chat (no file): only ai-question.md, for an AI that reads the folder; no entry in the list, so it is not listed as answered
          if (to.m === 'chat') return;
          return to.dir
            .getDirectoryHandle('output', { create: true })
            .then(function (o) {
              out = o;
              return Promise.all(
                [readIn(ai, 'ai-questions.md')].concat(
                  readNames('html')
                    .concat(readNames('md'))
                    .map(function (n) {
                      return readIn(out, n);
                    })
                )
              );
            })
            .then(function (r) {
              var es = r[0].split(NEXT).slice(1),
                t = r.slice(1).join('\n');
              return putIn(
                ai,
                'ai-questions.md',
                note0 + SEP + prune(es.concat([shorter(text, es)]), answeredIds(t, t), mine).join(SEP)
              );
            })
            .then(function () {
              var n = answerName(to.m);
              return out.getFileHandle(n).then(
                function () {},
                function () {
                  return putIn(out, n, newAnswerText(to.m));
                }
              );
            });
        })
        .then(function () {
          return to.name + '/ai/ai-question.md';
        }, fail);
    }

    // ================================================================ the place and the record
    // what is asked about: the marked text in the root (not in a field), else the host's current place (cfg.current), else nothing
    // the text of a place (an element or a Range), the page core's plainText: only what is shown, without buttons, fields and the notes' marks, a
    // figure as "[Figure: caption]". The host's own parts: the page core's textRules (for every module), or cfg.text = {skip, as} for the bridge alone; o.tex: formulas as $TeX$
    var OWN = cfg.text || {},
      NOPART = '[data-ai-skip]' + (OWN.skip ? ',' + OWN.skip : '');
    function textOf(x, o) {
      var t = PageCore.readText(
        x,
        Object.assign({ shown: true, skip: NOPART, as: OWN.as, figures: T('Figure') }, o || {})
      );
      return t
        .replace(/[ \t\u00a0]+/g, ' ')
        .replace(/ *\n */g, '\n')
        .replace(/\n{2,}/g, '\n')
        .trim();
    }
    B.textOf = textOf;
    function flat(s) {
      return s.replace(/\s+/g, ' ').trim();
    }
    function target() {
      var sel = window.getSelection(),
        r = rootEl(),
        t = sel && !sel.isCollapsed && sel.rangeCount ? flat(textOf(sel.getRangeAt(0))) : '',
        el = null,
        rg = null; // a formula once (the page core's plainText)
      if (t) {
        rg = sel.getRangeAt(0);
        var n = rg.startContainer;
        el =
          n &&
          (n.nodeType === 1
            ? n.childNodes[rg.startOffset] && n.childNodes[rg.startOffset].nodeType === 1
              ? n.childNodes[rg.startOffset]
              : n
            : n.parentElement);
        if (!el || !r.contains(el) || el.closest('textarea,input,select,[contenteditable="true"],.aib-dlg,.aib-bar')) {
          el = null;
          t = '';
          rg = null;
        }
      }
      if (!el && cfg.current) {
        var c = cfg.current();
        if (c) return withKind(c.nodeType ? { text: '', el: c, range: null } : c);
      }
      if (!el) return null;
      return withKind({ text: t, el: el, range: rg ? rg.cloneRange() : null });
    }
    B.target = target;
    // x.kind, what is marked: 'word', 'phrase' (a few words of a sentence), 'sentence' (a whole one, most of it or more than 8 words) or 'paragraph'
    // (several sentences, or nothing marked: the block at the reading line). The tool's when(x), name(x), text(x) read it; a tool may set its own
    function withKind(x) {
      if (x && !x.kind) {
        try {
          x.kind = kindOf(x);
        } catch (e) {
          x.kind = x.text ? 'sentence' : 'paragraph';
        }
      }
      return x;
    }
    function words(t, l) {
      // how many
      if (!window.Intl || !Intl.Segmenter)
        return t.split(/[^\p{L}\p{N}'’-]+/u).filter(function (p) {
          return /[\p{L}\p{N}]/u.test(p);
        }).length;
      var g;
      try {
        g = new Intl.Segmenter(l, { granularity: 'word' });
      } catch (e) {
        g = new Intl.Segmenter('en', { granularity: 'word' });
      }
      return Array.from(g.segment(t)).filter(function (p) {
        return p.isWordLike;
      }).length;
    }
    function sentences(t, l) {
      return PageCore.sentences.cut(t, l).filter(function (p) {
        return /[\p{L}\p{N}]/u.test(p);
      });
    }
    function kindOf(x) {
      var t = flat(x.text || '');
      if (!t) return 'paragraph';
      var le = x.el && x.el.closest && x.el.closest('[lang]'),
        l = (le && le.lang) || lang(),
        n = words(t, l);
      if (n <= 1) return 'word';
      if (sentences(t, l).length > 1) return 'paragraph';
      if (n > 8 || (n > 2 && /[.!?…]["'”“’»)\]]*$/.test(t))) return 'sentence';
      var bl = x.el && x.el.closest && x.el.closest('p,li,dd,dt,blockquote,td,th,figcaption'),
        whole = bl
          ? sentences(flat(textOf(bl)), l).filter(function (s) {
              return s.indexOf(t) >= 0;
            })[0]
          : '';
      var m = whole ? words(whole, l) : 0;
      return m > 2 && n / m >= 0.7 ? 'sentence' : 'phrase';
    }
    // a menu click may clear the selection: the host calls capture() when its menu opens, ask() then takes it (one minute)
    var CAP = null;
    B.capture = function () {
      var x = target(),
        now = Date.now();
      if (x && (x.text || !CAP || now - CAP.t > 1000)) CAP = { x: x, t: now };
    };
    function captured() {
      var c = CAP;
      CAP = null;
      return c && Date.now() - c.t < 60000 ? c.x : target();
    }

    // the default place: the headings before it (h1–h4, as a path), the nearest id, the block around it
    function defaultPlace(x) {
      var r = rootEl(),
        el = x.el,
        stack = [];
      [].forEach.call(r.querySelectorAll('h1,h2,h3,h4'), function (h) {
        if (!(h === el || h.contains(el) || h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) return;
        var lv = +h.tagName.slice(1);
        while (stack.length && stack[stack.length - 1].lv >= lv) stack.pop();
        stack.push({ lv: lv, h: h });
      });
      var idEl = el.closest('[id]'),
        anchor = idEl && r.contains(idEl) && idEl !== r ? idEl.id : '';
      if (!anchor)
        for (var i = stack.length - 1; i >= 0; i--)
          if (stack[i].h.id) {
            anchor = stack[i].h.id;
            break;
          }
      var block = el.closest('p,li,dd,dt,blockquote,td,th,pre,figure,tr') || el,
        ctx = textOf(block, { tex: true });
      var title = pageInfo().title.replace(/\s+/g, ' ').trim(); // the page's own title (often the h1) is the record's page, not a part of the place
      return {
        place: stack
          .map(function (s) {
            return flat(textOf(s.h, { shown: false })).slice(0, 90);
          })
          .filter(function (t) {
            return t && t !== title;
          })
          .join(' › '),
        anchor: anchor,
        link: location.href.split('#')[0] + (anchor ? '#' + anchor : ''),
        context: ctx,
        context_label: '',
        extra: {},
        sections: [],
      };
    }
    // the host's hook wins field by field: placeOf(x) -> {place, anchor, link, context, context_label, extra, sections, quote, chat}
    function placeInfo(x) {
      var d = defaultPlace(x),
        h = cfg.placeOf ? cfg.placeOf(x) || {} : {};
      Object.keys(h).forEach(function (k) {
        if (h[k] != null) d[k] = h[k];
      });
      if (h.anchor != null && h.link == null) d.link = location.href.split('#')[0] + (h.anchor ? '#' + h.anchor : '');
      return d;
    }
    B.placeOf = placeInfo;
    // the marked text as the record has it: the host's own, else with every formula as $TeX$ (what an AI reads best)
    function quoteOf(x) {
      return x.text
        ? (cfg.quoteOf ? cfg.quoteOf(x) : x.range ? flat(textOf(x.range, { tex: true })) : '') || x.text
        : '';
    }
    function answerLang() {
      var a = get('ailang', 'auto');
      return a && a !== 'auto' ? a : lang();
    }
    // record(x, question, style, kind) -> the record text (no preamble); fixed {id, asked} only for tests
    // q: a text or a ready question; one the AI has to answer in the chat (chatOnly) has no answer file, whatever the setting says
    function modeOf(q) {
      return asked(q).chatOnly ? 'chat' : mode();
    }
    function record(x, q0, style, kind, fixed) {
      var Q = asked(q0),
        q = Q.text,
        p = placeInfo(x),
        pi = pageInfo(),
        m = modeOf(q0),
        d0 = new Date(),
        L = P(),
        ctx = String(p.context || '');
      if (ctx.length > 6000) ctx = ctx.slice(0, 6000) + ' …';
      var r = {
        type: cfg.recordType || 'ai-question',
        id: (fixed && fixed.id) || newId(d0),
        kind: kind || 'question',
        asked: (fixed && fixed.asked) || stamp(d0),
        tool: cfg.tool || '',
        page: pi.title,
        page_file: pi.file,
        place: p.place,
        anchor: p.anchor,
        link: p.link,
        ui_language: lang(),
        answer_language: answerLang(),
        question_source: q ? (Q.id ? 'ready' : 'typed') : style ? 'preset' : 'chat',
        question_id: q && Q.id ? Q.id : '',
        question_name: q && Q.id ? Q.name || '' : '',
        answer_mode: m,
        answer_file: m === 'chat' ? '' : '../output/' + answerName(m),
        extra: p.extra,
        question: q,
        style: style,
        quote: quoteOf(x),
        context: ctx,
        context_label: p.context_label,
        sections: p.sections,
        labels: { q: L.q, style: L.style, ctx: L.ctx, chatq: L.chatq },
      };
      B.lastFields = r;
      return buildRecord(r);
    }
    B.record = record;
    function preamble(x) {
      var L = P(),
        out =
          L.preamble.join('\n').replace('{def}', function () {
            return defText(x);
          }) + '\n';
      var ex = cfg.preambleExtra ? cfg.preambleExtra(lang()) : null;
      if (ex && !Array.isArray(ex)) ex = ex[lang()] || ex.en;
      ex = noteLines(x).concat(ex || []);
      if (ex.length) out += '\n' + L.tool + '\n' + ex.join('\n') + '\n';
      return out;
    }
    B.preamble = preamble;
    // the message for a chat: a short intro, the question, where, the quote and the context; at most max characters (the context is
    // cut first, then the quote); a question longer than 2,000 characters is cut (the whole record goes to the clipboard)
    function chatText(x, question, style, max) {
      max = max || 6000;
      question = asked(question).text;
      var p = placeInfo(x),
        pi = pageInfo(),
        L = P(),
        ul = lang(),
        ctx = String(p.context || '').replace(/\s*\n\s*/g, ' ¶ ');
      var where = cut(pi.title + (p.place ? ' › ' + p.place : '') + (p.chat ? ' · ' + p.chat : ''), 400);
      var qq = question || (style ? '' : defText(x)),
        cutQ = qq.length > MAXQ;
      var q = (qq ? L.q + ': ' + cut(qq, MAXQ) : '') + (style ? (qq ? '\n' : '') + L.style + ': ' + style : ''),
        quote = quoteOf(x).replace(/\s+/g, ' ');
      if (quote.replace(/^[^:]{0,40}:\s*$/, '').trim().length < 3) quote = '';
      var ex = noteLines(x)
        .concat(cfg.chatExtra ? cfg.chatExtra(lang()) || [] : [])
        .join(' ');
      var intro = L.chatintro + (ex ? ' ' + ex : '') + L.ansin.replace('{l}', langName(answerLang(), ul));
      var secs = (p.sections || [])
        .filter(function (s) {
          return s && s.label && String(s.text || '').trim() && s.chat !== false;
        })
        .map(function (s) {
          return s.label + ': ' + cut(String(s.text).replace(/\s+/g, ' '), 600);
        });
      var make = function (qt, cx) {
        return [intro, '', q, '', where]
          .concat(qt ? ['', '> ' + qt] : [])
          .concat(cx ? ['', L.ctx + ': ' + cx] : [])
          .concat(secs.length ? [''].concat(secs) : [])
          .join('\n');
      };
      var room = max - make('', '').length - 12;
      if (quote.length > room) {
        quote = cut(quote, Math.max(0, room));
        ctx = '';
      } else {
        room -= quote.length;
        if (quote && ctx.indexOf(quote) >= 0 && ctx.length > room) {
          var i = ctx.indexOf(quote),
            s0 = Math.max(0, i - Math.floor((room - quote.length) / 2));
          ctx = cut((s0 ? '… ' : '') + ctx.slice(s0), room);
        } else if (ctx.length > room) ctx = room > 20 ? cut(ctx, room) : '';
      }
      return { text: wellFormed(cut(make(quote, ctx), max)), cut: cutQ };
    }
    B.chatText = chatText;

    // ================================================================ clipboard, notices
    // -> Promise of true when the text is on the clipboard: execCommand's answer, else the Clipboard API's (Codex 19)
    function copy(text) {
      B.lastCopy = text;
      return PageCore.copy(text);
    } // the core's helper (ÖNERİ-523): the marked text stays marked
    // what the reader is told after a copy: the message when it worked, else that it did not
    function copied(p, say) {
      return p.then(function (ok) {
        if (ok) say();
        else
          PageCore.notify(
            T(
              'Not copied: the browser did not allow the clipboard. Allow it for this page, or copy the text yourself.'
            ),
            { stay: true, lang: lang() }
          );
        return ok;
      });
    }
    B.copy = copy;
    // notices: the page core's (ui-template § 10.10: times, the Notices setting, Undo, ⌘ Z); buttons: [{label, title, run}] with
    // onClose / onTime (a deletion is committed when its notice goes without Undo). The host may give its own plain notice (cfg.toast).
    function toast(text, buttons, ms) {
      if (cfg.toast && !buttons) {
        cfg.toast(text);
        return;
      }
      var b = (buttons || []).filter(function (x) {
        return x.run;
      })[0]; // an Undo button goes as Undo (⌘ Z, its tip; Gemini 5)
      return PageCore.notify(text, {
        lang: lang(),
        ms: ms,
        undo: b && b.undo ? b.run : null,
        undoLabel: b && b.undo ? b.label : null,
        action: b && !b.undo ? { label: b.label, run: b.run } : null,
        onClose: function (why) {
          if (!buttons || why === 'action') return;
          if (why === 'timeout' && buttons.onTime) buttons.onTime();
          else if (buttons.onClose) buttons.onClose();
        },
      });
    }
    B.toast = function (t) {
      return toast(t);
    };
    // a notice that stays until it is closed (what to do next): its action button has the focus, ✕ or Esc is "Not now"
    function note(text, buttons) {
      if (cfg.notice) {
        cfg.notice(text, buttons);
        return;
      }
      var b = (buttons || []).filter(function (x) {
        return x.run;
      })[0];
      return PageCore.notify(text, {
        lang: lang(),
        stay: true,
        focus: true,
        action: b ? { label: b.label, run: b.run } : null,
        returnFocus: document.activeElement,
      });
    }
    B.notice = note;

    // ================================================================ the three ways
    // Save for the AI: the record into ai/ in the folder (and the list) and to the clipboard at once (still inside the click)
    function save(x, q, style, kind) {
      var text = record(x, q || '', style || '', kind),
        pre = preamble(x),
        md = modeOf(q);
      B.lastRecord = text;
      var cp = copy(pre + '\n' + text);
      // Downloads has no output/ folder: the answer file is named beside the question there
      var toDownloads = function (c) {
        FC.download(
          'ai-question.md',
          new Blob([pre + '\n' + text.replace(/(\nanswer_file: "?)\.\.\/output\//, '$1')], {
            type: 'text/markdown;charset=utf-8',
          })
        );
        toast(
          c(
            T('Saved in Downloads as ai-question.md and copied. Tell the AI: “read my question”.'),
            T('Saved in Downloads as ai-question.md. Tell the AI: “read my question”.')
          )
        );
      };
      // every notice says what happened to the clipboard too: one that says "copied" never stands over a failed copy (Gemini 23); a
      // failed copy has its own notice that stays (copied()) and the file's notice says only what happened to the file
      return Promise.all([cp, B.ready]).then(function (r) {
        var ok = r[0],
          c = function (withCopy, without) {
            return ok ? withCopy : without;
          };
        if (!ok) copied(cp, function () {});
        if (!FC) {
          if (ok) toast(T('Copied with its place. Paste it into any chat with {v}.'));
          return false;
        } // the page has no folder choice module: clipboard only
        if (F.state === 'downloads' && FC) {
          toDownloads(c);
          return 'downloads';
        }
        return writeRecord(text, pre, md).then(function done(f) {
          if (f && f.error === 'denied')
            note(
              c(
                T('Copied, but not saved: the page may no longer write to the folder “{f}”.', {
                  f: F.dir ? F.dir.name : '',
                }),
                T('Not saved: the page may no longer write to the folder “{f}”.', { f: F.dir ? F.dir.name : '' })
              ),
              [
                {
                  label: T('Resume Saving…'),
                  title: T('Asks the browser again to let this page write to the folder'),
                  run: function () {
                    resume().then(function (ok2) {
                      if (ok2) writeRecord(text, pre, md).then(done);
                    });
                  },
                },
                { label: T('Not Now') },
              ]
            );
          else if (f && f.error)
            toast(
              f.partly
                ? T('Copied; ai-question.md was written, the list ai-questions.md or the answer file was not.')
                : c(T('Copied, but the file could not be written.'), T('The file could not be written.'))
            );
          else if (f) {
            toast(
              c(
                T('Saved in {f} and copied. Tell the AI: “read my question”.', { f: f }),
                T('Saved in {f}. Tell the AI: “read my question”.', { f: f })
              )
            );
            B.reload();
          } else
            note(
              c(
                T('Copied, not saved as a file: this page has no folder for the AI yet.'),
                T('Not saved as a file: this page has no folder for the AI yet.')
              ),
              [
                {
                  label: T('Choose Folder…'),
                  title: T('Chooses where the questions for the AI are saved'),
                  run: function () {
                    chooseFolder().then(function (ok2) {
                      if (!ok2) return;
                      if (F.state === 'downloads') {
                        toDownloads(c);
                      } else writeRecord(text, pre, md).then(done);
                    });
                  },
                },
                { label: T('Not Now') },
              ]
            );
          return f;
        });
      });
    }
    function copyOnly(x, q, style) {
      var text = record(x, q || '', style || '');
      B.lastRecord = text;
      return copied(copy(preamble(x) + '\n' + text), function () {
        toast(T('Copied with its place. Paste it into any chat with {v}.'));
      });
    }
    // a browser AI: the prompt address fills its input field (or sends, as the service does), else copied and the service opened.
    // chatgpt.com cuts the link to a tab it was opened in (Cross-Origin-Opener-Policy, measured 21.12.2026) and a new address starts a
    // new chat elsewhere: so while a tab of that service is probably open (2 h) the next question is copied for pasting there.
    function openTab(url, svc) {
      var w = window.open(url, '_blank');
      try {
        if (w) w.opener = null;
      } catch (e) {}
      if (w || cfg.openOk) store.set('opened:' + svc.id, String(Date.now()));
      return w;
    }
    function send(x, q, style, id) {
      var svc = service(id),
        text = record(x, q || '', style || ''),
        withQ = /\{q\}/.test(svc.url) && svc.fills !== 'copy';
      var c = chatText(x, q || '', style || '', withQ ? svc.max || 6000 : 20000),
        extra = c.cut
          ? ' ' +
            T(
              'Your question was longer than 2,000 characters: the AI gets its beginning; the whole record with the whole question is on the clipboard ({v}).'
            )
          : '';
      B.lastRecord = text;
      B.lastChat = c.text;
      var cp = copy(c.cut ? preamble(x) + '\n' + text : c.text);
      var url = withQ ? svc.url.replace('{q}', encodeURIComponent(c.text)) : svc.url;
      B.lastUrl = url;
      var last = +store.get('opened:' + svc.id) || 0,
        recent = Date.now() - last < RECENT;
      // the reader needs the clipboard here (no {q}, a cut question, or a tab of the service still open: pasted there; Gemini 23)
      if (!withQ || c.cut || recent)
        cp.then(function (ok) {
          if (!ok) copied(cp, function () {});
        });
      if (recent) {
        note(
          T(
            'Copied for {name}. Your {name} tab is probably still open: switch to it, paste with {v} and press Enter.',
            { name: svc.name }
          ) + extra,
          [
            { label: T('OK') },
            {
              label: T('Open in a New Tab'),
              title: T('Opens {name} in a new tab with the question', { name: svc.name }),
              run: function () {
                openTab(url, svc);
              },
            },
          ]
        );
        return 'recent';
      }
      var w = openTab(url, svc);
      if (!w && !cfg.openOk) {
        toast(
          T('The browser blocked the new tab; the question is copied: paste it into {name} with {v}.', {
            name: svc.name,
          }) + extra
        );
        return 'blocked';
      }
      toast(
        (svc.fills === 'input'
          ? T('{name} opens with the question in its input field: check it and press Enter.', { name: svc.name })
          : svc.fills === 'sends'
            ? T('{name} opens and sends the question at once.', { name: svc.name })
            : svc.fills === 'unknown'
              ? T('{name} opens with the question; if it was not sent, check it and press Enter.', { name: svc.name })
              : T('Copied. {name} opens: paste the question with {v} and press Enter.', { name: svc.name })) + extra
      );
      return 'opened';
    }
    B.save = function (x, q, s, kind) {
      x = x || target();
      if (!x) {
        toast(T('Select some text first.'));
        return Promise.resolve(null);
      }
      return save(x, q, s, kind);
    };
    B.copyOnly = function (x, q, s) {
      x = x || target();
      if (!x) {
        toast(T('Select some text first.'));
        return Promise.resolve(false);
      }
      return copyOnly(x, q, s);
    };
    B.send = function (x, q, s, id) {
      x = x || target();
      if (!x) {
        toast(T('Select some text first.'));
        return;
      }
      return send(x, q, s, id);
    };

    // ================================================================ the Ask AI window: the place, the ready questions (one writes its text
    // into the question box and sends nothing; pressed again it is taken back), the question, the answer styles (one at a time; Show Text opens the chosen one's text, to be changed for this question), Save for the AI · Ask <service> (▾ the other services) · Copy · Cancel; Enter does the action it was opened
    // for, Esc cancels. A modal <dialog>: the page behind it is inert.
    var ICONS = { up: 'M8 13V3.5M4 7.5l4-4 4 4', down: 'M8 3v9.5M4 8.5l4 4 4-4', open: 'M6 3.5 10.5 8 6 12.5' };
    function icon(n) {
      return (
        '<svg class="aib-ic" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="' +
        ICONS[n] +
        '"/></svg>'
      );
    }
    var dlg = document.createElement('dialog');
    dlg.className = 'aib-dlg';
    dlg.setAttribute('aria-labelledby', uid + '-h');
    var cur = null,
      back = null,
      act = 'save',
      rq = null; // rq: the ready question written into the box
    var styleText = {},
      textOpen = false; // the texts of answer styles the reader changed for this question ({id: text}), and whether the box with the text is open: until the window closes
    function dlgHtml() {
      var svc = service(),
        st = styles();
      return (
        '<div class="aib-in"><h2 id="' +
        uid +
        '-h">' +
        escH(T('Ask AI about this place')) +
        '</h2><p class="aib-where" id="' +
        uid +
        '-w"></p>' +
        questionRow() +
        '<textarea rows="3" aria-labelledby="' +
        uid +
        '-h ' +
        uid +
        '-w"></textarea>' +
        '<p class="aib-only" role="status" hidden></p>' +
        (st.length
          ? '<div class="aib-styles pc-hits" role="group" aria-labelledby="' +
            uid +
            '-sl" title="' +
            escH(
              T(
                'Adds this answer style to your question; press it again to remove it. Without a question the AI explains the marked place in this style.'
              )
            ) +
            '"><span class="aib-lbl" id="' +
            uid +
            '-sl">' +
            escH(P().style) +
            '</span>' +
            st
              .map(function (p, i) {
                return (
                  '<button type="button" class="aib-chip pc-hit" aria-pressed="false" data-i="' +
                  i +
                  '" title="' +
                  escH(
                    T('Adds to your question: “{p}” Without a question the AI explains the marked place this way.', {
                      p: styleTip(p),
                    })
                  ) +
                  '">' +
                  escH(styleName(p)) +
                  '</button>'
                );
              })
              .join('') +
            '<span class="aib-tg" hidden><button type="button" class="aib-tb pc-hit" aria-expanded="false" aria-controls="' +
            uid +
            '-tx">' +
            icon('open') +
            '<span></span></button><span class="aib-tc" id="' +
            uid +
            '-tc"></span></span></div>' +
            // the text the chosen style tells the AI, to be changed for this question
            '<div class="aib-tx" id="' +
            uid +
            '-tx" hidden><textarea class="aib-tt" rows="3"></textarea><div class="aib-tf"><span role="status"></span><button type="button" class="aib-btn pc-hit aib-tr">↺ ' +
            escH(T('Restore Original')) +
            '</button></div></div>'
          : '') +
        '<div class="aib-row pc-hits"><button type="button" class="aib-btn pc-hit aib-no">' +
        escH(T('Cancel')) +
        '</button>' +
        '<button type="button" class="aib-btn pc-hit" data-act="copy" title="' +
        escH(T('Copies the question with its place to the clipboard only')) +
        '">' +
        escH(T('Copy')) +
        '</button>' +
        '<button type="button" class="aib-btn pc-hit" data-act="save" title="' +
        escH(
          T('Saves the question with its place for the AI: ai-question.md in the chosen folder, and the clipboard')
        ) +
        '">' +
        escH(T('Save for the AI')) +
        '</button>' +
        '<span class="aib-split"><button type="button" class="aib-btn pc-hit" data-act="send" title="' +
        escH(
          svc.fills === 'copy'
            ? T('Copies the question with its place and opens {name}', { name: svc.name })
            : T('Puts the question with its place into {name} in a new tab', { name: svc.name })
        ) +
        '">' +
        escH(T('Ask {name}', { name: svc.name })) +
        '</button>' +
        '<button type="button" class="aib-btn pc-hit aib-more" aria-haspopup="menu" aria-expanded="false" aria-label="' +
        escH(T('Other AI services')) +
        '" title="' +
        escH(T('Asks another AI service once; Settings > AI chooses the usual one')) +
        '">▾</button></span>' +
        '</div>' +
        '<div class="aib-menu" role="menu" hidden>' +
        services()
          .filter(function (s) {
            return s.id !== svc.id;
          })
          .map(function (s) {
            return (
              '<button type="button" role="menuitem" tabindex="-1" data-svc="' +
              escH(s.id) +
              '">' +
              escH(s.name) +
              '</button>'
            );
          })
          .join('') +
        '</div></div>'
      );
    }
    function questionRow() {
      var qs = cur ? shown('questions', cur) : [],
        why = qs.length ? recommended(qs, cur) : {},
        all = [];
      if (!qs.length) return '';
      qs.forEach(function (q) {
        if (why[q.id] && all.indexOf(why[q.id]) < 0) all.push(why[q.id]);
      });
      return (
        '<div class="aib-qs pc-hits" role="group" aria-labelledby="' +
        uid +
        '-ql"><span class="aib-lbl" id="' +
        uid +
        '-ql">' +
        escH(P().ready) +
        '</span>' +
        qs
          .map(function (q) {
            return (
              '<button type="button" class="aib-q pc-hit' +
              (why[q.id] ? ' aib-suits" aria-describedby="' + uid + '-y' + all.indexOf(why[q.id]) : '') +
              '" aria-pressed="false" data-q="' +
              escH(q.id) +
              '" title="' +
              escH((why[q.id] ? why[q.id] + '. ' : '') + T('Writes into the question box: “{p}”', { p: q.text })) +
              '">' +
              escH(q.name) +
              '</button>'
            );
          })
          .join('') +
        // what the mark means, in sight: by touch there is no tooltip
        all
          .map(function (w, i) {
            return '<span class="aib-why" id="' + uid + '-y' + i + '">' + escH(w) + '</span>';
          })
          .join('') +
        '</div>'
      );
    }
    function dq() {
      return dlg.querySelector('textarea');
    }
    // what an empty box means: with an answer style alone the AI explains the place in that style (question_source preset)
    function hint() {
      dq().placeholder = chosenStyle()
        ? T('Your question (empty: the AI explains the place in this style) …')
        : T('Your question (empty: the AI explains the place) …');
    }
    // the box's new text as one edit the browser can take back (⌘ Z); by touch without the focus, so that no keyboard covers the window
    function fillBox(v, ta) {
      ta = ta || dq();
      if (window.matchMedia && matchMedia('(pointer:coarse)').matches) {
        ta.value = v;
        return;
      }
      ta.focus();
      ta.select();
      var ok = false;
      try {
        ok = document.execCommand(v ? 'insertText' : 'delete', false, v);
      } catch (e) {}
      if (!ok || ta.value !== v) {
        ta.value = v;
        ta.setSelectionRange(v.length, v.length);
      }
    }
    // a ready question goes above what the reader typed (nothing typed is lost); another one takes the place of the first. Pressed again it
    // goes; one the reader changed stays as typed text
    function pressQuestion(id) {
      var ta = dq(),
        q = shown('questions', cur).filter(function (o) {
          return o.id === id;
        })[0],
        v = ta.value;
      if (!q) return;
      var at = rq ? v.indexOf(rq.text) : -1,
        mine = (at < 0 ? v : v.slice(0, at) + v.slice(at + rq.text.length)).replace(/^\s+|\s+$/g, '');
      var same = rq && rq.id === id;
      rq = null;
      if (same) {
        if (at >= 0) fillBox(mine);
      } else {
        fillBox(q.text + (mine ? '\n' + mine : ''));
        rq = { id: q.id, name: q.name, text: q.text, chatOnly: q.chatOnly, before: v };
      }
      markQuestion();
    }
    function markQuestion() {
      dlg.querySelectorAll('.aib-q').forEach(function (b) {
        b.setAttribute('aria-pressed', rq && b.dataset.q === rq.id ? 'true' : 'false');
      });
      var n = dlg.querySelector('.aib-only'),
        on = !!(rq && rq.chatOnly && mode() !== 'chat');
      n.hidden = !on;
      n.textContent = on ? T('The AI answers this question in the chat, not in the answer file.') : '';
    }
    // what is asked: a ready question as it stands in the list is 'ready'; with the reader's own words it is a typed one (its chatOnly stays)
    function boxQuestion() {
      var v = dq().value.trim();
      return !v ? '' : !rq ? v : rq.text === v ? rq : { text: v, chatOnly: rq.chatOnly };
    }
    function chosenItem() {
      var b = dlg.querySelector('.aib-chip[aria-pressed="true"]');
      return b ? shown('styles')[+b.dataset.i] || null : null;
    }
    function oneLine(t) {
      return String(t == null ? '' : t)
        .replace(/\s+/g, ' ')
        .trim();
    }
    // the box and the line under it in sight, above the window's buttons (they stay while it scrolls)
    function showText() {
      var b = dlg.querySelector('.aib-tx');
      b.style.scrollMarginBottom = dlg.querySelector('.aib-row').offsetHeight + 'px';
      b.scrollIntoView({ block: 'nearest' });
    }
    // the chosen style as the AI is told it: with the reader's text for this question; an emptied box means the style's own text
    function chosenStyle() {
      var q = chosenItem(),
        t = q && oneLine(styleText[q.id]);
      return !q ? '' : styleLine(t ? { name: q.name, text: t } : q);
    }
    // Show Text: shown while a style is chosen; the box under the styles holds its text. "changed" stands beside the closed button, so that a
    // changed text that goes to the AI is not forgotten (user, 31.12.2026)
    function syncText(typed) {
      var g = dlg.querySelector('.aib-tg');
      if (!g) return;
      var q = chosenItem(),
        b = g.querySelector('button'),
        box = dlg.querySelector('.aib-tx'),
        ta = box.querySelector('textarea'),
        on = !!q && textOpen;
      g.hidden = !q;
      box.hidden = !on;
      if (!q) return;
      var own = styleText[q.id],
        line = oneLine(own),
        diff = !!line && line !== oneLine(q.text),
        say = on ? T('Hide Text') : T('Show Text');
      b.setAttribute('aria-expanded', on ? 'true' : 'false');
      b.querySelector('span').textContent = say;
      b.setAttribute('aria-label', say + ': ' + q.name);
      b.title = on
        ? T('Hides the text of this answer style')
        : T('Shows the text this answer style tells the AI; you can change it for this question');
      var c = g.querySelector('.aib-tc');
      c.textContent = diff && !on ? T('changed') : '';
      if (diff && !on) b.setAttribute('aria-describedby', c.id);
      else b.removeAttribute('aria-describedby');
      if (!typed) {
        ta.value = own != null ? own : q.text;
        ta.placeholder = q.text;
        ta.setAttribute('aria-label', T('Instruction to the AI') + ': ' + q.name);
      }
      box.querySelector('[role="status"]').textContent = diff ? T('This change is for this question only.') : '';
      box.querySelector('.aib-tr').hidden = own == null || own === q.text;
    }
    function menu(open, keepFocus) {
      // keepFocus: closed because the focus went elsewhere (Tab, a click): it stays there
      var m = dlg.querySelector('.aib-menu'),
        mb = dlg.querySelector('.aib-more');
      m.hidden = !open;
      mb.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        var f = m.querySelector('button');
        if (f) f.focus();
      } else if (!keepFocus) mb.focus();
    }
    var menuOff = null;
    function enter(e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        doAct(act);
      }
    }
    function bindDlg() {
      dlg.querySelectorAll('[data-act]').forEach(function (b) {
        b.addEventListener('click', function () {
          doAct(b.dataset.act);
        });
      });
      dlg.querySelector('.aib-no').addEventListener('click', close);
      dlg.querySelectorAll('.aib-chip').forEach(function (b) {
        b.addEventListener('click', function () {
          var on = b.getAttribute('aria-pressed') !== 'true';
          dlg.querySelectorAll('.aib-chip').forEach(function (o) {
            o.setAttribute('aria-pressed', 'false');
          });
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
          hint();
          syncText();
        });
      });
      var tb = dlg.querySelector('.aib-tb'),
        tt = dlg.querySelector('.aib-tt');
      if (tb) {
        tb.addEventListener('click', function () {
          textOpen = !textOpen;
          syncText();
          if (textOpen) showText();
        });
        tt.addEventListener('input', function () {
          var q = chosenItem();
          if (!q) return;
          if (tt.value === q.text) delete styleText[q.id];
          else styleText[q.id] = tt.value;
          var was = dlg.querySelector('.aib-tr').hidden;
          syncText(true);
          if (was && !dlg.querySelector('.aib-tr').hidden) showText();
        });
        tt.addEventListener('keydown', enter);
        dlg.querySelector('.aib-tr').addEventListener('click', function () {
          var q = chosenItem();
          if (!q) return;
          fillBox(q.text, tt);
          delete styleText[q.id];
          syncText(true);
          if (!dlg.contains(document.activeElement) || document.activeElement !== tt) tb.focus();
        });
      }
      dlg.querySelectorAll('.aib-q').forEach(function (b) {
        b.addEventListener('click', function () {
          pressQuestion(b.dataset.q);
        });
      });
      dq().addEventListener('input', function () {
        if (rq && (!dq().value.trim() || (dq().value === rq.before && rq.before.indexOf(rq.text) < 0))) {
          rq = null;
          markQuestion();
        }
      });
      dq().addEventListener('keydown', enter);
      dlg.querySelector('.aib-more').addEventListener('click', function () {
        menu(dlg.querySelector('.aib-menu').hidden);
      });
      var m = dlg.querySelector('.aib-menu');
      m.querySelectorAll('[data-svc]').forEach(function (b) {
        b.addEventListener('click', function () {
          doAct('send', b.dataset.svc);
        });
      });
      // the menu closes when the focus leaves it (Tab) or a press starts and ends outside it and ▾ (WAI-ARIA APG menu; Codex 47)
      m.addEventListener('focusout', function (e) {
        var t = e.relatedTarget;
        if (!m.hidden && t && !m.contains(t) && t !== dlg.querySelector('.aib-more')) menu(false, true);
      });
      if (menuOff) menuOff();
      menuOff = PageCore.lightDismiss(
        m,
        function () {
          menu(false, true);
        },
        {
          when: function () {
            return !m.hidden;
          },
          inside: function () {
            return [dlg.querySelector('.aib-more')];
          },
        }
      );
      m.addEventListener('keydown', function (e) {
        var it = [].slice.call(m.querySelectorAll('button')),
          i = it.indexOf(document.activeElement);
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          menu(false);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          it[(i + 1) % it.length].focus();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          it[(i - 1 + it.length) % it.length].focus();
        } else if (e.key === 'Home') {
          e.preventDefault();
          it[0].focus();
        } else if (e.key === 'End') {
          e.preventDefault();
          it[it.length - 1].focus();
        }
      });
    }
    // new texts keep what the reader did in the window: the typed question, the chosen answer style, the focus (Codex 20)
    function relabelDlg() {
      var open = dlg.open,
        q = dlg.querySelector('textarea') ? dq().value : '',
        chip = dlg.querySelector('.aib-chip[aria-pressed="true"]'),
        ci = chip ? chip.dataset.i : null;
      var a = document.activeElement,
        fsel =
          open && dlg.contains(a)
            ? a.tagName === 'TEXTAREA'
              ? a.classList.contains('aib-tt')
                ? '.aib-tt'
                : 'textarea'
              : a.classList.contains('aib-tb')
                ? '.aib-tb'
                : a.dataset.act
                  ? '[data-act="' + a.dataset.act + '"]'
                  : a.classList.contains('aib-chip')
                    ? '.aib-chip[data-i="' + a.dataset.i + '"]'
                    : a.classList.contains('aib-q')
                      ? '.aib-q[data-q="' + a.dataset.q + '"]'
                      : null
            : null;
      dlg.innerHTML = dlgHtml();
      bindDlg();
      if (open && cur) fillDlg();
      if (open) {
        dq().value = q;
        markQuestion();
        if (ci != null) {
          var c = dlg.querySelector('.aib-chip[data-i="' + ci + '"]');
          if (c) c.setAttribute('aria-pressed', 'true');
        }
        hint();
        syncText();
        if (fsel) {
          var f = dlg.querySelector(fsel);
          if (f) f.focus();
        }
      }
    }
    function fillDlg() {
      dlg.querySelectorAll('[data-act]').forEach(function (b) {
        b.classList.toggle('aib-primary', b.dataset.act === act);
      });
      // the default button rightmost, Cancel at the left (Apple HIG, ui-template §10.2; Claude M10): Save, or Ask ▾ when it was opened for that
      var row = dlg.querySelector('.aib-row'),
        sv = row.querySelector('[data-act="save"]'),
        sp = row.querySelector('.aib-split');
      if (act === 'send') row.appendChild(sp);
      else row.appendChild(sv);
      var p = placeInfo(cur);
      dlg.querySelector('.aib-where').textContent =
        plain(p.place || pageInfo().title) + (cur.text ? ' — ' + quoted(cur.text, 120) : '');
    }
    dlg.innerHTML = dlgHtml();
    bindDlg();
    document.body.appendChild(dlg);
    PageCore.wireDialog(dlg, { kind: 'typed' }); // named by its heading; an outside click never closes it (the typed question; ui-template § 10.8)
    dlg.addEventListener('cancel', function (e) {
      e.preventDefault();
      if (!dlg.querySelector('.aib-menu').hidden) {
        menu(false);
        return;
      }
      close();
    });
    function ask(how, x) {
      x = x || captured();
      if (!x) {
        toast(T('Select some text first.'));
        return;
      }
      if (how === 'copy') {
        copyOnly(x);
        return;
      }
      if (cfg.beforeOpen) cfg.beforeOpen();
      cur = withKind(x);
      rq = null;
      styleText = {};
      textOpen = false;
      act = how === 'send' ? 'send' : 'save';
      relabelDlg();
      fillDlg();
      dlg.querySelectorAll('.aib-chip').forEach(function (b) {
        b.setAttribute('aria-pressed', 'false');
      });
      hint();
      syncText();
      back = document.activeElement;
      dq().value = '';
      if (!dlg.isConnected) document.body.appendChild(dlg);
      dlg.showModal();
      dq().focus();
    }
    // the focus back to the opener; opened from the bar or ⌥ (no opener): the marked text's paragraph (Claude L8)
    function close() {
      var x = cur;
      if (dlg.open) dlg.close();
      cur = null;
      styleText = {};
      textOpen = false;
      var b = back;
      back = null;
      if (!(b && b.isConnected && b !== document.body)) {
        var n = x && ((x.range && x.range.startContainer) || x.el);
        b = n && (n.nodeType === 1 ? n : n.parentElement);
        b = b && (b.closest('p, li, h2, h3, h4, dd, td, blockquote, figcaption, pre, section, article') || b);
        if (b && b.tabIndex < 0 && !b.hasAttribute('tabindex')) b.setAttribute('tabindex', '-1');
      }
      if (b && b.isConnected && b.focus) b.focus({ preventScroll: true });
    }
    function doAct(a, id) {
      var x = cur,
        q = boxQuestion(),
        s = chosenStyle();
      close();
      if (!x) return;
      if (a === 'send') send(x, q, s, id);
      else if (a === 'copy') copyOnly(x, q, s);
      else save(x, q, s);
    }
    B.ask = function (how, x) {
      ask(how || 'save', x);
    };
    B.close = close;
    B.dialog = dlg;

    // ================================================================ the buttons near the marked text: the host's extras (e.g. "→ Notes")
    // and "✦ Ask AI" in one row (Medium, Apple Books, Kindle, Edge's mini menu): only after the mouse button is let go (≈350 ms; touch:
    // when the selection rests), above or below the selection, at least 28 px away from the pointer; a button acts only on a press that
    // starts AND ends on it (that alone keeps the press that made the selection from acting on it; Codex 49: no wait after it appears);
    // Enter and Space always. ⌥ (Option) with marked text opens the window.
    var bar = document.createElement('div');
    bar.className = 'aib-bar';
    bar.hidden = true;
    document.body.appendChild(bar);
    var barX = null,
      down = false,
      upAt = { x: -1e4, y: -1e4, t: 0 },
      shownAt = 0,
      armed = null,
      barT = 0,
      lastPtr = '';
    var wantAsk = function () {
      return get('askbtn', 'on') !== 'off';
    };
    function hideBar() {
      bar.hidden = true;
      bar.innerHTML = '';
    }
    function selIn() {
      var sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount || !sel.toString().trim()) return false;
      var n = sel.getRangeAt(0).startContainer,
        el = n && (n.nodeType === 1 ? n : n.parentElement);
      return !!(el && rootEl().contains(el) && !el.closest('textarea,input,button,select,[contenteditable="true"]'));
    }
    function barButton(label, title, run) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'aib-bar-b pc-hit';
      b.textContent = label;
      b.title = title;
      b.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        armed = b;
      });
      b.addEventListener('pointerup', function (e) {
        e.preventDefault();
        var ok = armed === b;
        armed = null;
        if (ok) {
          var x = barX;
          hideBar();
          run(x);
        }
      });
      b.addEventListener('pointerleave', function () {
        if (armed === b) armed = null;
      });
      b.addEventListener('click', function (e) {
        if (e.detail === 0) {
          var x = barX;
          hideBar();
          run(x);
        }
      }); // Enter or Space
      return b;
    }
    function placeBar() {
      if (!selIn() || dlg.open || down || cfg.selectionBar === false) {
        hideBar();
        return;
      }
      barX = target();
      if (!barX) {
        hideBar();
        return;
      }
      var was = !bar.hidden;
      bar.innerHTML = '';
      (cfg.barExtras ? cfg.barExtras() : []).forEach(function (e) {
        if (!e.show || e.show(barX)) bar.appendChild(barButton(e.label, e.title || '', e.run));
      });
      if (wantAsk())
        bar.appendChild(
          barButton(
            '✦ ' + T('Ask AI'),
            T('Asks an AI about the marked text: save it for the AI, ask an AI service or copy it'),
            function (x) {
              ask('save', x);
            }
          )
        );
      if (!bar.children.length) {
        hideBar();
        return;
      }
      bar.hidden = false;
      var sel = window.getSelection(),
        rs = [].slice.call(sel.getRangeAt(0).getClientRects()).filter(function (r) {
          return r.width > 1;
        }),
        r = sel.getRangeAt(0).getBoundingClientRect();
      if (!rs.length) rs = [r];
      var first = rs[0],
        last = rs[rs.length - 1],
        top0 = cfg.topInset ? cfg.topInset() : 0,
        w = bar.offsetWidth,
        h = bar.offsetHeight,
        gap = 10;
      var above = upAt.y >= (r.top + r.bottom) / 2 || upAt.y < 0,
        y0;
      if (above && first.top - h - gap < top0 + 4) above = false;
      if (!above && last.bottom + h + gap > innerHeight - 4 && first.top - h - gap >= top0 + 4) above = true;
      y0 = above ? first.top - h - gap : last.bottom + gap;
      var cw = document.documentElement.clientWidth,
        x0 = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, cw - w - 8));
      var near = function () {
        return upAt.x > x0 - 28 && upAt.x < x0 + w + 28 && upAt.y > y0 - 28 && upAt.y < y0 + h + 28;
      };
      if (near()) x0 = upAt.x - x0 - w / 2 > 0 ? Math.max(8, upAt.x - w - 32) : Math.min(upAt.x + 32, cw - w - 8);
      if (near()) {
        var y1 = above ? last.bottom + gap : first.top - h - gap;
        if (y1 >= top0 + 4 && y1 + h <= innerHeight - 4) y0 = y1;
      }
      if (near()) y0 = upAt.y - y0 > 0 ? upAt.y - h - 28 : upAt.y + 28;
      bar.style.top = y0 + scrollY + 'px';
      bar.style.left = x0 + scrollX + 'px';
      if (!was) shownAt = Date.now(); // moving it on scroll does not restart the 300 ms
    }
    function soon(ms) {
      clearTimeout(barT);
      barT = setTimeout(placeBar, ms);
    }
    var dbl = false; // the marked text is a double-click's word: nothing from the bridge on it until the next press or selection key (the word box may be open there)
    function optAsk() {
      if (cfg.optionKey === false || dbl || !selIn() || dlg.open) return;
      clearTimeout(barT);
      hideBar();
      ask('save', target());
    }
    var onBar = function (t) {
      return t && t.closest && t.closest('.aib-bar');
    };
    document.addEventListener(
      'pointerdown',
      function (e) {
        lastPtr = e.pointerType;
        if (onBar(e.target)) return;
        down = true;
        dbl = false;
        clearTimeout(barT);
        hideBar();
      },
      true
    );
    document.addEventListener(
      'pointerup',
      function (e) {
        if (onBar(e.target)) return;
        down = false;
        upAt = { x: e.clientX, y: e.clientY, t: Date.now() };
        // a double-click only selects (the word meanings module may open its box on it); drawn on over more words, or a triple-click, it is a selection like any other
        if (dbl || e.detail >= 2) {
          dbl = !/\S\s+\S/.test(String(window.getSelection() || ''));
          if (dbl) {
            clearTimeout(barT);
            hideBar();
            return;
          }
        }
        var inUi = e.target.closest && e.target.closest('.aib-dlg,.aib-note,.aib-toasts,button,textarea,input,select');
        if (!inUi) {
          if (e.altKey) setTimeout(optAsk, 20);
          else soon(e.pointerType === 'touch' ? 600 : 350);
        }
      },
      true
    );
    document.addEventListener(
      'pointercancel',
      function () {
        down = false;
      },
      true
    );
    document.addEventListener(
      'mousedown',
      function (e) {
        if (e.detail >= 2 && !onBar(e.target)) dbl = true;
      },
      true
    ); // a pointer event does not count clicks, a mouse event does
    document.addEventListener('keyup', function (e) {
      if (e.shiftKey && /Arrow|Home|End/.test(e.key)) {
        dbl = false;
        upAt = { x: -1e4, y: -1e4, t: 0 };
        soon(500);
      }
    });
    // ⌥ (Option) pressed and let go alone opens the window: with another key or a click in between (⌥ ⇧ → extends the selection, ⌥-click)
    // nothing happens (Apple HIG: a system modifier keeps its meaning; Claude M4)
    var altAlone = false;
    document.addEventListener(
      'keydown',
      function (e) {
        if (e.key === 'Alt') {
          altAlone = !e.repeat ? !(e.shiftKey || e.ctrlKey || e.metaKey) && !down && !typing(e) : altAlone;
        } else altAlone = false;
      },
      true
    );
    document.addEventListener(
      'pointerdown',
      function () {
        altAlone = false;
      },
      true
    );
    document.addEventListener('keyup', function (e) {
      if (e.key === 'Alt') {
        var go = altAlone;
        altAlone = false;
        if (go && !e.shiftKey && !e.ctrlKey && !e.metaKey && !typing(e) && !PageCore.optionTaken()) optAsk();
      }
    }); // ⌥ over a sticky note or a word with a meaning opens only that one's box
    document.addEventListener('selectionchange', function () {
      if (down) return;
      var s = window.getSelection();
      if (!s || s.isCollapsed) {
        clearTimeout(barT);
        hideBar();
      } else if (!dbl && lastPtr !== 'mouse' && bar.hidden && Date.now() - upAt.t > 900) soon(600);
    });
    window.addEventListener(
      'scroll',
      function () {
        if (!bar.hidden && !down) {
          clearTimeout(barT);
          barT = setTimeout(placeBar, 150);
        }
      },
      { passive: true }
    );
    B.bar = bar;

    // ================================================================ the AI's answers: read from the answer file in the folder (Edge,
    // Chrome) after loading, when the page gets the focus back (the reader returns from the chat) and when the folder changes.
    // byAnchor: {anchor: {items: [asked …], ids: [...], doc: '<!DOCTYPE html>…' (only that anchor's articles, for a sandboxed frame)}}
    var ANS = {},
      QS = [],
      answered = {},
      pend = {};
    // a deletion the answer file does not have yet (its Undo still offered, the page closed meanwhile, the access ended, a write that failed) is
    // kept in the browser: the answer stays out of the list and the file gets it at the next reading (Gemini 37). pend: its Undo is offered here
    function owed() {
      try {
        var o = JSON.parse(store.get(OWED) || '{}');
        return o && typeof o === 'object' ? o : {};
      } catch (e) {
        return {};
      }
    }
    function owe(ids, on) {
      var o = owed();
      ids.forEach(function (id) {
        if (on) o[id] = Date.now();
        else delete o[id];
      });
      store.set(OWED, Object.keys(o).length ? JSON.stringify(o) : null);
    }
    function left(id) {
      return !!pend[id] || !!owed()[id];
    }
    function settle() {
      // after a reading: what is owed goes into the file; what it already has, or no longer holds after 30 days, is done
      var o = owed(),
        done = [],
        todo = Object.keys(o).filter(function (id) {
          if (pend[id]) return false;
          if (answered[id] === 'hidden' || (!answered[id] && Date.now() - o[id] > 30 * 864e5)) {
            done.push(id);
            return false;
          }
          return answered[id] === 'shown';
        });
      if (done.length) owe(done, false);
      if (todo.length)
        hide(todo, true).then(function (ok) {
          if (ok) {
            owe(todo, false);
            B.reload();
          }
        });
    }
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
            if (a.getAttribute('data-anchor') !== k || a.hasAttribute('hidden') || a.hasAttribute('data-other'))
              a.remove();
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

    // a double-click (a double tap) on a word of an answer: the frame is sandboxed, so a small script in it says which word, its paragraph and where; the page opens
    // its word box there (B.onWord(f): the word meanings module). f({word, lang, text, key: '~ai:<id>', el: the frame, line})
    var wordHooks = [];
    B.onWord = function (f) {
      if (wordHooks.indexOf(f) < 0) wordHooks.push(f);
      return B;
    };
    var WORDJS =
      'document.addEventListener("dblclick",function(){var s=getSelection(),t=String(s).trim();if(!/^\\S*\\p{L}\\S*$/u.test(t)||!s.rangeCount)return;var r=s.getRangeAt(0),b=r.getBoundingClientRect(),n=r.startContainer,e=n.nodeType===1?n:n.parentElement;if(!e||!e.closest("article")||e.closest("math,.katex,code,pre code,button,a"))return;' +
      'var p=e.closest("p,li,td,th,dd,dt,figcaption,blockquote,h1,h2,h3,h4,pre")||e,a=e.closest("article"),c=p.cloneNode(true);[].forEach.call(c.querySelectorAll(".katex-html,script,style"),function(x){x.remove()});' +
      'parent.postMessage({aibWord:{word:t,html:c.outerHTML.slice(0,60000),lang:(e.closest("[lang]")||document.documentElement).lang||"",id:a&&a.dataset.id||"",r:[b.left,b.top,b.right,b.bottom]}},"*")})';
    window.addEventListener('message', function (e) {
      var q = e.data && e.data.aibWord;
      if (!q || !wordHooks.length || !Array.isArray(q.r)) return;
      var f = [].filter.call(document.querySelectorAll('iframe[sandbox]'), function (x) {
        return x.contentWindow === e.source;
      })[0];
      if (!f) return;
      var b = f.getBoundingClientRect(),
        n = function (v) {
          return +v || 0;
        };
      wordHooks.forEach(function (h) {
        h({
          word: String(q.word).slice(0, 80),
          text: PageCore.plainText(new DOMParser().parseFromString(String(q.html || ''), 'text/html').body, {
            flat: true,
          }).slice(0, 6000),
          lang: String(q.lang).slice(0, 8),
          key: '~ai:' + String(q.id).slice(0, 60),
          el: f,
          line: {
            left: b.left + n(q.r[0]),
            top: b.top + n(q.r[1]),
            right: b.left + n(q.r[2]),
            bottom: b.top + n(q.r[3]),
          },
        });
      });
    });

    // ---- the answers in print. On the screen an answer opens in a sandboxed frame with the answer file's own styles and scripts; a frame does
    // not break over printed pages. For print each card of the list carries its answer as plain content in a shadow root (its styles and
    // ids stay inside), cleaned of scripts and everything that acts. The formulas are drawn by the answer file's own KaTeX in a hidden sandboxed
    // frame once and go into the card as MathML, which the browser prints itself
    var ONE = {},
      DRAWN = {},
      drawF = null;
    var ACTS =
      'script,style[data-katex],iframe,frame,object,embed,link,meta,base,form,input,button,select,textarea,template,noscript,animate,set,animateTransform,animateMotion,video,audio';
    function cleanAnswer(html) {
      var d = new DOMParser().parseFromString('<body>' + html, 'text/html');
      [].forEach.call(d.querySelectorAll('.katex'), function (k) {
        var m = k.querySelector('math');
        if (!m) return;
        [].forEach.call(m.querySelectorAll('annotation'), function (a) {
          a.remove();
        });
        if (k.closest('.katex-display')) m.setAttribute('display', 'block');
        k.replaceWith(m);
      });
      [].forEach.call(d.querySelectorAll(ACTS), function (e) {
        e.remove();
      });
      [].forEach.call(d.querySelectorAll('*'), function (e) {
        [].slice.call(e.attributes).forEach(function (a) {
          if (
            /^on/i.test(a.name) ||
            a.name === 'srcdoc' ||
            (/^(xlink:)?href$|^src$|^action$|^formaction$/i.test(a.name) &&
              /^\s*(javascript|data:text|vbscript)/i.test(a.value.replace(/[\s\u0000-\u001f]/g, '')))
          )
            e.removeAttribute(a.name);
        });
        if (e.localName === 'details') e.setAttribute('open', '');
      });
      return d.body;
    }
    var PRINTCSS =
      'style+h2,.q,.where{display:none}pre{white-space:pre-wrap;font:inherit;margin:0}p,ul,ol,table{margin:.4em 0}h2,h3,h4{font-size:1.05em;margin:.7em 0 .3em}svg,img{max-width:100%;height:auto;break-inside:avoid}svg text{fill:currentColor;font-family:inherit}table{border-collapse:collapse}td,th{border:1px solid #6b6b70;padding:3px 7px}math[display=block]{margin:.5em 0}summary{font-weight:700}';
    function fillAnswer(el, id) {
      var o = ONE[id];
      if (!o) {
        el.remove();
        return;
      }
      var r = el.shadowRoot || el.attachShadow({ mode: 'open' }),
        h = DRAWN[id] && DRAWN[id].src === o.html ? DRAWN[id].html : o.html;
      r.innerHTML =
        '<style>:host{' +
        String(o.vars || '')
          .replace(/[<>]/g, '')
          .replace(/color-scheme:[^;}]*;?/, '') +
        ';color-scheme:light}' +
        PRINTCSS +
        '<\/style>' +
        (o.md != null ? '<pre>' + escH(o.md) + '<\/pre>' : '');
      // the cleaned elements themselves, never their text again: read a second time, by a page that runs scripts, a text can come out as other elements (Gemini 45)
      if (o.md == null) for (var b = cleanAnswer(h); b.firstChild;) r.appendChild(b.firstChild);
    }
    function drawAnswers() {
      // only answers with formulas not drawn yet
      var ids = Object.keys(ONE).filter(function (id) {
        var o = ONE[id];
        return o.html && /\$/.test(o.html) && !(DRAWN[id] && DRAWN[id].src === o.html) && answered[id] === 'shown';
      });
      if (!ids.length || drawF) return;
      var src = {};
      ids.forEach(function (id) {
        src[id] = ONE[id].html;
      });
      var head = newAnswerFile('html').replace(/<body>[\s\S]*$/, ''),
        f = document.createElement('iframe');
      f.setAttribute('sandbox', 'allow-scripts');
      f.setAttribute('aria-hidden', 'true');
      f.tabIndex = -1;
      f.className = 'aib-draw';
      f.srcdoc =
        head +
        '<body>' +
        ids
          .map(function (id) {
            return (
              '<article class="ai-answer" data-id="' +
              escH(id) +
              '">' +
              src[id].replace(/<script[\s\S]*?<\/script>/gi, '') +
              '<\/article>'
            );
          })
          .join('') +
        '<script>addEventListener("load",function(){setTimeout(function(){parent.postMessage({aibDrawn:[].map.call(document.querySelectorAll("article"),function(a){return [a.dataset.id,a.innerHTML]})},"*")},60)})<\/script><\/body><\/html>';
      var end = function () {
        removeEventListener('message', got);
        clearTimeout(t);
        f.remove();
        drawF = null;
      };
      var got = function (e) {
        if (e.source !== f.contentWindow || !e.data || !Array.isArray(e.data.aibDrawn)) return;
        e.data.aibDrawn.forEach(function (x) {
          if (src[x[0]] != null) DRAWN[x[0]] = { src: src[x[0]], html: String(x[1]) };
        });
        end();
        renderLists();
      };
      addEventListener('message', got);
      var t = setTimeout(end, 20000);
      drawF = f;
      document.body.appendChild(f);
    }
    // Print… of the print module (yazdirma-modulu; cfg.print): "AI Answers" is a part of its list while the page has answers. The list the host
    // puts on the page (answerList) prints where it stands; without one the module prints its own list after the text (never on the screen)
    B.printWith = function (PR) {
      if (!PR || !PR.part) return B;
      var box = null;
      var els = function () {
        var on = mounted.list.filter(function (e) {
          return e.isConnected && !e.closest('.cpm-panel, .aib-print');
        });
        if (on.length) return on;
        if (!box) {
          box = document.createElement('section');
          box.className = 'aib-print';
          box.innerHTML = '<h2></h2><div></div>';
        }
        if (!box.isConnected) {
          rootEl().appendChild(box);
          B.answerList(box.lastChild);
        }
        box.firstChild.textContent = T('AI Answers');
        return [box];
      };
      PR.part({
        id: 'ai-answers',
        order: 60,
        default: true,
        label: function () {
          return T('AI Answers');
        },
        tip: function () {
          return T('Prints the questions about this page with the answers of the AI');
        },
        when: function () {
          return QS.some(function (q) {
            return answered[q.id] === 'shown' && !left(q.id);
          });
        },
        elements: els,
        // which place each card belongs to: a range of the page (This Section) prints with its own answers
        rows: function () {
          var by = {},
            out = [];
          QS.forEach(function (q) {
            by[q.id] = q;
          });
          els().forEach(function (el) {
            el.querySelectorAll('.aib-card').forEach(function (c) {
              var q = by[c.dataset.id];
              out.push([c, q && q.anchor ? document.getElementById(q.anchor) : null]);
            });
          });
          return out;
        },
      });
      return B;
    };

    // this page's entries of ai/ai-questions.md, newest first
    function readQuestions() {
      if (F.state !== 'live') return Promise.resolve([]);
      var mine = pageInfo().file,
        title = pageInfo().title;
      return sub('ai')
        .then(function (d) {
          return readIn(d, 'ai-questions.md');
        })
        .then(function (t) {
          return parseEntries(t)
            .filter(function (x) {
              return x.file === mine || (!x.file && x.page === title);
            })
            .reverse();
        })
        .catch(function () {
          return [];
        });
    }
    // hide or show answers in the answer file: only the article's opening tag (Markdown: its comment) changes, the rest stays byte for byte
    function hide(ids, on) {
      if (F.state !== 'live' || !ids.length) return Promise.resolve(false);
      var want = {};
      ids.forEach(function (i) {
        want[i] = 1;
      });
      // one write after the other with the question writes (the queue here, Web Locks across pages; Codex 17): read just before writing
      var job = function () {
        return sub('output').then(function (o) {
          return Promise.all(
            readNames('html')
              .concat(readNames('md'))
              .map(function (n) {
                return readIn(o, n).then(function (t) {
                  if (!t) return;
                  var t2 = t;
                  if (/\.html$/.test(n))
                    t2 = t.replace(/<article\b[^>]*>/g, function (tag) {
                      var id = (tag.match(/\bdata-id="([^"]+)"/) || [])[1];
                      if (!id || !want[id]) return tag;
                      var bare = tag.replace(/\s+hidden(="[^"]*")?(?=[\s>])/, '');
                      return on ? bare.replace(/^<article\b/, '<article hidden') : bare;
                    });
                  else
                    t2 = t.replace(/<!-- ai-answer\b[^>]*-->/g, function (c) {
                      var id = (c.match(/\bid="([^"]+)"/) || [])[1];
                      if (!id || !want[id]) return c;
                      var bare = c.replace(/\s+hidden="1"/, '');
                      return on ? bare.replace(/\s*-->$/, ' hidden="1" -->') : bare;
                    });
                  if (t2 !== t) return putIn(o, n, t2);
                });
              })
          );
        });
      };
      var dir = F.dir;
      return inTurn(job).then(
        function () {
          return true;
        },
        function (e) {
          denied(e, dir);
          return false;
        }
      );
    }
    B.readAnswers = readAnswers;
    B.readQuestions = readQuestions;
    B.hide = hide;
    B.answered = function () {
      return answered;
    };
    B.answers = function () {
      return ANS;
    };
    var loading = null;
    B.reload = function () {
      if (loading) return loading;
      loading = (F.state === 'live' ? ownNames(F.dir).catch(function () {}) : Promise.resolve())
        .then(readQuestions)
        .then(function (qs) {
          var mine = {};
          qs.forEach(function (q) {
            if (q.id) mine[q.id] = 1;
          });
          return readAnswers(mine).then(function (a) {
            return [a, qs];
          });
        })
        .then(function (r) {
          ANS = r[0] || {};
          QS = r[1] || [];
          renderLists();
          drawAnswers();
          if (cfg.onAnswers) cfg.onAnswers(ANS);
        })
        .catch(function () {})
        .then(function () {
          loading = null;
          if (F.state === 'live') settle();
        });
      return loading;
    };
    window.addEventListener('focus', function () {
      B.reload();
    });
    // an answer: the host shows it (its side panel) or a window with the answer file's own styles, formulas and drawings, sandboxed
    var view = null;
    function showAnswer(anchor) {
      var a = ANS[anchor];
      if (!a) return;
      var q = QS.filter(function (x) {
          return x.anchor === anchor;
        })[0],
        title = T('AI Answers') + ' · ' + plain(q ? q.place.split(' › ').pop() : anchor).slice(0, 60);
      if (cfg.showAnswer) {
        cfg.showAnswer(anchor, a.doc, title);
        return;
      }
      if (!view) {
        view = document.createElement('dialog');
        view.className = 'aib-view';
        view.innerHTML =
          '<div class="aib-in"><div class="aib-view-h"><h2></h2><button type="button" class="aib-x pc-hit"></button></div><iframe sandbox="allow-scripts allow-popups"></iframe></div>';
        view.querySelector('.aib-x').addEventListener('click', function () {
          view.close();
        });
        PageCore.wireDialog(view, { kind: 'view' }); // named by its heading (Codex 25); an outside click (pressed and let go outside) closes it
        document.body.appendChild(view);
      }
      view.querySelector('h2').textContent = title;
      var x = view.querySelector('.aib-x');
      x.textContent = '✕';
      x.setAttribute('aria-label', T('Close'));
      x.title = T('Closes this window');
      view.querySelector('iframe').title = T('AI Answers');
      view.querySelector('iframe').srcdoc = a.doc;
      view.showModal();
      x.focus();
    }
    B.showAnswer = showAnswer;

    // ---- the answer list ("AI Answers"): only the questions the AI has answered, newest first, each in its own card (template § 10.5):
    // the place, the question and the answer style, the marked text, Go to Passage, Answer, 🗑 Delete. Delete hides the answer in the answer file
    // after a few seconds (each deletion its own Undo notice); "Hidden (n)" at the end shows them with Restore.
    B.answerList = function (el) {
      if (mounted.list.indexOf(el) < 0) mounted.list.push(el);
      renderList(el);
      return el;
    };
    function renderLists() {
      mounted.list = mounted.list.filter(function (e) {
        return e.isConnected;
      });
      mounted.list.forEach(renderList);
    }
    function folderButton(box) {
      var st = F.state,
        b = document.createElement('button');
      b.type = 'button';
      b.className = 'aib-btn pc-hit';
      b.textContent = st === 'paused' ? T('Resume Saving…') : T('Choose Folder…');
      b.title =
        st === 'paused'
          ? T('Asks the browser again to let this page write to the folder')
          : T('Chooses where the questions for the AI are saved');
      b.addEventListener('click', function () {
        st === 'paused' ? resume() : chooseFolder();
      });
      box.appendChild(b);
    }
    function renderList(el) {
      el.classList.add('aib-list');
      el.innerHTML = '';
      var intro = document.createElement('p');
      intro.className = 'aib-intro';
      el.appendChild(intro);
      var st = F.state,
        ans = answered;
      var shown = QS.filter(function (q) {
          return ans[q.id] === 'shown' && !left(q.id);
        }),
        hid = QS.filter(function (q) {
          return ans[q.id] === 'hidden';
        });
      intro.textContent = !FC
        ? T('Questions are copied to the clipboard only: this page cannot save files.')
        : st === 'wait'
          ? T('Reading the folder …')
          : st === 'downloads' && FC.supported()
            ? T(
                'The page cannot read Downloads: open the answer file there yourself, or choose a folder to list the answers here.'
              )
            : st === 'downloads' || (st === 'none' && !(FC && FC.supported()))
              ? T(
                  'This browser cannot read files: open the answer file in the folder output/ yourself (Edge and Chrome list the answers here).'
                )
              : st === 'none'
                ? T("Choose a folder for the AI to list your questions and the AI's answers here.")
                : st === 'paused'
                  ? T('Saving is paused for the folder “{f}”: “Resume Saving…” lists the answers here again.', {
                      f: F.dir ? F.dir.name : '',
                    })
                  : shown.length
                    ? T('The questions about this page that the AI has answered, newest first.')
                    : T('No answered question about this page yet.');
      if (FC && (st === 'none' || st === 'paused' || (st === 'downloads' && FC.supported()))) folderButton(el);
      if (st !== 'live') return;
      if (shown.length) el.appendChild(cards(shown, false));
      if (hid.length) {
        var det = document.createElement('details');
        det.className = 'aib-hidden';
        det.innerHTML = '<summary></summary>';
        det.firstChild.textContent = T('Hidden ({n})', { n: hid.length });
        det.appendChild(cards(hid, true));
        el.appendChild(det);
      }
    }
    function cards(rows, hiddenRows) {
      var ul = document.createElement('ul');
      ul.className = 'aib-cards';
      rows.forEach(function (q) {
        var li = document.createElement('li');
        li.className = 'aib-card';
        li.dataset.id = q.id;
        li.innerHTML =
          '<div class="aib-c-main"><p class="aib-c-place"></p><p class="aib-c-q"></p><p class="aib-c-quote"></p></div><div class="aib-c-act pc-hits"></div>' +
          (hiddenRows ? '' : '<div class="aib-c-ans"></div>');
        if (!hiddenRows) fillAnswer(li.querySelector('.aib-c-ans'), q.id);
        li.querySelector('.aib-c-place').textContent = plain(q.place) || pageInfo().title;
        var qq = [q.name || q.question, q.style ? styleName(q.style) : ''].filter(Boolean);
        li.querySelector('.aib-c-q').textContent = qq.length ? qq.join(' · ') : P().chatq;
        if (q.quote) li.querySelector('.aib-c-quote').textContent = quoted(plain(q.quote), 140);
        else li.querySelector('.aib-c-quote').remove();
        var acts = li.querySelector('.aib-c-act');
        var go = document.createElement('a');
        go.className = 'aib-btn pc-hit';
        go.href = '#' + q.anchor;
        go.textContent = T('Go to Passage');
        go.title = T('Shows the place on the page this question is about');
        if (cfg.goTo)
          go.addEventListener('click', function (e) {
            e.preventDefault();
            cfg.goTo(q.anchor, q);
          });
        acts.appendChild(go);
        if (!hiddenRows && ANS[q.anchor]) {
          var a = document.createElement('button');
          a.type = 'button';
          a.className = 'aib-btn pc-hit';
          a.textContent = T('Answer');
          a.title = T("Shows the AI's answers about this place");
          a.addEventListener('click', function () {
            showAnswer(q.anchor);
          });
          acts.appendChild(a);
        }
        var d = document.createElement('button');
        d.type = 'button';
        if (hiddenRows) {
          d.className = 'aib-btn pc-hit aib-restore';
          d.textContent = T('Restore');
          d.title = T('Shows this answer in the list and at its place again');
          d.addEventListener('click', function () {
            hide([q.id], false).then(B.reload);
          });
        } else {
          d.className = 'aib-btn pc-hit aib-del';
          d.innerHTML = TRASH;
          d.title = T('Delete');
          d.setAttribute('aria-label', T('Delete') + ': ' + plain(q.place).slice(0, 60));
          d.addEventListener('click', function () {
            del(q, li);
          });
        }
        acts.appendChild(d);
        ul.appendChild(li);
      });
      return ul;
    }
    function del(q, li) {
      var next = li.nextElementSibling || li.previousElementSibling,
        nextId = next && next.dataset ? next.dataset.id : null; // taken before the list is drawn again (Gemini 24)
      pend[q.id] = 1;
      owe([q.id], true);
      renderLists();
      var what = q.name || q.question || plain(q.quote) || plain(q.place);
      var commit = function () {
        if (!pend[q.id]) return;
        hide([q.id], true).then(function (ok) {
          if (!pend[q.id]) return;
          if (ok) owe([q.id], false);
          delete pend[q.id];
          B.reload();
        });
      };
      var btns = [
        {
          label: T('Undo'),
          title: T('Brings the question back into the list'),
          undo: true,
          run: function () {
            delete pend[q.id];
            owe([q.id], false);
            renderLists();
            hide([q.id], false).then(B.reload);
          },
        },
      ]; // another open copy of the page may have written it meanwhile
      btns.onClose = commit;
      btns.onTime = commit;
      var tt = toast(T('Deleted question: {q}', { q: quoted(what, 60) }), btns);
      undos.push(commit);
      // the focus goes to the row now in the same place, else to the first button of the list
      var f =
        nextId && mounted.list[0]
          ? mounted.list[0].querySelector('[data-id="' + String(nextId).replace(/"/g, '\\"') + '"] .aib-del')
          : null;
      if (!f && mounted.list[0]) f = mounted.list[0].querySelector('.aib-del, .aib-btn');
      if (f) f.focus({ preventScroll: true });
      return tt;
    }
    var undos = [];
    window.addEventListener('pagehide', function () {
      undos.forEach(function (c) {
        c();
      });
    }); // leaving the page commits waiting deletions

    // ================================================================ settings (Settings > AI): the host mounts them in its AI tab;
    // the answer language row goes to its Languages tab (template § 3). Rows in groups, the control at the right, tips on hover.
    function row(name, tip, ctl, noteText) {
      var r = document.createElement('div');
      r.className = 'aib-srow';
      // a list: its label works it (WCAG 2.5.8), in the settings module's own row (spm-row, spm-l), so that it looks as that panel's lists do
      var list = ctl.localName === 'select';
      if (list && !ctl.id) ctl.id = uid + '-s' + ++row.n;
      r.innerHTML = list
        ? '<div class="aib-sline spm-row"><label class="aib-sname spm-l" for="' + ctl.id + '"></label></div>'
        : '<div class="aib-sline"><span class="aib-sname"></span></div>';
      r.querySelector('.aib-sname').textContent = name;
      if (tip) r.title = tip;
      r.firstChild.appendChild(ctl);
      if (tip) {
        var d = document.createElement('span');
        d.className = 'aib-sr';
        d.id = uid + '-d' + ++row.n;
        d.textContent = tip;
        r.appendChild(d); // the tip describes the control for a screen reader (Claude M9)
        var c =
          ctl.matches && ctl.matches('button, input, select, textarea, [role]')
            ? ctl
            : ctl.querySelector && ctl.querySelector('button, input, select, textarea, [role]');
        if (c) c.setAttribute('aria-describedby', d.id);
      }
      if (noteText) {
        var n = document.createElement('p');
        n.className = 'aib-snote';
        n.textContent = noteText;
        r.appendChild(n);
      }
      return r;
    }
    row.n = 0;
    function group(title, rows, noteText) {
      var g = document.createElement('section');
      g.className = 'aib-sgroup';
      if (title) {
        var h = document.createElement('h3');
        h.className = 'aib-shead';
        h.textContent = title;
        g.appendChild(h);
      }
      var box = document.createElement('div');
      box.className = 'aib-sbox';
      rows.forEach(function (r) {
        box.appendChild(r);
      });
      g.appendChild(box);
      if (noteText) {
        var n = document.createElement('p');
        n.className = 'aib-snote aib-scope';
        n.textContent = noteText;
        g.appendChild(n);
      }
      return g;
    }
    function sw(on, label, run) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'aib-switch pc-hit';
      b.dataset.k = 'sw:' + label;
      b.setAttribute('role', 'switch');
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.setAttribute('aria-label', label);
      b.innerHTML = '<span class="aib-knob"></span>';
      b.addEventListener('click', function () {
        run(b.getAttribute('aria-checked') !== 'true');
      });
      return b;
    }
    function seg(opts, val, label, run) {
      var g = document.createElement('div');
      g.className = 'aib-seg';
      g.setAttribute('role', 'radiogroup');
      g.setAttribute('aria-label', label);
      opts.forEach(function (o) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'pc-hit';
        b.dataset.k = 'seg:' + label + ':' + o[0];
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', o[0] === val ? 'true' : 'false');
        b.tabIndex = o[0] === val ? 0 : -1;
        b.textContent = o[1];
        if (o[2]) b.title = o[2];
        b.addEventListener('click', function () {
          run(o[0]);
        });
        g.appendChild(b);
      });
      g.addEventListener('keydown', function (e) {
        var bs = [].slice.call(g.children),
          i = bs.indexOf(document.activeElement),
          d = /ArrowRight|ArrowDown/.test(e.key) ? 1 : /ArrowLeft|ArrowUp/.test(e.key) ? -1 : 0;
        if (d && i >= 0) {
          e.preventDefault();
          var n = bs[(i + d + bs.length) % bs.length];
          n.focus();
          n.click();
        }
      }); // the focus moves with the choice (APG radio group; Codex 21)
      return g;
    }
    function folderText() {
      return F.state === 'live'
        ? F.dir.name
        : F.state === 'paused'
          ? T('{f} (saving paused)', { f: F.dir ? F.dir.name : '' })
          : F.state === 'downloads'
            ? T('Downloads (only what you save with a button)')
            : F.state === 'wait'
              ? '…'
              : T('Not chosen');
    }
    // ---- a list of the reader's to change (the ready questions, the answer styles): a row each, its fields under it; every change is kept at once
    var openRow = { questions: {}, styles: {} },
      draft = {};
    var SAY = {
      questions: {
        title: 'Ready questions',
        add: 'Add Question',
        note: 'The buttons above the question box of the Ask AI window. The AI is told the text; the marked place and the text around it go with it.',
        what: 'Question to the AI',
        back: 'Puts back the questions this page came with; your own questions stay',
        del: 'Deletes your question',
        gone: 'Deleted question: {q}',
        reset: 'The questions of this page are back as they came.',
      },
      styles: {
        title: 'Answer styles',
        add: 'Add Answer Style',
        note: 'The buttons of the Ask AI window that tell the AI how to answer.',
        what: 'Instruction to the AI',
        back: 'Puts back the answer styles this page came with; your own answer styles stay',
        del: 'Deletes your answer style',
        gone: 'Deleted answer style: {q}',
        reset: 'The answer styles of this page are back as they came.',
      },
    };
    function listEl(k) {
      var S = SAY[k],
        box = document.createElement('div');
      box.className = 'aib-lbox';
      box.dataset.list = k;
      var g = group(T(S.title), [box], T(S.note));
      g.classList.add('aib-lgroup');
      drawList(k, box);
      return g;
    }
    function button(cls, key, html, name, tip, run) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'aib-btn pc-hit ' + cls;
      b.dataset.k = key;
      b.innerHTML = html;
      if (name) b.setAttribute('aria-label', name);
      b.title = tip;
      b.addEventListener('click', run);
      return b;
    }
    function drawList(k, box) {
      var S = SAY[k],
        all = items(k),
        d = draft[k];
      box.innerHTML = '';
      var ul = document.createElement('ul');
      ul.className = 'aib-ul';
      ul.setAttribute('aria-label', T(S.title));
      all.forEach(function (q) {
        ul.appendChild(listRow(k, box, q));
      });
      if (d) ul.appendChild(listRow(k, box, { id: d.id, name: d.name, text: d.text, own: true, draft: true }));
      box.appendChild(ul);
      var foot = document.createElement('div');
      foot.className = 'aib-lfoot pc-hits';
      foot.appendChild(
        button(
          'aib-ladd',
          'li:' + k + ':add',
          '+ ' + escH(T(S.add)),
          '',
          T('Opens an empty row at the end of the list'),
          function () {
            if (!draft[k]) draft[k] = { id: newOwn(), name: '', text: '' };
            openRow[k][draft[k].id] = 1;
            redraw(k, box, 'li:' + k + ':' + draft[k].id + ':name-field');
          }
        )
      );
      var rs = button('aib-lback', 'li:' + k + ':back', '↺ ' + escH(T('Restore Default')), '', T(S.back), function () {
        restoreList(k, box);
      });
      foot.appendChild(rs);
      var say = document.createElement('span');
      say.className = 'aib-sr';
      say.setAttribute('role', 'status');
      foot.appendChild(say);
      box.appendChild(foot);
      syncFoot(k, box);
      syncEnds(box);
    }
    // the first row does not go up, the last one not down (a new row without a text has no place yet)
    function syncEnds(box) {
      var r = [].filter.call(box.querySelectorAll('.aib-li'), function (l) {
        return !l.querySelector('[data-move]').hidden;
      });
      r.forEach(function (l, i) {
        [
          ['up', !i],
          ['down', i === r.length - 1],
        ].forEach(function (e) {
          var b = l.querySelector('[data-move="' + e[0] + '"]');
          if (e[1]) b.setAttribute('aria-disabled', 'true');
          else b.removeAttribute('aria-disabled');
        });
      });
    }
    function syncFoot(k, box) {
      var o = load(k),
        base = baseItems(k, null, lang()).map(function (b) {
          return b.id;
        });
      box.querySelector('.aib-lback').hidden = !(
        moved(k, o) ||
        base.some(function (id) {
          return o.edit[id] || o.hide.indexOf(id) >= 0;
        })
      );
    }
    // drawn again, the focus on the control with this key (else on Add), the other copies of the settings too
    function redraw(k, box, key, say) {
      if (!box.isConnected) box = document.querySelector('.aib-settings [data-list="' + k + '"]') || box; // the settings were drawn again meanwhile (Undo later)
      mounted.settings.forEach(function (el) {
        var b = el.querySelector('[data-list="' + k + '"]');
        if (b) drawList(k, b);
      });
      relabelDlg();
      if (say) box.querySelector('.aib-lfoot [role="status"]').textContent = say;
      if (key) {
        var f =
          [].filter.call(box.querySelectorAll('[data-k]'), function (e) {
            return e.dataset.k === key;
          })[0] || box.querySelector('.aib-ladd');
        f.focus({ preventScroll: true });
        if (f.scrollIntoView) f.scrollIntoView({ block: 'nearest' });
      }
    }
    function listRow(k, box, q) {
      var S = SAY[k],
        id = q.id,
        key = 'li:' + k + ':' + id,
        li = document.createElement('li'),
        isOpen = !!openRow[k][id],
        eid = uid + '-e' + ++row.n;
      li.className = 'aib-li';
      li.dataset.id = id;
      var head = document.createElement('div');
      head.className = 'aib-lh';
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'aib-ln';
      b.dataset.k = key + ':name';
      b.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      b.setAttribute('aria-controls', eid);
      b.title = T('Opens the row: its name and its text');
      b.innerHTML =
        icon('open') + '<span class="aib-lt"><span class="aib-lname"></span><span class="aib-lm"></span></span>';
      head.appendChild(b);
      var tools = [];
      var move = function (d, w) {
        var m = button('aib-lb', key + ':' + w, icon(w), '-', T(d < 0 ? 'Move up' : 'Move down'), function () {
          if (m.getAttribute('aria-disabled')) return;
          var o = load(k),
            all = items(k),
            ids = all.map(function (r) {
              return r.id;
            }),
            j = ids.indexOf(id),
            nm = all[j].name;
          ids.splice(j, 1);
          ids.splice(j + d, 0, id);
          setOrder(o, ids);
          keep(k, o);
          redraw(k, box, key + ':' + w, T('{name}: place {i} of {n}', { name: nm, i: j + d + 1, n: ids.length }));
        });
        m.dataset.move = w;
        tools.push(m);
        head.appendChild(m);
      };
      move(-1, 'up');
      move(1, 'down');
      var on = sw(!q.hidden, '-', function (v) {
        var o = load(k);
        o.hide = o.hide.filter(function (h) {
          return h !== id;
        });
        if (!v) o.hide.push(id);
        keep(k, o);
        redraw(k, box, key + ':show');
      });
      on.dataset.k = key + ':show';
      on.title = T('Shows or hides this button in the Ask AI window');
      tools.push(on);
      head.appendChild(on);
      li.appendChild(head);
      var ed = document.createElement('div');
      ed.className = 'aib-le';
      ed.id = eid;
      ed.hidden = !isOpen;
      ed.innerHTML =
        '<label><span></span><input type="text" class="aib-li-n" autocomplete="off" maxlength="60"></label><label><span></span><textarea class="aib-stext aib-li-t" rows="4"></textarea></label><div class="aib-la pc-hits"></div>';
      var ls = ed.querySelectorAll('label span'),
        fn = ed.querySelector('input'),
        ft = ed.querySelector('textarea'),
        acts = ed.querySelector('.aib-la');
      ls[0].textContent = T('Name on the button');
      ls[1].textContent = T(S.what);
      fn.value = q.name;
      ft.value = q.text;
      fn.dataset.k = key + ':name-field';
      ft.dataset.k = key + ':text-field';
      if (q.base && !q.base.text)
        ft.placeholder = T('The page writes this text for the marked place; what you type here takes its place.');
      var back = q.own
        ? null
        : button(
            'aib-lundo',
            key + ':back',
            '↺ ' + escH(T('Restore Original')),
            '',
            T('Puts back the name and the text this row came with'),
            function () {
              var o = load(k),
                was = o.edit[id];
              delete o.edit[id];
              keep(k, o);
              redraw(k, box, key + ':name');
              toast(T('Restored: {name}', { name: q.base.name }), [
                {
                  label: T('Undo'),
                  title: T('Brings your text back'),
                  undo: true,
                  run: function () {
                    var o2 = load(k);
                    o2.edit[id] = was;
                    keep(k, o2);
                    redraw(k, box);
                  },
                },
              ]);
            }
          );
      if (back) acts.appendChild(back);
      var del = q.own
        ? button('aib-del', key + ':del', TRASH, '-', T(S.del), function () {
            deleteRow(k, box, id);
          })
        : null;
      if (del) acts.appendChild(del);
      li.appendChild(ed);
      // the row's name, its mark and its buttons after a change, without drawing the field being typed in again
      var sync = function (c) {
        var nm = c.name || T('New');
        li.querySelector('.aib-lname').textContent = nm;
        li.querySelector('.aib-lm').textContent = c.own ? T('your own') : c.changed ? T('changed') : '';
        if (back) back.hidden = !c.changed;
        li.classList.toggle('aib-off', !!c.hidden);
        tools.forEach(function (b) {
          b.hidden = !!c.draft;
        });
        tools[0].setAttribute('aria-label', T('Move up') + ': ' + nm);
        tools[1].setAttribute('aria-label', T('Move down') + ': ' + nm);
        on.setAttribute('aria-label', T('Show “{name}” in the Ask AI window', { name: nm }));
        if (del) del.setAttribute('aria-label', T('Delete') + ': ' + nm);
      };
      sync(q);
      b.addEventListener('click', function () {
        var v = ed.hidden;
        ed.hidden = !v;
        b.setAttribute('aria-expanded', v ? 'true' : 'false');
        if (v) openRow[k][id] = 1;
        else delete openRow[k][id];
      });
      var clean = function (e) {
        return e === fn
          ? fn.value.replace(/\s+/g, ' ').trim()
          : k === 'styles'
            ? ft.value.replace(/\s+/g, ' ').trim()
            : ft.value.replace(/[ \t]*\n\s*/g, '\n').trim();
      };
      var typed = function (e) {
        var o = load(k),
          f = e.target,
          p = f === fn ? 'name' : 'text',
          v = clean(f),
          d = draft[k] && draft[k].id === id ? draft[k] : null,
          c;
        if (d) {
          d[p] = v;
          if (d.text) {
            o.own.push({ id: id, name: d.name, text: d.text });
            draft[k] = null;
            keep(k, o);
          } else {
            sync({ name: d.name, own: true, draft: true });
            return;
          }
        } else if (q.own) {
          c = o.own.filter(function (r) {
            return r.id === id;
          })[0];
          if (!c || (p === 'text' && !v)) return;
          c[p] = v;
          keep(k, o);
        } else {
          c = o.edit[id] || {};
          if (v && v !== q.base[p]) c[p] = v;
          else delete c[p];
          o.edit[id] = c;
          keep(k, o);
        }
        c = items(k).filter(function (r) {
          return r.id === id;
        })[0];
        if (c) sync(c);
        syncFoot(k, box);
        syncEnds(box);
        relabelDlg();
      };
      // on leaving a field: an empty one shows what is in force again
      var left = function (e) {
        var c = items(k).filter(function (r) {
          return r.id === id;
        })[0];
        if (!c) return;
        if (!clean(e.target)) e.target.value = e.target === fn ? c.name : c.text;
      };
      [fn, ft].forEach(function (f) {
        f.addEventListener('input', typed);
        f.addEventListener('blur', left);
      });
      return li;
    }
    function deleteRow(k, box, id) {
      var o = load(k),
        ids = items(k).map(function (r) {
          return r.id;
        }),
        j = ids.indexOf(id),
        at = o.own
          .map(function (r) {
            return r.id;
          })
          .indexOf(id),
        was = o.own[at];
      delete openRow[k][id];
      if (at < 0) {
        draft[k] = null;
        redraw(k, box, 'li:' + k + ':add');
        return;
      } // a new row without a text
      var hid = o.hide.indexOf(id) >= 0,
        next = ids[j + 1] || ids[j - 1];
      o.own.splice(at, 1);
      o.hide = o.hide.filter(function (h) {
        return h !== id;
      });
      o.order = o.order.filter(function (h) {
        return h !== id;
      });
      keep(k, o);
      redraw(k, box, 'li:' + k + ':' + next + ':name');
      toast(T(SAY[k].gone, { q: was.name || styleName(was.text) }), [
        {
          label: T('Undo'),
          title: T('Brings the row back'),
          undo: true,
          run: function () {
            var o2 = load(k);
            o2.own.splice(Math.min(at, o2.own.length), 0, was);
            if (hid) o2.hide.push(id);
            keep(k, o2);
            o2 = load(k);
            var now = items(k)
              .map(function (r) {
                return r.id;
              })
              .filter(function (r) {
                return r !== id;
              });
            now.splice(Math.min(j, now.length), 0, id);
            setOrder(o2, now);
            keep(k, o2);
            redraw(k, box);
          },
        },
      ]);
    }
    function restoreList(k, box) {
      var was = load(k),
        o = load(k),
        base = baseItems(k, null, lang()).map(function (b) {
          return b.id;
        }),
        here = hereIds(k, o),
        other = function (ids) {
          return function (id) {
            return ids.indexOf(id) < 0;
          };
        };
      base.forEach(function (id) {
        delete o.edit[id];
      });
      o.hide = o.hide.filter(other(base));
      o.order = o.order.filter(other(here));
      keep(k, o);
      redraw(k, box, 'li:' + k + ':add');
      toast(T(SAY[k].reset), [
        {
          label: T('Undo'),
          title: T('Brings your changes back'),
          undo: true,
          run: function () {
            var o2 = load(k);
            base.forEach(function (id) {
              if (was.edit[id]) o2.edit[id] = was.edit[id];
              if (was.hide.indexOf(id) >= 0 && o2.hide.indexOf(id) < 0) o2.hide.push(id);
            });
            o2.order = was.order;
            keep(k, o2);
            redraw(k, box);
          },
        },
      ]);
    }
    function settingsEl() {
      var wrap = document.createElement('div');
      wrap.className = 'aib-settings';
      wrap.appendChild(
        group('', [
          row(
            T('Show “Ask AI” button at selected text'),
            T(
              'Shows “✦ Ask AI” near the text you mark, so you can ask about it with one click; ⌥ (Option) with marked text opens the window anyway.'
            ),
            sw(wantAsk(), T('Show “Ask AI” button at selected text'), function (on) {
              set('askbtn', on ? 'on' : 'off');
              if (!on) hideBar();
            })
          ),
        ])
      );
      var fb = document.createElement('span');
      fb.className = 'aib-fold';
      var fv = document.createElement('span');
      fv.className = 'aib-fname';
      fv.textContent = folderText();
      fb.appendChild(fv);
      if (FC && (F.state === 'paused' || FC.supported() || F.state !== 'downloads')) folderButton(fb);
      else if (!FC) fv.textContent = T('Questions are copied to the clipboard only: this page cannot save files.');
      wrap.appendChild(
        group(
          T('Where to save'),
          [
            row(
              T('Folder'),
              T(
                'The folder where this page saves the questions for the AI (ai/) and where the AI writes its answer file (output/).'
              ),
              fb
            ),
            row(
              T('AI answer file'),
              T(
                'Where the AI puts its answer: only in the chat, or in an answer file in output/ that this page lists under AI Answers.'
              ),
              seg(
                [
                  ['chat', T('In Chat (no file)')],
                  ['html', 'HTML', T('A web page with formulas and drawings; this page shows it at its place')],
                  ['md', 'Markdown'],
                ],
                mode(),
                T('AI answer file'),
                function (v) {
                  set('answer', v);
                }
              )
            ),
          ],
          T('The folder is saved for this page; the other AI settings apply to every page in this browser.')
        )
      );
      Object.keys(LISTS).forEach(function (k) {
        if (items(k).length) wrap.appendChild(listEl(k));
      });
      var sel = document.createElement('select');
      sel.dataset.k = 'sel:service';
      sel.setAttribute('aria-label', T('Ask with'));
      services().forEach(function (s) {
        var o = document.createElement('option');
        o.value = s.id;
        o.textContent = s.name;
        o.selected = s.id === service().id;
        sel.appendChild(o);
      });
      sel.addEventListener('change', function () {
        set('service', sel.value);
        relabelDlg();
      });
      var rows = [
        row(
          T('Ask with'),
          T('The AI service that “Ask …” in the Ask AI window opens; ▾ there asks another one once.'),
          sel
        ),
      ];
      own().forEach(function (s) {
        var x = document.createElement('button');
        x.type = 'button';
        x.className = 'aib-btn pc-hit aib-del';
        x.dataset.k = 'x:service:' + s.id;
        x.innerHTML = TRASH;
        x.setAttribute('aria-label', T('Remove') + ': ' + s.name);
        x.title = T('Remove');
        x.addEventListener('click', function () {
          var all = own(),
            i = all
              .map(function (o) {
                return o.id;
              })
              .indexOf(s.id);
          if (i < 0) return;
          all.splice(i, 1);
          set('services', JSON.stringify(all));
          relabelDlg();
          toast(T('Removed: {name}', { name: s.name }), [
            {
              label: T('Undo'),
              title: T('Brings the AI service back'),
              undo: true,
              run: function () {
                var a2 = own();
                a2.splice(i, 0, s);
                set('services', JSON.stringify(a2));
                relabelDlg();
              },
            },
          ]);
        });
        var line = document.createElement('span');
        line.className = 'aib-surl';
        line.textContent = s.url;
        var r2 = row(s.name, T('Your own AI service'), x);
        r2.querySelector('.aib-sline').insertBefore(line, x);
        rows.push(r2);
      });
      var form = document.createElement('div');
      form.className = 'aib-add pc-hits';
      form.innerHTML =
        '<label><span></span><input type="text" class="aib-an" autocomplete="off"></label><label><span></span><input type="url" class="aib-au" autocomplete="off" spellcheck="false"></label><button type="button" class="aib-btn pc-hit"></button><p class="aib-err" role="alert" hidden></p>';
      var ls = form.querySelectorAll('label span');
      ls[0].textContent = T('Name');
      ls[1].textContent = T('Address');
      form.querySelector('.aib-an').placeholder = T('My physics chat');
      form.querySelector('.aib-au').placeholder = 'https://chatgpt.com/c/…?prompt={q}';
      var ab = form.querySelector('button');
      ab.dataset.k = 'btn:add-service';
      ab.textContent = T('Add AI Service');
      ab.title = T('Adds this AI service to the list of the Ask AI window');
      ab.addEventListener('click', function () {
        var n = form.querySelector('.aib-an').value.trim(),
          u = form.querySelector('.aib-au').value.trim(),
          er = form.querySelector('.aib-err');
        var bad = !n
          ? T('Enter a name.')
          : !/^https:\/\/[^\s/]+\.[^\s]+/.test(u)
            ? T('Enter an address that starts with https://')
            : '';
        er.textContent = bad;
        er.hidden = !bad;
        if (bad) return;
        var all = own();
        all.push({ id: 'own-' + Date.now().toString(36), name: n, url: u });
        set('services', JSON.stringify(all));
        relabelDlg();
      });
      var ar = row(
        T('Add an AI service'),
        '',
        form,
        T(
          '{q} in the address marks where the question goes (e.g. a ChatGPT chat link + ?prompt={q}); without {q} the question is copied and the address opened.'
        )
      );
      ar.classList.add('aib-wide');
      rows.push(ar);
      wrap.appendChild(group(T('AI services'), rows));
      return wrap;
    }
    function languageEl() {
      var sel = document.createElement('select');
      sel.dataset.k = 'sel:ailang';
      sel.setAttribute('aria-label', T('AI answer language'));
      var cur0 = get('ailang', 'auto'),
        ul = lang();
      [['auto', T('Display Language')]]
        .concat(
          (cfg.answerLanguages || ['en', 'de', 'tr', 'es', 'nl']).map(function (c) {
            return [c, langName(c, c)];
          })
        )
        .forEach(function (o) {
          var e = document.createElement('option');
          e.value = o[0];
          e.textContent = o[1];
          e.selected = o[0] === cur0;
          sel.appendChild(e);
        });
      sel.addEventListener('change', function () {
        set('ailang', sel.value);
      });
      var w = document.createElement('div');
      w.className = 'aib-settings';
      w.appendChild(
        group('', [
          row(T('AI answer language'), T('The language the AI answers in, whatever the display language is.'), sel),
        ])
      );
      return w;
    }
    B.settings = function (el) {
      if (mounted.settings.indexOf(el) < 0) mounted.settings.push(el);
      el.innerHTML = '';
      el.appendChild(settingsEl());
      return el;
    };
    B.languageSetting = function (el) {
      if (mounted.language.indexOf(el) < 0) mounted.language.push(el);
      el.innerHTML = '';
      el.appendChild(languageEl());
      var row = el.closest('.spm-row');
      if (row && !row.title) row.title = el.querySelector('.aib-srow').title; // the settings module makes its ⓘ of the row's title on a touch screen
      return el;
    };
    var later = false;
    function renderSettings() {
      mounted.settings = mounted.settings.filter(function (e) {
        return e.isConnected;
      });
      mounted.language = mounted.language.filter(function (e) {
        return e.isConnected;
      });
      var a = document.activeElement,
        key = a && a.dataset && a.dataset.k,
        cls = a && a.className,
        inS =
          a &&
          mounted.settings.concat(mounted.language).some(function (e) {
            return e.contains(a);
          });
      if (inS && /^(TEXTAREA|INPUT)$/.test(a.tagName)) {
        // never while the reader types in it: when the field is left
        if (!later) {
          later = true;
          a.addEventListener(
            'blur',
            function () {
              later = false;
              setTimeout(renderSettings, 250);
            },
            { once: true }
          );
        }
        return;
      }
      mounted.settings.forEach(function (e) {
        e.innerHTML = '';
        e.appendChild(settingsEl());
      });
      mounted.language.forEach(function (e) {
        // on a touch screen the settings module put the row's ⓘ beside its name: it stays
        var i = e.querySelector('.spm-lw>.spm-tipb'),
          l;
        e.innerHTML = '';
        e.appendChild(languageEl());
        if (i && (l = e.querySelector('.spm-l'))) {
          var w = document.createElement('span');
          w.className = 'spm-lw';
          l.before(w);
          w.appendChild(l);
          w.appendChild(i);
        }
      });
      // the focus back on the same control (a stable key each control carries; Codex 21), else on the first of its class
      // a control that is gone after its own click (Restore Default, a removed service) gives the focus to the one beside it (Gemini 24)
      var gone = { 'x:service': '[data-k="sel:service"]' };
      if (inS) {
        var n = key
          ? document.querySelector('.aib-settings [data-k="' + key.replace(/"/g, '\\"') + '"]')
          : cls
            ? document.querySelector('.aib-settings .' + String(cls).split(' ')[0])
            : null;
        if (!n && key)
          n = document.querySelector(
            '.aib-settings ' + (gone[key] || gone[key.split(':').slice(0, 2).join(':')] || '[data-k="sel:service"]')
          );
        if (n) n.focus({ preventScroll: true });
      }
    }
    // ⓘ of the AI tab: [{title, text}] in the display language, in the order of the settings
    B.info = function () {
      return [
        {
          title: T('Show “Ask AI” button at selected text'),
          text: T('Mark some text and press “✦ Ask AI”, or press ⌥ (Option) while text is marked.'),
        },
        {
          title: T('Folder'),
          text: T(
            'Questions go to ai/ai-question.md in the folder; tell the AI “read my question”. Its answers come back into output/ and are listed under AI Answers (Edge, Chrome). Safari saves into Downloads only.'
          ),
        },
        {
          title: T('Ready questions'),
          text: T(
            'A button of this row writes its question into the question box, where you can add to it; nothing is sent. Press it again to take it back. A dot marks the questions that suit the marked place; every question works everywhere. Change, hide, sort and add questions here.'
          ),
        },
        {
          title: T('AI answer file'),
          text: T(
            'HTML shows formulas and drawings; Markdown is plain text; In Chat keeps the answer in the chat only.'
          ),
        },
        {
          title: T('AI services'),
          text: T(
            'ChatGPT and Claude get the question in their input field, Perplexity and Le Chat send it at once, the others get it from the clipboard. Nothing is sent to an AI without your click.'
          ),
        },
      ];
    };
    // the display language changed: every part of the module is written again in place (the page is never reloaded)
    B.relabel = function () {
      relabelDlg();
      hideBar();
      renderSettings();
      renderLists();
    };
    if (cfg.print) B.printWith(cfg.print);
    if (PageCore.onLang)
      PageCore.onLang(function () {
        B.relabel();
      }); // the display language changed (Settings): redrawn by itself like every module (Gemini 34)
    return B;
  }

  return {
    create: create,
    TEXT: TEXT,
    PROMPTS: PROMPTS,
    SETS: SETS,
    SERVICES: SERVICES,
    TEMPLATE: '',
    VERSION: VERSION,
    version: VERSION,
    buildRecord: buildRecord,
    parseEntries: parseEntries,
    prune: prune,
    shorter: shorter,
    answeredIds: answeredIds,
    cut: cut,
    SEP: SEP,
    END: END,
  };
})();
