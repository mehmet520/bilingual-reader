// page-scratch.js - the Scratchpad of a single-file page (notlar-modulu skill, its second part; ÖNERİ-508; in the interface "Scratchpad",
// tr "Not Defteri", de "Notizblock"; ÖNERİ-519 A): several named notes in tabs, written straight into the formatted view (like Apple Notes,
// Bear, Obsidian's live preview: one editing surface) with a toolbar (B, I, S, list, checklist, quote) and ⌘ B / ⌘ I, kept as Markdown.
// Lists and checklists behave as in Apple Notes: the List and To-Do buttons turn a line into an item and back, Enter goes on with a new
// item, Enter on an empty item and Backspace at an item's start end it; a quote goes on the same way. Enter starts a paragraph, ⇧ Enter
// breaks the line inside it (Word, Pages, Google Docs); the caret keeps about three lines below it while typing (ÖNERİ-526 f, g, h). A
// tab is renamed where it is (double-click or Return, as in Finder); 🗑 Delete Note in the toolbar, with Undo (ÖNERİ-529, 530). Marked text comes in with its place (⇧ S, or ▾ Add to Scratchpad
// beside the selection): the pad opens at the added line. Copy All, Download; with a folder the notes file of the page holds a
// "Scratchpad" section (NotesDoc). Scope: this page (default) or every page in this folder (<folder>/notes/_folder notes.md); the two pads
// are kept side by side, each with its own storage key and file. Two open copies, and the file another browser wrote, merge their notes;
// when both changed the same note, the other text becomes a note of its own. A floating window that
// moves by its title bar and resizes from its edges; on a narrow screen a view of the Contents panel. The texts, notices, dialogs and the
// helpers (move, download, copy) are the page core's (sayfa-cekirdegi). One global: PageScratch; needs PageCore and NotesDoc (head()
// brings both). No network.
var PageScratch = (function () {
  'use strict';
  var VERSION = '1.7.0';
  var PC = window.PageCore,
    TEXT = NotesDoc.TEXT,
    esc = PC.esc;
  var NARROW = 720;
  // 🗑 of Delete Note: a boxed icon button, its name in the tooltip and the aria-label (ui-template §10.2), drawn like the page core's icons
  var TRASH =
    '<svg class="pc-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
    NotesDoc.TRASH +
    '</svg>';
  // ---- Markdown ↔ the formatted view (a small Markdown: ## headings, - lists, 1. numbered lists, - [ ] to-dos, > quotes, **bold**,
  // *italic*, ~~strike~~, `code`; a code span keeps its stars as they are, Gemini 18). Emphasis needs flanking delimiters (CommonMark: a
  // star with a space on both sides is a star, "5 * 3"; Claude M5); a star typed as text is kept as "\*"
  var STAR = '\u0001';
  function inline(s) {
    return String(s)
      .split(/(`[^`]+`)/)
      .map(function (part) {
        if (/^`[^`]+`$/.test(part)) return '<code>' + esc(part.slice(1, -1)) + '</code>';
        return esc(part.replace(/\\\*/g, STAR))
          .replace(/(^|[^\w*])\*\*(?=\S)(.+?)(?<=\S)\*\*(?![\w*])/g, '$1<b>$2</b>')
          .replace(/(^|[^\w*])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?![\w*])/g, '$1<i>$2</i>')
          .replace(/(^|[^\w~])~~(?=\S)(.+?)(?<=\S)~~(?![\w~])/g, '$1<s>$2</s>')
          .replace(new RegExp(STAR, 'g'), '*');
      })
      .join('');
  }
  // the checkbox of a checklist item: a real checkbox for a screen reader (APG Checkbox; Claude M14), not part of the text
  function boxHtml(on, label) {
    return (
      '<span class="psc-box pc-hit" contenteditable="false" role="checkbox" tabindex="-1" aria-checked="' +
      !!on +
      '" aria-label="' +
      esc(label || 'Done') +
      '"></span>'
    );
  }
  // paragraphs (ÖNERİ-526 f): a blank line between two blocks, each further blank line an empty paragraph; a line break inside a paragraph
  // (⇧ Enter) ends its line with "\" (CommonMark's hard line break). A text line without it is a paragraph of its own (the pad's older
  // notes had one paragraph a line); quote lines ("> ") follow each other, each a line of the quote
  var HARD = /(\\| {2,})$/;
  function toHtml(md, boxLabel) {
    var out = [],
      list = null,
      para = null,
      blank = 0,
      glue = false;
    var close = function () {
      if (list) {
        out.push(list === 'ol' ? '</ol>' : '</ul>');
        list = null;
      }
    };
    var endPara = function () {
      if (para) {
        out.push(
          '<p>' +
            para
              .map(function (x) {
                return x || '';
              })
              .join('<br>') +
            (para[para.length - 1] ? '' : '<br>') +
            '</p>'
        );
        para = null;
      }
      glue = false;
    };
    var gap = function () {
      for (var i = 1; i < blank; i++) out.push('<p><br></p>');
      blank = 0;
    };
    String(md || '')
      .split('\n')
      .forEach(function (l) {
        var m,
          kind = null,
          body = null;
        if (!l.trim()) {
          endPara();
          blank++;
          return;
        }
        if ((m = l.match(/^\s*[-*] \[( |x|X)\]\s?(.*)/))) {
          kind = 'ck';
          body = m;
        } else if ((m = l.match(/^\s*[-*]\s+(.*)/))) {
          kind = 'ul';
          body = m;
        } else if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) {
          kind = 'ol';
          body = m;
        }
        if (kind) {
          endPara();
          if (list !== kind || blank > 1) close();
          gap();
          if (!list) {
            out.push(kind === 'ol' ? '<ol>' : kind === 'ck' ? '<ul class="psc-ck">' : '<ul>');
            list = kind;
          }
          out.push(
            kind === 'ck'
              ? '<li data-checked="' +
                  (m[1] === ' ' ? 'false' : 'true') +
                  '">' +
                  boxHtml(m[1] !== ' ', boxLabel) +
                  (inline(m[2]) || '<br>') +
                  '</li>'
              : '<li>' + (inline(m[1]) || '<br>') + '</li>'
          );
          return;
        }
        close();
        if ((m = l.match(/^(#{1,3})\s+(.*)/))) {
          endPara();
          gap();
          out.push('<h4>' + inline(m[2]) + '</h4>');
          return;
        }
        if ((m = l.match(/^>\s?(.*)/))) {
          endPara();
          gap();
          out.push('<blockquote>' + (inline(m[1].replace(HARD, '')) || '<br>') + '</blockquote>');
          return;
        }
        var t = inline(l.replace(HARD, ''));
        if (para && glue && !blank) para.push(t);
        else {
          endPara();
          gap();
          para = [t];
        }
        glue = HARD.test(l);
      });
    endPara();
    close();
    return out.join('') || '<p><br></p>';
  }
  // a marker around text: the white space at its ends goes outside ("Hello **bold**", not "Hello** bold**"; Claude L11)
  function wrap(c, mk) {
    var a = c.match(/^\s*/)[0],
      z = c.match(/\s*$/)[0],
      core = c.slice(a.length, c.length - z.length);
    return core ? a + mk + core + mk + z : c;
  }
  function inlineMd(el) {
    var s = '';
    el.childNodes.forEach(function (n) {
      if (n.nodeType === 3) {
        s += n.nodeValue.replace(/\u00a0/g, ' ').replace(/\*/g, '\\*');
        return;
      }
      if (n.nodeType !== 1 || n.classList.contains('psc-box')) return;
      var t = n.tagName;
      if (t === 'BR') {
        s += '\n';
        return;
      } // ⇧ Enter's line break stays a line (Gemini 18)
      if (t === 'CODE') {
        s += '`' + n.textContent + '`';
        return;
      }
      var c = inlineMd(n);
      if (t === 'B' || t === 'STRONG' || (t === 'SPAN' && /bold|[6-9]00/.test(n.style.fontWeight))) s += wrap(c, '**');
      else if (t === 'I' || t === 'EM') s += wrap(c, '*');
      else if (t === 'S' || t === 'STRIKE' || t === 'DEL') s += wrap(c, '~~');
      else s += c;
    });
    return s;
  }
  var BLOCKS = 'p, div, ul, ol, blockquote, h1, h2, h3, h4, h5, h6';
  // the editor's blocks in order: {k: 'li' (with its list g), 'q' (a quote line), 'p', 'e' (an empty paragraph), 'h', t: its Markdown}
  function blocks(nodes, B) {
    var run = null,
      para = function (el) {
        var ls = inlineMd(el)
          .replace(/\n+$/, '')
          .split('\n')
          .map(function (x) {
            return x.replace(/\s+$/, '');
          });
        B.push(
          ls.join('')
            ? {
                k: 'p',
                t: ls
                  .map(function (x, i) {
                    return i < ls.length - 1 ? x + '\\' : x;
                  })
                  .join('\n'),
              }
            : { k: 'e' }
        );
      };
    var flush = function () {
      if (run) {
        para(run);
        run = null;
      }
    };
    Array.prototype.forEach.call(nodes, function (n) {
      if (n.nodeType === 3) {
        if (n.nodeValue.trim()) {
          run = run || document.createElement('p');
          run.appendChild(n.cloneNode());
        }
        return;
      }
      if (n.nodeType !== 1) return;
      var t = n.tagName;
      if (t === 'UL' || t === 'OL') {
        flush();
        var ck = n.classList.contains('psc-ck'),
          k = 0;
        n.querySelectorAll(':scope > li').forEach(function (li) {
          k++;
          var tx = inlineMd(li).trim().replace(/\n/g, ' ');
          B.push({
            k: 'li',
            g: n,
            t: ck
              ? '- [' + (li.dataset.checked === 'true' ? 'x' : ' ') + '] ' + tx
              : t === 'OL'
                ? k + '. ' + tx
                : '- ' + tx,
          });
        });
      } else if (/^H[1-6]$/.test(t)) {
        flush();
        B.push({ k: 'h', t: '## ' + inlineMd(n).trim() });
      } else if (t === 'BLOCKQUOTE') {
        flush();
        inlineMd(n)
          .replace(/\n+$/, '')
          .split('\n')
          .forEach(function (x) {
            B.push({ k: 'q', t: ('> ' + x.trim()).replace(/\s+$/, '') });
          });
      } else if ((t === 'DIV' || t === 'P') && n.querySelector(BLOCKS)) {
        flush();
        blocks(n.childNodes, B);
      } // a pasted wrapper, a list inside a paragraph (Claude H4)
      else if (t === 'P' || t === 'DIV') {
        flush();
        para(n);
      } else {
        run = run || document.createElement('p');
        run.appendChild(n.cloneNode(true));
      }
    });
    flush();
  }
  function toMd(ed) {
    var B = [],
      out = '',
      prev = null,
      extra = 0;
    blocks(ed.childNodes, B);
    B.forEach(function (b) {
      if (b.k === 'e') {
        if (prev) extra++;
        return;
      }
      if (prev)
        out +=
          !extra && ((b.k === 'li' && prev.k === 'li' && b.g === prev.g) || (b.k === 'q' && prev.k === 'q'))
            ? '\n'
            : '\n\n' + new Array(extra + 1).join('\n');
      out += b.t;
      prev = b;
      extra = 0;
    });
    return out;
  }

  function create(cfg) {
    cfg = cfg || {};
    var P = cfg.key || 'notes',
      PAGE = cfg.page || PC.pagePath(),
      FOLDER = PAGE.replace(/[^/]*$/, ''),
      uid = 'psc' + Math.random().toString(36).slice(2, 7);
    if (!cfg.page) PC.carryPageKeys(P); // keys of the older path form (not NFC) carried over once (Claude L18)
    var SP = cfg.settings || null,
      CP = cfg.contents || null;
    var mt = PC.texts(TEXT, cfg),
      lang = mt.lang;
    var SCOPEK = P + '@' + PAGE + '.scratchScope';
    // the setting first: without its row the settings module does not know the reader's choice, and the wrong pad was read (Gemini 25)
    if (SP && SP.row)
      SP.row({
        key: 'scratchScope',
        type: 'segmented',
        tab: 'general',
        default: 'page',
        label: function () {
          return mt('Scratchpad for');
        },
        tip: function () {
          return mt(
            'Keeps one Scratchpad for this page, or one for every page in this folder (its file: notes/_folder notes.md)'
          );
        },
        options: function () {
          return [
            ['page', mt('This Page')],
            ['folder', mt('All Pages in This Folder')],
          ];
        },
      });
    function scope() {
      var v = SP && SP.get ? SP.get('scratchScope') : null;
      if (!v) {
        try {
          v = localStorage.getItem(SCOPEK);
        } catch (e) {}
      }
      return v === 'folder' ? 'folder' : 'page';
    }
    var pageDoc = NotesDoc.of({
      key: P,
      page: PAGE,
      title: cfg.title,
      fileName: cfg.fileName,
      folder: cfg.folder,
      ai: cfg.ai,
      lang: cfg.lang,
    });
    // the folder's Scratchpad: its file is shared by every page of the folder, also after the folder moved (shared: no other-page check);
    // the path is decoded once ("100% Physics" made a second decoding throw, Gemini 36)
    var folderDoc = NotesDoc.of({
      key: P,
      page: FOLDER,
      title: FOLDER.split('/').filter(Boolean).pop() || 'folder',
      fileName: '_folder notes.md',
      folder: cfg.folder,
      ai: cfg.ai,
      lang: cfg.lang,
      folderKey: 'notes-folder:' + FOLDER,
      shared: true,
      active: function () {
        return at === pads.folder;
      },
    });
    function doc() {
      return at.doc;
    }
    function shown() {
      return at;
    }
    function K() {
      return at.rec.key;
    }
    var PK = P + '@' + PAGE + '.scratch';
    function fresh() {
      return { notes: [{ id: 1, uid: newUid(), name: mt('Note {n}', { n: 1 }), md: '' }], cur: 1 };
    } // "Note 1", short (the user's decision 28.12.2026)
    var panel = null,
      ed = null,
      view = null,
      back = null;
    // ---- a note's version, for the file that several browsers may write: uid names the note everywhere (a note of an earlier version: '~' and
    // its number), v says which browser changed it last and when, {browser: time}. One version covers another when it knows every change of
    // it: the newer text of one line takes the older's place; two texts changed apart from each other are both kept (Gemini 36). was: the
    // text an earlier version had (a hash), until every file is written by this one
    var hash = NotesDoc.hash,
      V = NotesDoc.version,
      join = V.join,
      ME = V.who(P);
    function newUid() {
      return Math.random().toString(36).slice(2, 10);
    }
    function uidOf(n) {
      return n.uid || '~' + n.id;
    }
    function touch(n) {
      V.touch(n, ME);
    }
    function change(n, md) {
      if (md === n.md) return;
      if (!n.v && n.md) n.was = hash(n.md);
      n.md = md;
      touch(n);
    }
    function kind(n) {
      return { v: n.v, was: n.was, h: hash(String(n.md || '')) };
    }
    function later(n, f) {
      return V.later(kind(n), kind(f));
    } // 'mine', 'theirs' or 'both' (changed apart from each other)
    function trimmed(n) {
      return String(n.md || '').trim();
    }

    // a stored pad without its broken notes (null, no text): what is sound stays, a note without a number or a name of its own gets one
    function mendPad(o, lost) {
      var ids = {},
        max = 0,
        obj = function (x) {
          return !!x && typeof x === 'object' && !Array.isArray(x);
        },
        num = function (x) {
          return typeof x === 'number' && isFinite(x);
        };
      o.notes = o.notes.filter(function (n) {
        if (obj(n) && typeof n.md === 'string') return true;
        lost();
        return false;
      });
      o.notes.forEach(function (n) {
        if (!(num(n.id) && n.id > 0 && n.id % 1 === 0) || ids[n.id]) n.id = 0;
        else {
          ids[n.id] = 1;
          max = Math.max(max, n.id);
        }
      });
      o.notes.forEach(function (n) {
        if (!n.id) n.id = ++max;
        if (typeof n.name !== 'string' || !n.name) {
          if (obj(n.name)) lost();
          n.name = mt('Note {n}', { n: n.id });
        }
        if (n.uid != null && typeof n.uid !== 'string') delete n.uid;
        if (n.was != null && typeof n.was !== 'string') delete n.was;
        if (n.v != null) {
          if (obj(n.v)) n.v = join(n.v);
          else delete n.v;
        }
      });
      ['deleted', 'gone'].forEach(function (k) {
        if (o[k] != null && !obj(o[k])) delete o[k];
      });
      Object.keys(o.gone || {}).forEach(function (k) {
        if (!obj(o.gone[k])) {
          delete o.gone[k];
          return;
        }
        if (!num(o.gone[k].at)) o.gone[k].at = Date.now();
      });
      ['deleted', 'gone'].forEach(function (k) {
        Object.keys(o[k] || {}).forEach(function (id) {
          var t = k === 'gone' ? o.gone[id].at : o.deleted[id];
          if (!(t > Date.now() - 365 * 864e5)) delete o[k][id];
        });
      }); // a year, as in the file (NotesDoc)
      if (
        o.box != null &&
        !(
          obj(o.box) &&
          ['x', 'y', 'w', 'h'].every(function (k) {
            return num(o.box[k]);
          })
        )
      )
        delete o.box;
      if (
        o.notes.length &&
        !o.notes.some(function (n) {
          return n.id === o.cur;
        })
      )
        o.cur = o.notes[0].id;
      return o;
    }

    // ---- the two pads, this page's and the folder's: each its notes (st), what the storage last had (base, for two open copies) and its file
    var pads = { page: pad(PK, pageDoc, true), folder: pad(P + '@' + FOLDER + '.scratch', folderDoc, false) },
      at = pads[scope()],
      st = at.st;
    function pad(key, d, own) {
      var p = { doc: d, st: null, base: {}, last: {}, held: false }; // last: the hashes of the texts the notes file last had
      var told = function (t, dl) {
        setTimeout(function () {
          PC.notify(
            mt(t),
            dl
              ? {
                  stay: true,
                  lang: lang(),
                  action: {
                    label: mt('Download'),
                    run: function () {
                      PC.download(d.fileName(), d.markdown());
                    },
                  },
                }
              : { stay: true, lang: lang() }
          );
        }, 0);
      };
      p.rec = PC.record(key, {
        page: own,
        valid: function (o) {
          return typeof o === 'object' && Array.isArray(o.notes);
        },
        mend: mendPad,
        value: function () {
          return p.st;
        },
        merge: function (o, was, live) {
          p.held = false;
          merge(p, o, live && p === at && writing());
          return !p.held;
        }, // a text held back is merged again at the next save: both kept
        clear: function () {
          p.doc.recheck();
          empty1(p, true);
        },
        changed: function (why) {
          if (p === at) {
            render(why === 'merged' && writing());
            if (CP && CP.refresh) CP.refresh();
          }
        },
        // stored text that cannot be read is kept aside and said once, never overwritten by an empty pad (Gemini 6)
        unreadable: function (o) {
          told(
            o && o.notes.length
              ? 'Some notes of the Scratchpad stored in this browser could not be read; they were kept aside.'
              : 'The Scratchpad stored in this browser could not be read; it was kept aside and a new one started.'
          );
        },
        failed: function () {
          told(
            'The Scratchpad could not be kept in this browser (its storage is full or blocked). Download it, or choose a folder.',
            true
          );
        },
      });
      var o = p.rec.load();
      p.st = o && o.notes.length ? o : Object.assign(o || {}, fresh());
      setBase(p);
      return p;
    }
    function writing() {
      return !!(ed && document.activeElement === ed);
    }
    function setBase(p) {
      p.base = {};
      p.st.notes.forEach(function (n) {
        p.base[n.id] = { md: n.md, name: n.name };
      });
    }
    // the pad starts empty (its key was removed); changed: a note changed since the storage was last read stays
    function empty1(p, changed) {
      var stay = changed
        ? p.st.notes.filter(function (n) {
            var b = p.base[n.id];
            return b ? b.md !== n.md : trimmed(n);
          })
        : [];
      p.st = stay.length ? { notes: stay, cur: stay[0].id, box: p.st.box } : fresh();
      p.base = {};
      p.held = false;
      if (p === at) st = p.st;
    }
    // two open copies (or two pages of a folder pad): the stored pad merged into this one note by note. A note only the other copy
    // changed takes its text; one both changed keeps this text and the other's becomes a note of its own "(another tab)"; a note the other
    // deleted goes unless it changed here. skipCur: the note being written here keeps its text until the focus leaves it (Claude H3)
    function merge(p, o, skipCur) {
      if (!o || !Array.isArray(o.notes)) return;
      var st = p.st,
        base = p.base,
        mine = {},
        both = [],
        maxId = Math.max.apply(
          null,
          st.notes
            .concat(o.notes)
            .map(function (n) {
              return n.id;
            })
            .concat([0])
        );
      ['deleted', 'gone'].forEach(function (k) {
        Object.keys(o[k] || {}).forEach(function (id) {
          st[k] = st[k] || {};
          if (!st[k][id] || (k === 'gone' ? o[k][id].at > st[k][id].at : o[k][id] > st[k][id])) st[k][id] = o[k][id];
        });
      });
      st.notes.forEach(function (n) {
        mine[n.id] = n;
      });
      o.notes.forEach(function (s) {
        var b = base[s.id],
          m = mine[s.id];
        if (!m) {
          // not here: deleted here (it was in the storage when this page last read it), else new there or brought back there with Undo
          if (b || (o.deleted || {})[s.id]) return;
          if (st.deleted) delete st.deleted[s.id];
          if (st.gone) delete st.gone[uidOf(s)];
          st.notes.push(Object.assign({}, s));
          return;
        }
        var theirs = !b || s.md !== b.md,
          ours = !b || m.md !== b.md;
        if (b && s.name !== b.name && m.name === b.name) m.name = s.name;
        if (!theirs || s.md === m.md) {
          if (s.md === m.md) {
            if (s.v) m.v = join(m.v, s.v);
            if (s.uid) m.uid = s.uid;
          }
          return;
        }
        if (skipCur && m.id === st.cur) {
          p.held = true;
          return;
        }
        if (ours && trimmed(m)) {
          both.push(copyOf(s, ++maxId, 'another tab'));
          m.v = join(m.v, s.v);
          touch(m);
        } else {
          m.md = s.md;
          if (s.uid) m.uid = s.uid;
          if (s.was) m.was = s.was;
          var old = m.v;
          m.v = s.v;
          if (!s.v || (old && V.covers(old, s.v))) touch(m);
        } // a text an earlier version of the page wrote gets a version of its own
      });
      var ids = {};
      o.notes.forEach(function (s) {
        ids[s.id] = 1;
      });
      st.notes = st.notes.filter(function (n) {
        return ids[n.id] || !base[n.id] || n.md !== base[n.id].md;
      }); // deleted there, unchanged here
      if (both.length) {
        st.notes = st.notes.concat(both);
        V.bothKept(
          both.map(function (n) {
            return n.name;
          }),
          lang()
        );
      }
      tidyPad(st);
      // the base is what is stored now (a note only here has none: it is never taken for one the other copy deleted)
      Object.keys(base).forEach(function (id) {
        if (!ids[id]) delete base[id];
      });
      o.notes.forEach(function (s) {
        if (!(p.held && s.id === st.cur)) base[s.id] = { md: s.md, name: s.name };
      });
    }
    function copyOf(s, id, from) {
      var c = { id: id, uid: newUid(), name: s.name + ' (' + mt(from) + ')', md: s.md };
      touch(c);
      return c;
    }
    function tidyPad(st) {
      if (!st.notes.length) st.notes = fresh().notes;
      if (
        !st.notes.some(function (n) {
          return n.id === st.cur;
        })
      )
        st.cur = st.notes[0].id;
    }
    // a note emptied here is not in the file: it is named there as a deleted one, so that its old text does not come back; written again, its name goes
    function nameEmpty(p) {
      var g = (p.st.gone = p.st.gone || {});
      p.st.notes.forEach(function (n) {
        var u = uidOf(n);
        if (trimmed(n)) delete g[u];
        else if (n.v && !(g[u] && g[u].v && V.covers(g[u].v, n.v)))
          g[u] = { at: Date.now(), v: n.v, h: p.last[u] || (g[u] || {}).h || n.was, w: n.was };
      });
      if (!Object.keys(g).length) delete p.st.gone;
    }
    function keep(p) {
      nameEmpty(p);
      if (p.rec.save()) setBase(p);
    }
    function save() {
      keep(at);
      at.doc.schedule();
      if (CP && CP.refresh) CP.refresh();
    }
    // the notes of a notes file (another browser's, an older one) into a pad, by uid and version; load: the reader chose the file, everything in
    // it that is not here comes in, a deleted note too
    function mergeFile(p, data, load, names) {
      var st = p.st,
        r = { added: 0, skipped: 0 },
        both = [],
        max = Math.max.apply(
          null,
          st.notes
            .map(function (n) {
              return n.id;
            })
            .concat([0])
        );
      // the notes deleted elsewhere go here too, unless the text here is one the deletion did not know
      if (!load)
        Object.keys(names || {}).forEach(function (u) {
          var n = st.notes.filter(function (x) {
            return uidOf(x) === u;
          })[0];
          if (n && trimmed(n)) {
            if (!V.knew(names[u], kind(n))) return;
            st.notes = st.notes.filter(function (x) {
              return x !== n;
            });
            (st.deleted = st.deleted || {})[n.id] = Date.now();
          }
          (st.gone = st.gone || {})[u] = V.joinNames(st.gone[u], names[u]);
        });
      (data && Array.isArray(data.notes) ? data.notes : []).forEach(function (f) {
        if (!f || typeof f !== 'object' || !trimmed(f)) return;
        f = {
          id: f.id,
          uid: String(uidOf(f)),
          name: String(f.name || ''),
          md: String(f.md),
          v: f.v && typeof f.v === 'object' ? join(f.v) : undefined,
          was: f.was,
        };
        if (!load) p.last[f.uid] = hash(f.md);
        var n = st.notes.filter(function (x) {
            return uidOf(x) === f.uid;
          })[0],
          g = (st.gone || {})[f.uid],
          put = function (x) {
            x.uid = f.uid;
            x.name = f.name || x.name;
            x.md = f.md;
            x.v = f.v;
            x.was = f.was;
            r.added++;
          };
        var same = st.notes.filter(function (x) {
          return trimmed(x) === trimmed(f);
        })[0];
        if (same) {
          if (same === n) {
            if (f.v && (!n.v || later(n, f) === 'theirs')) n.name = f.name || n.name;
            if (n.v || f.v) n.v = join(n.v, f.v);
          }
          r.skipped++;
          return;
        }
        if (n && !trimmed(n) && !n.v) {
          put(n);
          return;
        }
        if (n && !load) {
          var w = later(n, f);
          if (w === 'mine') {
            r.skipped++;
            return;
          }
          if (w === 'theirs') {
            put(n);
            return;
          }
          if (!trimmed(n)) {
            var nv = n.v;
            put(n);
            n.v = join(nv, f.v);
            return;
          } // an empty text is no second note
          var c = copyOf({ name: f.name || n.name, md: f.md }, ++max, 'from the notes file');
          st.notes.push(c);
          both.push(c.name);
          n.v = join(n.v, f.v);
          touch(n);
          r.added++;
          return;
        }
        if (g && !load && V.knew(g, kind(f))) {
          r.skipped++;
          return;
        } // deleted here, not changed since
        if (st.gone) delete st.gone[f.uid];
        var first =
          st.notes.length === 1 && st.notes[0].id === f.id && !trimmed(st.notes[0]) && !st.notes[0].v
            ? st.notes[0]
            : null; // the empty note a pad starts with
        if (first) {
          put(first);
          return;
        }
        var x = { id: ++max, name: mt('Note {n}', { n: max }), md: '' },
          uid = n ? newUid() : f.uid;
        put(x);
        x.uid = uid;
        if (load) touch(x);
        st.notes.push(x);
      });
      if (!st.notes.length) {
        var id =
          Math.max.apply(
            null,
            Object.keys(st.deleted || {})
              .map(Number)
              .concat([max])
          ) + 1;
        st.notes.push({ id: id, uid: newUid(), name: mt('Note {n}', { n: id }), md: '' });
      }
      tidyPad(st);
      if (both.length) V.bothKept(both, lang());
      return r;
    }
    function cur() {
      return (
        st.notes.filter(function (n) {
          return n.id === st.cur;
        })[0] || st.notes[0]
      );
    }
    function mdOf(p) {
      return p.st.notes
        .filter(trimmed)
        .map(function (n) {
          return '### ' + n.name + '\n\n' + n.md.trim();
        })
        .join('\n\n');
    }
    function allMd() {
      return mdOf(at);
    }
    // each pad writes its own notes into its own file, whichever of the two is shown (the other one was written empty, Gemini 27)
    function section(p) {
      p.doc.section({
        id: 'scratch',
        order: 2,
        title: function (l) {
          return PC.T(TEXT, 'Scratchpad', null, l);
        },
        md: function () {
          return mdOf(p);
        },
        data: function () {
          return { notes: p.st.notes.filter(trimmed) };
        },
        names: function () {
          return p.st.gone || {};
        },
        wrote: function (data) {
          data.notes.forEach(function (n) {
            p.last[uidOf(n)] = hash(n.md);
          });
        },
        merge: function (data, load, names) {
          var all = function () {
              return JSON.stringify([p.st.notes, p.st.gone]);
            },
            was = all(),
            r = mergeFile(p, data, load, names);
          if (all() !== was) {
            keep(p);
            if (p === at) {
              render();
              if (CP && CP.refresh) CP.refresh();
            }
          }
          return r;
        },
      });
      p.doc.parts.scratch = api;
    }

    // ---- the window (wide) or the Contents view (narrow)
    // the toolbar: name (aria-label), tip with a verb and the shortcut (ui-template §10.2; Gemini 40); B, I, S show whether the marked text
    // has them (aria-pressed); one Tab stop, ← → Home End go through it (APG Toolbar; Claude L10)
    var MODK = function (k) {
      return PC.combo ? PC.combo('mod', k) : '⌘ ' + k;
    };
    function html() {
      var tb = [
        ['bold', 'B', 'Bold', mt('Makes the selected text bold ({k})', { k: MODK('B') }), 1],
        ['italic', 'I', 'Italic', mt('Makes the selected text italic ({k})', { k: MODK('I') }), 1],
        ['strikeThrough', 'S', 'Strikethrough', mt('Strikes through the selected text'), 1],
        ['list', '•', 'List', mt('Turns the line into a list item, or back into text')],
        [
          'check',
          '☐',
          'To-Do',
          mt('Turns the line into a to-do with a checkbox, or back into text ({k} ticks it)', { k: MODK('↩') }),
        ],
        ['quote', '❝', 'Quote', mt('Turns the line into a quote, or back')],
      ];
      return (
        '<div class="psc-bar" title="' +
        esc(mt('Drag to move the window; double-click: back to its place')) +
        '"><h2 class="psc-h" id="' +
        uid +
        '-h">' +
        esc(mt('Scratchpad')) +
        '</h2>' +
        '<button type="button" class="psc-b pc-hit psc-x" title="' +
        esc(mt('Closes the Scratchpad (Esc)')) +
        '">' +
        PC.icon('close') +
        '<span>' +
        esc(mt('Close')) +
        '</span></button></div>' +
        '<div class="psc-tabbar"><div class="psc-tabs" role="tablist" aria-label="' +
        esc(mt('Notes of the Scratchpad')) +
        '"></div><span class="psc-tabacts"></span></div>' +
        '<div class="psc-tools" role="toolbar" aria-label="' +
        esc(mt('Formatting')) +
        '">' +
        tb
          .map(function (t, i) {
            return (
              '<button type="button" class="psc-b pc-hit psc-f" data-f="' +
              t[0] +
              '" tabindex="' +
              (i ? -1 : 0) +
              '" aria-label="' +
              esc(mt(t[2])) +
              '" title="' +
              esc(t[3]) +
              '"' +
              (t[4] ? ' aria-pressed="false"' : '') +
              '>' +
              esc(t[1]) +
              '</button>'
            );
          })
          .join('') +
        '<span class="psc-sp"></span><button type="button" class="psc-b pc-hit psc-copy" tabindex="-1" title="' +
        esc(mt('Copies every Scratchpad note as Markdown')) +
        '">' +
        esc(mt('Copy All')) +
        '</button>' +
        '<button type="button" class="psc-b pc-hit psc-dl" tabindex="-1" title="' +
        esc(mt('Saves the notes file of this page in Downloads')) +
        '">' +
        esc(mt('Download')) +
        '</button>' +
        '<button type="button" class="psc-b pc-hit psc-del" tabindex="-1" aria-label="' +
        esc(mt('Delete Note')) +
        '" title="' +
        esc(mt('Delete Note')) +
        '">' +
        TRASH +
        '</button></div>' +
        '<div class="psc-ed" id="' +
        uid +
        '-ed" contenteditable="true" role="textbox" aria-multiline="true" aria-label="' +
        esc(mt('Scratchpad')) +
        '" data-ph="' +
        esc(mt('Write here…')) +
        '" spellcheck="true"></div>' +
        '<p class="psc-where"></p>' +
        ['e', 's', 'w', 'n', 'se', 'sw', 'ne', 'nw']
          .map(function (k) {
            return '<div class="psc-rz psc-rz-' + k + '" data-e="' + k + '" aria-hidden="true"></div>';
          })
          .join('')
      );
    }
    // where the pad is kept: the folder (live), or why the folder cannot be written now, with what to do (the notes' rule, Codex 6; Gemini 6)
    function where() {
      var d = doc(),
        s = d.state(),
        n = d.folderName(),
        f = at === pads.folder,
        FC = window.FolderChoice && FolderChoice.supported();
      if (s === 'live') return esc(mt('Saved in {name}', { name: n + '/notes/' + d.fileName() }));
      if (s === 'paused')
        return (
          esc(mt('Saving to {name} paused: the browser asks again for access.', { name: n })) +
          ' <button type="button" class="psc-b pc-hit psc-resume">' +
          esc(mt('Resume Saving…')) +
          '</button>'
        );
      if (s === 'missing')
        return (
          esc(mt('The folder {name} is no longer there; the notes are kept in this browser.', { name: n })) +
          (FC
            ? ' <button type="button" class="psc-b pc-hit psc-choose">' + esc(mt('Choose Folder…')) + '</button>'
            : '')
        );
      if (s === 'failed')
        return (
          esc(
            mt('The notes file could not be written ({why}); the notes are kept in this browser.', {
              why: d.error() || '?',
            })
          ) +
          ' <button type="button" class="psc-b pc-hit psc-resume">' +
          esc(mt('Try Again')) +
          '</button>'
        );
      return (
        esc(f ? mt('Kept in this browser for every page in this folder.') : mt('Kept in this browser only.')) +
        (FC ? ' <button type="button" class="psc-b pc-hit psc-choose">' + esc(mt('Save to Folder…')) + '</button>' : '')
      );
    }
    function host() {
      return view && view.isConnected ? view : panel;
    }
    function render(keepEd) {
      // keepEd: the text being written stays as it is (the caret too); only the tabs and the place line change
      var h = host();
      if (!h || (h === panel && panel.hidden)) return;
      // the tabs (APG Tabs: only tabs in the tablist, one in the Tab order, ← → Home End go through them) and + beside them; drawn again only
      // when the notes or their names changed (a double-click on a tab then reaches the same tab), never while a name is being edited
      var tabs = h.querySelector('.psc-tabs'),
        acts = h.querySelector('.psc-tabacts'),
        edId = (h.querySelector('.psc-ed') || {}).id || '';
      var sig =
        st.notes
          .map(function (n) {
            return n.id + ':' + n.name;
          })
          .join('|') +
        '|' +
        lang();
      if (tabs._sig !== sig && !tabs.querySelector('.psc-tabin')) {
        tabs.innerHTML = '';
        tabs._sig = sig;
        st.notes.forEach(function (n) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'psc-tab pc-hit';
          b.setAttribute('role', 'tab');
          b.textContent = n.name;
          if (edId) b.setAttribute('aria-controls', edId);
          b.title = mt('Shows this note; double-click or {k} renames it', { k: PC.MAC ? '↩' : 'Enter' });
          b.dataset.id = n.id;
          tabs.appendChild(b);
        });
      }
      tabs.querySelectorAll('.psc-tab').forEach(function (b) {
        var on = +b.dataset.id === st.cur;
        b.setAttribute('aria-selected', String(on));
        b.tabIndex = on ? 0 : -1;
      });
      if (!acts.children.length) {
        var x = document.createElement('button');
        x.type = 'button';
        x.className = 'psc-b pc-hit psc-add';
        x.textContent = '+';
        x.setAttribute('aria-label', mt('New Note'));
        x.title = mt('Adds another Scratchpad note');
        acts.appendChild(x);
      }
      ed = h.querySelector('.psc-ed');
      if (!keepEd) ed.innerHTML = toHtml(cur().md, mt('Done'));
      empty();
      place();
      pressed();
    }
    // the place line alone, also when the folder's state changes by itself (paused, resumed, left): the text being written stays as it is; a button of the line that had the focus hands it on
    function place() {
      var h = host(),
        w = h && h.querySelector('.psc-where');
      if (!w || (h === panel && panel.hidden)) return;
      var t = where();
      if (w._t === t) return;
      var had = w.contains(document.activeElement);
      w.innerHTML = t;
      w._t = t;
      if (had) (w.querySelector('button') || h.querySelector('.psc-ed')).focus({ preventScroll: true });
    }
    function empty() {
      if (ed) ed.classList.toggle('psc-empty', !ed.textContent.trim() && !ed.querySelector('li'));
    } // the placeholder line (Claude L10)
    // B, I, S: pressed while the marked text has them (APG Toolbar; Gemini 18)
    function pressed() {
      var h = host();
      if (!h) return;
      ['bold', 'italic', 'strikeThrough'].forEach(function (f) {
        var b = h.querySelector('.psc-f[data-f="' + f + '"]');
        if (!b) return;
        var on = false;
        try {
          on = !!(ed && ed.contains(document.activeElement === ed ? ed : null) && document.queryCommandState(f));
        } catch (e) {}
        b.setAttribute('aria-pressed', String(on));
      });
    }
    document.addEventListener('selectionchange', function () {
      if (ed && document.activeElement === ed) pressed();
    });
    function ensure() {
      if (panel) return panel;
      panel = document.createElement('div');
      panel.className = 'psc-panel';
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('data-notes-skip', '');
      panel.hidden = true;
      panel.innerHTML = html();
      panel.setAttribute('aria-labelledby', uid + '-h'); // its heading names it (WCAG 4.1.2; Claude M6)
      document.body.appendChild(panel);
      wire(panel);
      // moving and resizing (the core's dragBox): delegated to the panel, so they still work after its content is written again (a new
      // display language; Gemini 7)
      var mv = {
        el: panel,
        minW: 280,
        minH: 240,
        move: function (b) {
          st.box = b;
          fit();
        },
        end: function () {
          save();
        },
      };
      panel.addEventListener('pointerdown', function (e) {
        var z = e.target.closest('.psc-rz');
        if (z) {
          PC.dragBox(e, z.dataset.e, z, mv);
          return;
        }
        var bar = e.target.closest('.psc-bar');
        if (bar && !e.target.closest('button')) PC.dragBox(e, 'move', bar, mv);
      });
      panel.addEventListener('dblclick', function (e) {
        if (e.target.closest('.psc-bar') && !e.target.closest('button')) {
          st.box = null;
          fit();
          save();
        }
      });
      panel.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      });
      PC.panels.add(function () {
        if (panel && !panel.hidden) close(true);
      });
      return panel;
    }
    function fit() {
      var b = st.box;
      if (!panel) return;
      if (!b) {
        panel.style.left = panel.style.top = panel.style.width = panel.style.height = '';
        return;
      }
      var W = document.documentElement.clientWidth,
        H = innerHeight;
      b.w = Math.max(280, Math.min(b.w, W - 8));
      b.h = Math.max(240, Math.min(b.h, H - 8));
      b.x = Math.max(4, Math.min(b.x, W - b.w - 4));
      b.y = Math.max(4, Math.min(b.y, H - b.h - 4));
      panel.style.left = b.x + 'px';
      panel.style.top = b.y + 'px';
      panel.style.width = b.w + 'px';
      panel.style.height = b.h + 'px';
      panel.style.right = panel.style.bottom = 'auto';
    }

    // ---- lists and checklists as in Apple Notes (the user's test, 27.12.2026; Claude H4): built here, not with execCommand (Chromium put
    // the list inside the paragraph and the Markdown lost it)
    function rangeIn() {
      var s = getSelection();
      if (!s || !s.rangeCount || !ed) return null;
      var r = s.getRangeAt(0);
      return ed.contains(r.commonAncestorContainer) || r.commonAncestorContainer === ed ? r : null;
    }
    function itemOf(n) {
      // the line the node is in: a list item, else the editor's block
      var e = n && (n.nodeType === 1 ? n : n.parentElement);
      if (!e || !ed || !ed.contains(e) || e === ed) return null;
      var li = e.closest('li');
      if (li && ed.contains(li)) return li;
      while (e.parentElement && e.parentElement !== ed) e = e.parentElement;
      return e;
    }
    function lines(r) {
      // every line the selection touches, in order
      if (!r) return [];
      var a = itemOf(
        r.startContainer === ed ? ed.childNodes[Math.min(r.startOffset, ed.childNodes.length - 1)] : r.startContainer
      );
      if (r.collapsed) return a ? [a] : [];
      var out = [];
      Array.prototype.forEach.call(ed.children, function (c) {
        if (c.tagName === 'UL' || c.tagName === 'OL')
          c.querySelectorAll(':scope > li').forEach(function (li) {
            if (r.intersectsNode(li)) out.push(li);
          });
        else if (r.intersectsNode(c)) out.push(c);
      });
      return out.length ? out : a ? [a] : [];
    }
    function kindOf(x) {
      if (x.tagName !== 'LI') return 'p';
      var l = x.parentElement;
      return l.tagName === 'OL' ? 'ol' : l.classList.contains('psc-ck') ? 'ck' : 'ul';
    }
    function textOf(x) {
      var s = '';
      x.childNodes.forEach(function (n) {
        if (!(n.nodeType === 1 && n.classList.contains('psc-box'))) s += n.textContent;
      });
      return s;
    }
    function caretOffset(x, r) {
      // characters of the line's text before the caret
      var t = document.createRange();
      t.selectNodeContents(x);
      try {
        t.setEnd(r.startContainer, r.startOffset);
      } catch (e) {
        return 0;
      }
      var f = t.cloneContents();
      f.querySelectorAll('.psc-box').forEach(function (b) {
        b.remove();
      });
      return f.textContent.length;
    }
    function placeAt(x, off) {
      // the caret at a character offset of a line's text (after its checkbox)
      var s = getSelection(),
        r = document.createRange(),
        w = document.createTreeWalker(x, NodeFilter.SHOW_TEXT, {
          acceptNode: function (t) {
            return t.parentElement.closest('.psc-box') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
          },
        }),
        t,
        left = off || 0,
        lastT = null,
        found = false;
      while ((t = w.nextNode())) {
        lastT = t;
        if (left <= t.nodeValue.length) {
          r.setStart(t, left);
          found = true;
          break;
        }
        left -= t.nodeValue.length;
      }
      if (!found) {
        var bx = x.querySelector(':scope > .psc-box');
        if (lastT) r.setStart(lastT, lastT.nodeValue.length);
        else if (bx) r.setStartAfter(bx);
        else r.setStart(x, 0);
      }
      r.collapse(true);
      s.removeAllRanges();
      s.addRange(r);
    }
    function makeLine(kind, from) {
      // a new line of a kind with the content (not the checkbox) of another
      var x = document.createElement(kind === 'p' ? 'p' : 'li');
      if (kind === 'ck') {
        x.dataset.checked = from && from.dataset && from.dataset.checked === 'true' ? 'true' : 'false';
        x.insertAdjacentHTML('beforeend', boxHtml(x.dataset.checked === 'true', mt('Done')));
      }
      if (from)
        Array.prototype.slice.call(from.childNodes).forEach(function (n) {
          if (!(n.nodeType === 1 && n.classList.contains('psc-box'))) x.appendChild(n);
        });
      if (!textOf(x) && !x.querySelector('br')) x.appendChild(document.createElement('br'));
      return x;
    }
    function newList(kind) {
      var l = document.createElement(kind === 'ol' ? 'ol' : 'ul');
      if (kind === 'ck') l.className = 'psc-ck';
      return l;
    }
    // a line becomes another kind: a list item leaves its list there (the list splits around it), a text line goes into a list
    function convert(x, kind) {
      var k = kindOf(x);
      if (k === kind) return x;
      var nx = makeLine(kind, x),
        holder = kind === 'p' ? nx : newList(kind);
      if (holder !== nx) holder.appendChild(nx);
      if (x.tagName === 'LI') {
        var list = x.parentElement,
          rest = [],
          n = x.nextElementSibling;
        while (n) {
          rest.push(n);
          n = n.nextElementSibling;
        }
        list.after(holder);
        if (rest.length) {
          var tail = newList(kindOf(x));
          rest.forEach(function (r) {
            tail.appendChild(r);
          });
          holder.after(tail);
        }
        x.remove();
        if (!list.children.length) list.remove();
      } else x.replaceWith(holder);
      return nx;
    }
    function tidy() {
      // neighbour lists of one kind join; every checklist item has its checkbox, nothing else has one
      if (!ed) return;
      var c = ed.firstElementChild;
      while (c) {
        var nx = c.nextElementSibling;
        if (
          nx &&
          (c.tagName === 'UL' || c.tagName === 'OL') &&
          nx.tagName === c.tagName &&
          c.classList.contains('psc-ck') === nx.classList.contains('psc-ck')
        ) {
          while (nx.firstChild) c.appendChild(nx.firstChild);
          nx.remove();
          continue;
        }
        c = nx;
      }
      ed.querySelectorAll('ul.psc-ck > li').forEach(function (li) {
        li.querySelectorAll('.psc-box').forEach(function (b) {
          if (b !== li.firstChild) b.remove();
        });
        var b = li.firstChild;
        if (!(b && b.nodeType === 1 && b.classList.contains('psc-box'))) {
          li.insertAdjacentHTML('afterbegin', boxHtml(li.dataset.checked === 'true', mt('Done')));
          b = li.firstChild;
        }
        if (!li.dataset.checked) li.dataset.checked = 'false';
        b.setAttribute('aria-checked', li.dataset.checked);
      });
      ed.querySelectorAll('.psc-box').forEach(function (b) {
        if (!b.parentElement.matches('ul.psc-ck > li')) b.remove();
      });
    }
    // List: a bullet line back to text, anything else to bullets (a checklist line becomes a bullet); To-Do: a checklist line back to text,
    // anything else to a checklist item. The caret stays at its place in the text
    function listButton(kind) {
      var r = rangeIn();
      if (!r) {
        ed.focus();
        r = rangeIn();
      }
      var ls = lines(r);
      if (!ls.length) return;
      var all = ls.every(function (x) {
          return kindOf(x) === kind;
        }),
        to = all ? 'p' : kind;
      var off = r ? caretOffset(ls[0], r) : 0,
        first = null;
      ls.forEach(function (x) {
        var y = convert(x, to);
        if (!first) first = y;
      });
      tidy();
      if (first) placeAt(first, off);
    }
    function toggleCheck(li) {
      li.dataset.checked = li.dataset.checked === 'true' ? 'false' : 'true';
      var b = li.querySelector(':scope > .psc-box');
      if (b) b.setAttribute('aria-checked', li.dataset.checked);
    }
    // a quote goes on as a list does (ÖNERİ-526 h): Enter in a quote line with text starts the next quote line; Enter on an empty quote
    // line, or ⌫ at the start of one, leaves the quote (a paragraph)
    function unquote(x) {
      var p = document.createElement('p');
      while (x.firstChild) p.appendChild(x.firstChild);
      if (!p.textContent && !p.querySelector('br')) p.appendChild(document.createElement('br'));
      x.replaceWith(p);
      return p;
    }
    function quoteKey(e, x, r) {
      var plain = !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && !e.isComposing;
      if (e.key === 'Enter' && plain) {
        e.preventDefault();
        if (!r.collapsed) {
          r.deleteContents();
          r = rangeIn();
        }
        if (!x.textContent.trim()) {
          var p = unquote(x);
          placeAt(p, 0);
          input();
          return;
        }
        var after = document.createRange();
        after.setStart(r.startContainer, r.startOffset);
        after.setEnd(x, x.childNodes.length);
        var nq = document.createElement('blockquote');
        nq.appendChild(after.extractContents());
        if (!nq.textContent) nq.innerHTML = '<br>';
        if (!x.textContent && !x.querySelector('br')) x.appendChild(document.createElement('br'));
        x.after(nq);
        placeAt(nq, 0);
        input();
        return;
      }
      if (e.key === 'Backspace' && plain && r.collapsed && !x.textContent.trim() && caretOffset(x, r) === 0) {
        e.preventDefault();
        var q = unquote(x);
        placeAt(q, 0);
        input();
      }
    }
    function onKey(e) {
      if (!ed || e.target !== ed) return;
      var r = rangeIn();
      if (!r) return;
      var x = itemOf(
        r.startContainer === ed ? ed.childNodes[Math.min(r.startOffset, ed.childNodes.length - 1)] : r.startContainer
      );
      if (x && x.tagName === 'BLOCKQUOTE') {
        quoteKey(e, x, r);
        return;
      }
      if (!x || x.tagName !== 'LI') return;
      if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && !e.isComposing) {
        e.preventDefault();
        if (!r.collapsed) {
          r.deleteContents();
          r = rangeIn();
        }
        if (!textOf(x).trim()) {
          var p = convert(x, 'p');
          tidy();
          placeAt(p, 0);
          input();
          return;
        } // Enter on an empty item ends the list
        var after = document.createRange();
        after.setStart(r.startContainer, r.startOffset);
        after.setEnd(x, x.childNodes.length);
        var frag = after.extractContents();
        frag.querySelectorAll &&
          frag.querySelectorAll('.psc-box').forEach(function (b) {
            b.remove();
          });
        var nl = document.createElement('li');
        if (kindOf(x) === 'ck') {
          nl.dataset.checked = 'false';
          nl.insertAdjacentHTML('beforeend', boxHtml(false, mt('Done')));
        }
        nl.appendChild(frag);
        if (!textOf(nl)) nl.appendChild(document.createElement('br'));
        if (!textOf(x) && !x.querySelector('br')) x.appendChild(document.createElement('br'));
        x.after(nl);
        tidy();
        placeAt(nl, 0);
        input();
        return;
      }
      if (e.key === 'Backspace' && r.collapsed && !e.metaKey && !e.altKey && caretOffset(x, r) === 0) {
        // at an item's start: the bullet or checkbox goes
        e.preventDefault();
        var q = convert(x, 'p');
        tidy();
        placeAt(q, 0);
        input();
      }
    }

    function wire(h) {
      h.addEventListener('mousedown', function (e) {
        if (e.target.closest('.psc-box')) e.preventDefault();
      }); // the caret stays where it was
      h.addEventListener('click', function (e) {
        var bx = e.target.closest('.psc-box');
        if (bx) {
          var li = bx.closest('li');
          if (li) {
            toggleCheck(li);
            input();
          }
          return;
        }
        var b = e.target.closest('button');
        if (!b) return;
        if (b.classList.contains('psc-x')) close();
        else if (b.classList.contains('psc-resume')) doc().resume().then(render);
        else if (b.classList.contains('psc-tab')) {
          if (+b.dataset.id !== st.cur) {
            st.cur = +b.dataset.id;
            save();
            render();
          }
        } else if (b.classList.contains('psc-add')) {
          var id = nextId();
          st.notes.push({ id: id, uid: newUid(), name: mt('Note {n}', { n: id }), md: '' });
          st.cur = id;
          save();
          render();
          ed.focus();
        } else if (b.classList.contains('psc-del')) delNote();
        else if (b.classList.contains('psc-f')) format(b.dataset.f);
        else if (b.classList.contains('psc-copy')) copyAll();
        else if (b.classList.contains('psc-dl')) download();
        else if (b.classList.contains('psc-choose')) doc().choose().then(render);
      });
      h.addEventListener('dblclick', function (e) {
        var b = e.target.closest('.psc-tab');
        if (b) rename(b);
      }); // the name edited where it is (Finder; ÖNERİ-529)
      h.addEventListener('keydown', function (e) {
        var t = e.target;
        if (t.getAttribute && t.getAttribute('role') === 'tab') {
          // ← → Home End through the tabs, each shown as it gets the focus; Return renames (Finder)
          if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
            e.preventDefault();
            rename(t);
            return;
          }
          var all = Array.prototype.slice.call(h.querySelectorAll('.psc-tabs [role=tab]')),
            i = all.indexOf(t),
            d = { ArrowLeft: -1, ArrowRight: 1, Home: -99, End: 99 }[e.key];
          if (d == null || i < 0) return;
          e.preventDefault();
          var nb = all[d === -99 ? 0 : d === 99 ? all.length - 1 : (i + d + all.length) % all.length];
          st.cur = +nb.dataset.id;
          save();
          render();
          var f = h.querySelector('.psc-tabs [role=tab][data-id="' + nb.dataset.id + '"]');
          if (f) f.focus();
          return;
        }
        if (t.closest && t.closest('.psc-tools')) {
          // the toolbar: one Tab stop, ← → Home End (APG Toolbar; Claude L10)
          var bs = Array.prototype.slice.call(t.closest('.psc-tools').querySelectorAll('button')),
            j = bs.indexOf(t),
            dd = { ArrowLeft: -1, ArrowRight: 1, Home: -99, End: 99 }[e.key];
          if (dd == null || j < 0) return;
          e.preventDefault();
          var to = bs[dd === -99 ? 0 : dd === 99 ? bs.length - 1 : (j + dd + bs.length) % bs.length];
          bs.forEach(function (x) {
            x.tabIndex = x === to ? 0 : -1;
          });
          to.focus();
          return;
        }
        // ⌘ Enter (Ctrl+Enter) ticks the to-do the caret is in: the checkbox by keyboard (WCAG 2.1.1; Gemini 18)
        if (t.classList && t.classList.contains('psc-ed') && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          var li = caretLi();
          if (li) {
            e.preventDefault();
            toggleCheck(li);
            input();
          }
          return;
        }
        onKey(e);
      });
      h.addEventListener('input', function (e) {
        if (e.target.classList.contains('psc-ed')) {
          tidy();
          input();
        }
      });
      h.addEventListener('keyup', function (e) {
        if (
          e.target.classList &&
          e.target.classList.contains('psc-ed') &&
          /^(Arrow(Down|Right)|PageDown|End)$/.test(e.key)
        )
          keepCaret();
      });
    }
    function input() {
      change(cur(), toMd(ed));
      empty();
      save();
      requestAnimationFrame(keepCaret);
    }
    // while typing, about three lines stay below the caret: the text goes up before the caret reaches the window's bottom (Pages, VS
    // Code; ÖNERİ-526 g). The text's own scroll box, else the panel or page around it
    function scroller() {
      for (var e = ed; e && e !== document.body; e = e.parentElement) {
        var o = getComputedStyle(e).overflowY;
        if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight + 1) return e;
      }
      return document.scrollingElement || document.documentElement;
    }
    function keepCaret() {
      var sel = getSelection();
      if (!ed || document.activeElement !== ed || !sel.rangeCount) return;
      var r = sel.getRangeAt(0).cloneRange();
      r.collapse(false);
      var b = r.getClientRects()[0];
      if (!b || !b.height) {
        var el =
          r.startContainer.nodeType === 1
            ? r.startContainer.childNodes[r.startOffset] || r.startContainer
            : r.startContainer.parentElement;
        if (el.nodeType !== 1) el = el.parentElement;
        b = el && el.getBoundingClientRect();
      }
      if (!b) return;
      var sc = scroller(),
        lh = parseFloat(getComputedStyle(ed).lineHeight) || 22,
        page = sc === document.scrollingElement || sc === document.documentElement;
      var bottom = page ? innerHeight : sc.getBoundingClientRect().bottom,
        over = b.bottom + 3 * lh - bottom;
      if (over > 0) {
        if (page) window.scrollBy(0, over);
        else sc.scrollTop += over;
      }
    }
    function caretLi() {
      var s = getSelection(),
        n = s && s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement),
        li = n && n.closest('ul.psc-ck > li');
      return li && ed && ed.contains(li) ? li : null;
    }
    // a tab's name edited where it is (Finder, Safari's tab groups; ÖNERİ-529): double-click or Return on the tab; Return or a click
    // elsewhere keeps the name, Esc keeps the old one; the focus back on the tab
    function rename(tab) {
      var h = host();
      tab = tab || (h && h.querySelector('.psc-tabs [aria-selected="true"]'));
      if (!tab || tab.hidden) return;
      var n = st.notes.filter(function (x) {
        return x.id === +tab.dataset.id;
      })[0];
      if (!n) return;
      if (st.cur !== n.id) {
        st.cur = n.id;
        save();
        render();
        tab = host().querySelector('.psc-tabs [data-id="' + n.id + '"]');
        if (!tab) return;
      }
      var inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'psc-tabin';
      inp.value = n.name;
      inp.size = Math.max(8, n.name.length + 2);
      inp.setAttribute('aria-label', mt('Name of the note'));
      inp.autocomplete = 'off';
      inp.spellcheck = false;
      tab.hidden = true;
      tab.after(inp);
      inp.focus();
      inp.select();
      var over = false,
        end = function (keep) {
          if (over) return;
          over = true;
          var nm = inp.value.trim();
          if (keep && nm && nm !== n.name) {
            if (!n.v && n.md) n.was = hash(n.md);
            n.name = nm;
            touch(n);
            save();
          }
          var back =
            document.activeElement === inp || !document.activeElement || document.activeElement === document.body;
          inp.remove();
          tab.hidden = false;
          render(true);
          if (back) {
            var f = host();
            f = f && f.querySelector('.psc-tabs [data-id="' + n.id + '"]');
            if (f) f.focus();
          }
        };
      inp.addEventListener('keydown', function (e) {
        e.stopPropagation(); // the pad's Esc and the tabs' keys are not this field's
        if (e.key === 'Enter') {
          e.preventDefault();
          end(true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          end(false);
        }
      });
      inp.addEventListener('blur', function () {
        end(true);
      });
    }
    function nextId() {
      var ids = st.notes
        .map(function (n) {
          return n.id;
        })
        .concat(Object.keys(st.deleted || {}).map(Number))
        .concat([0]);
      return Math.max.apply(null, ids) + 1;
    }
    // 🗑 Delete Note (ÖNERİ-530): the open note goes at once, Undo brings it back (ui-template §10.11); the last note leaves an empty one
    function delNote() {
      var n = cur(),
        pad = shown(),
        at = st.notes.indexOf(n),
        added = null;
      if (!n) return;
      if (ed && host() && host().contains(ed)) change(n, toMd(ed));
      st.deleted = st.deleted || {};
      st.deleted[n.id] = Date.now();
      st.gone = st.gone || {};
      if (!n.v) n.was = hash(n.md);
      touch(n);
      st.gone[uidOf(n)] = { at: Date.now(), v: n.v, h: pad.last[uidOf(n)] || hash(n.md), w: n.was };
      st.notes.splice(at, 1);
      if (!st.notes.length) {
        added = { id: nextId(), uid: newUid(), name: '', md: '' };
        added.name = mt('Note {n}', { n: added.id });
        st.notes.push(added);
      }
      st.cur = st.notes[Math.min(at, st.notes.length - 1)].id;
      save();
      render();
      var f = host();
      f = f && f.querySelector('.psc-tabs [aria-selected="true"]');
      if (f) f.focus();
      PC.notify(mt('Note deleted'), {
        lang: lang(),
        undo: function () {
          delete (st.deleted || {})[n.id];
          delete (st.gone || {})[uidOf(n)];
          touch(n);
          if (added && !added.md.trim()) {
            st.notes = st.notes.filter(function (x) {
              return x !== added;
            });
            (st.deleted = st.deleted || {})[added.id] = Date.now();
          }
          st.notes.splice(Math.min(at, st.notes.length), 0, n);
          st.cur = n.id;
          save();
          render();
          var g = host();
          g = g && g.querySelector('.psc-tabs [aria-selected="true"]');
          if (g) g.focus(); // the focus on the tab brought back (the review's L9)
        },
      });
    }
    function format(f) {
      ed.focus();
      if (f === 'list') listButton('ul');
      else if (f === 'check') listButton('ck');
      else if (f === 'quote') {
        // a quote again: back to a paragraph (Gemini 18)
        var sq = getSelection(),
          qn = sq.anchorNode && (sq.anchorNode.nodeType === 1 ? sq.anchorNode : sq.anchorNode.parentElement),
          bq = qn && qn.closest('blockquote');
        var li = qn && qn.closest('li');
        if (li && ed.contains(li)) {
          var off = caretOffset(li, rangeIn()),
            p = convert(li, 'p');
          tidy();
          placeAt(p, off);
        }
        document.execCommand('formatBlock', false, bq && ed.contains(bq) ? 'p' : 'blockquote');
      } else document.execCommand(f);
      input();
      pressed();
    }
    function copyAll() {
      PC.copy(allMd()).then(function (good) {
        if (ed && host() && !host().hidden) ed.focus();
        PC.notify(good ? mt('Copied') : mt('Could not copy: select the text and copy it.'), { lang: lang() });
      });
    }
    function download() {
      var d = doc();
      PC.download(d.fileName(), d.markdown());
    }
    function narrow() {
      return innerWidth < NARROW && CP && CP.show;
    }
    function open() {
      back = document.activeElement;
      if (narrow()) {
        CP.show('scratch');
        return api;
      }
      ensure();
      PC.panels.closeOthers(null);
      panel.hidden = false;
      panel.setAttribute('lang', lang());
      fit();
      render();
      if (ed) ed.focus();
      if (cfg.onOpen) cfg.onOpen(true);
      return api;
    }
    function close(quiet) {
      if (panel && !panel.hidden) {
        if (ed && panel.contains(ed)) input();
        panel.hidden = true;
      }
      if (!quiet && back && back.isConnected && back.focus) back.focus();
      return api;
    }
    // marked text with its place, at the end of the open note (⇧ S, ▾ Add to Scratchpad): the pad opens there, the caret on a new empty
    // line below the quote, ready for the reader's own words (the user's tests, 27.12.2026, 28.12.2026: ÖNERİ-526 e)
    function addQuote(q, place) {
      var n = cur();
      change(
        n,
        n.md.replace(/\s*$/, '') +
          (n.md.trim() ? '\n\n' : '') +
          '> ' +
          q.replace(/\n/g, '\n> ') +
          (place ? '\n> — ' + place : '') +
          '\n'
      );
      save();
      if (!api.isOpen()) open();
      else render();
      var h = host(),
        e2 = h && h.querySelector('.psc-ed');
      if (e2) {
        ed = e2;
        var qs = e2.querySelectorAll('blockquote'),
          last = qs[qs.length - 1] || e2.lastElementChild;
        if (!last) return api;
        var nx = last.nextElementSibling;
        if (!(nx && nx.tagName === 'P' && !nx.textContent.trim())) {
          nx = document.createElement('p');
          nx.appendChild(document.createElement('br'));
          last.after(nx);
        }
        e2.focus();
        placeAt(nx, 0);
        nx.scrollIntoView({ block: 'nearest' });
        keepCaret();
      }
      return api;
    }

    // ---- the other modules: the scope setting, the Contents view and row, the host's button, Clear This File's Browser Data…
    if (SP && SP.on)
      SP.on('scratchScope', function () {
        at = pads[scope()];
        st = at.st;
        render();
        at.doc.restore().then(function () {
          render(writing());
        });
      });
    // the dialog of Clear This File's Browser Data… names the pad's notes (Claude H2)
    if (SP && SP.pageData)
      SP.pageData({
        keys: function () {
          return [PK, PK + '.unreadable'];
        },
        label: function () {
          var n = 0;
          try {
            var o = JSON.parse(localStorage.getItem(PK) || 'null');
            n =
              o && o.notes
                ? o.notes.filter(function (x) {
                    return String(x.md || '').trim();
                  }).length
                : 0;
          } catch (e) {}
          return n === 1 ? mt('1 Scratchpad note') : mt('{n} Scratchpad notes', { n: n });
        },
      });
    if (CP && CP.addView) {
      CP.addView({
        id: 'scratch',
        title: function () {
          return mt('Scratchpad');
        },
        render: function (el) {
          view = el;
          el.classList.add('psc-view');
          el.setAttribute('lang', lang());
          el.innerHTML = html();
          el.querySelector('.psc-bar').remove();
          el.querySelector('.psc-ed').id = uid + '-ved';
          el.querySelectorAll('.psc-rz').forEach(function (z) {
            z.remove();
          });
          if (!el._psc) {
            el._psc = 1;
            wire(el);
          }
          render();
        },
      });
      CP.add({
        id: 'psc-scratch',
        title: function () {
          return mt('Scratchpad');
        },
        count: function () {
          return st.notes.filter(function (n) {
            return n.md.trim();
          }).length;
        },
        order: 51,
        onSelect: function () {
          if (narrow()) CP.show('scratch');
          else {
            CP.close();
            open();
          }
        },
      });
    }
    var hb = typeof cfg.button === 'string' ? document.querySelector(cfg.button) : cfg.button;
    var hbOwn = false;
    if (hb) {
      if (!hb.textContent.trim()) {
        hb.textContent = mt('Scratchpad');
        hbOwn = true;
      }
      hb.title = mt('Opens the Scratchpad');
      hb.addEventListener('click', function () {
        if (panel && !panel.hidden) close();
        else open();
      });
    }
    PC.onLang(function () {
      if (hb) {
        hb.title = mt('Opens the Scratchpad');
        if (hbOwn) hb.textContent = mt('Scratchpad');
      } // the host's button follows too (Gemini 7)
      if (panel) {
        var o = !panel.hidden;
        panel.innerHTML = html();
        if (o) render();
      }
    });
    addEventListener('resize', function () {
      if (panel && !panel.hidden && st.box) fit();
    });
    // another open page changed the pad: merged at once (the record's merge); the note being written here takes the other's text when the focus
    // leaves it (Claude H3)
    document.addEventListener('focusout', function (e) {
      if (!at.held || e.target !== ed) return;
      setTimeout(function () {
        if (document.activeElement === ed) return;
        if (ed) change(cur(), toMd(ed));
        save();
        render();
      }, 0);
    });
    // ⇧ S (named scratchpad; the user's decision 28.12.2026): the marked text with its place into the pad (here, so the key is listed only
    // on a page that has the pad; Gemini 26); without marked text it only opens the pad (a shortcut to it), adding nothing
    PC.keys.add(
      'S',
      function () {
        var sel = getSelection(),
          r = sel && sel.rangeCount && !sel.isCollapsed && String(sel).trim() ? sel.getRangeAt(0) : null;
        if (!r) {
          if (!api.isOpen()) open();
          else if (ed) ed.focus();
          return;
        }
        if (pageDoc.parts.toScratch) {
          pageDoc.parts.toScratch(r);
          return;
        }
        var q = PC.readText(r, { flat: true }).slice(0, 600);
        if (q.length < 2) return;
        try {
          sel.removeAllRanges();
        } catch (e) {}
        addQuote(q, '');
      },
      {
        id: 'scratchpad',
        label: function () {
          return mt('Add the marked text to the Scratchpad, or open it');
        },
        owner: 'notlar-modulu',
      }
    );
    // Clear This File's Browser Data… (the page core's 'clear' event): the pad of this page starts empty in memory too, without saving
    if (PC.onClear)
      PC.onClear(function (info) {
        [pads.page, pads.folder].forEach(function (p) {
          if (!info.keys || info.keys.indexOf(p.rec.key) >= 0) empty1(p, false);
        });
        if ((panel && !panel.hidden) || (view && view.isConnected)) render();
        if (CP && CP.refresh) CP.refresh();
      });

    var api = {
      open: open,
      close: close,
      toggle: function () {
        return panel && !panel.hidden ? close() : open();
      },
      isOpen: function () {
        return (
          !!(panel && !panel.hidden) ||
          !!(view && view.isConnected && CP && CP.state && CP.state() && CP.view && CP.view() === 'scratch')
        );
      },
      addQuote: addQuote,
      notes: function () {
        return st.notes.slice();
      },
      markdown: allMd,
      scope: function () {
        return at === pads.folder ? 'folder' : 'page';
      },
      toHtml: function (md) {
        return toHtml(md, mt('Done'));
      },
      toMd: toMd,
      element: function () {
        return ensure();
      },
      editor: function () {
        return ed;
      },
      text: mt,
      version: VERSION,
    };
    section(pads.page);
    section(pads.folder);
    [pads.page, pads.folder].forEach(function (p) {
      p.doc.onState(function () {
        if (p === at) place();
      });
    });
    doc().restore().then(render); // a folder chosen before: its notes file is read and merged
    return api;
  }
  return { create: create, toHtml: toHtml, toMd: toMd, version: VERSION };
})();
