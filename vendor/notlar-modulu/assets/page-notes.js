// page-notes.js - notes at places of a single-file page (notlar-modulu skill). The reader selects a place and chooses "→ Notes" (a
// button beside the selection, S, or a row of the AI bridge's selection bar), or the "+" beside a paragraph: a note is kept with the
// place, the quote, a little text around it and the date. A sticky-note icon in the note's colour (yellow unless the reader chose
// another) with the note's number shows it at the height of its line in the space right of the text (ÖNERİ-531); a click opens the
// note, ⌥ over it shows its first lines (ÖNERİ-528 B); the reader may put the icon anywhere on the page (dragged, or ⌥ + arrow keys),
// its place is kept relative to the element it was put on. The note window, a floating panel that
// stays where it is while the page scrolls under it, opens beside its paragraph (in the right margin, like comments in Word or Google
// Docs; without room, under the paragraph), moves by its title bar, resizes from every edge, and keeps what is typed as it is typed.
// In the interface the place notes are "Sticky Notes" (tr Yapışkan Not, de Haftnotiz) and the scratch pad "Scratchpad" (tr Not Defteri,
// de Notizblock; ÖNERİ-518 A, 519 A). The note window works without the mouse: ⌘ ↩ or Esc is Done, Tab to its buttons, then ⌫ / Delete,
// G, P, 1–6 (ÖNERİ-524, 525; each key named noteWindow.…). The Notes list (a part of the page, and a view of the Contents panel) goes to each place; notes are edited, deleted with Undo,
// loaded from a notes file. Kept in the browser (two open copies of the page merge their notes) and, with a folder, in the page's notes
// file (NotesDoc). A note finds its place again by its anchor, else by its quote and the text around it; a note whose place is gone is
// listed under "Place not found" and is never lost. The page's text is never changed. The texts, notices, single keys and one panel at
// a time are the page core's (sayfa-cekirdegi). One global: PageNotes; needs PageCore and NotesDoc (head() brings both). No network.
var PageNotes = (function () {
  'use strict';
  var VERSION = '2.16.0';
  var PC = window.PageCore,
    TEXT = NotesDoc.TEXT;
  // the sticky note of note apps: a square with a folded corner and lines; the same picture in light and dark. The note colours (Apple
  // Notes, Acrobat's note colours): [fill, fold, outline]; the outline keeps 3:1 on every light page, the fill on every dark one (the
  // 16 themes; measured in tests/test_page_notes.mjs)
  var COLORS = {
    yellow: ['#ffd43b', '#f2b705', '#7a5900'],
    green: ['#8ce99a', '#51cf66', '#2b6a33'],
    blue: ['#a5d8ff', '#74c0fc', '#1c5d99'],
    pink: ['#fcc2d7', '#f783ac', '#a61e4d'],
    purple: ['#d0bfff', '#b197fc', '#5f3dc4'],
    orange: ['#ffc078', '#ff922b', '#9c4500'],
  };
  var COLOR_IDS = ['yellow', 'green', 'blue', 'pink', 'purple', 'orange'],
    COLOR_NAMES = { yellow: 'Yellow', green: 'Green', blue: 'Blue', pink: 'Pink', purple: 'Purple', orange: 'Orange' };
  function noteIcon(c) {
    var k = COLORS[c] || COLORS.yellow;
    return (
      '<svg class="pnt-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">' +
      '<path d="M2.5 2.5h11v7.2l-3.8 3.8H2.5z" fill="' +
      k[0] +
      '" stroke="' +
      k[2] +
      '" stroke-width="1" stroke-linejoin="round"/>' +
      '<path d="M13.5 9.7h-3.8v3.8" fill="' +
      k[1] +
      '" stroke="' +
      k[2] +
      '" stroke-width="1" stroke-linejoin="round"/>' +
      '<path d="M4.8 5.5h6.4M4.8 7.8h4.6" stroke="' +
      k[2] +
      '" stroke-width="1.1" stroke-linecap="round"/></svg>'
    );
  }
  var ICONS = {
    close: '<path d="M4 4l8 8M12 4l-8 8"/>',
    edit: '<path d="M10.4 2.6l3 3-7.9 7.9H2.5v-3z"/>',
    go: '<path d="M3 8h9M8.5 4.5L12 8l-3.5 3.5"/>',
    down: '<path d="M4 6l4 4 4-4"/>',
    plus: '<path d="M8 3.5v9M3.5 8h9"/>',
    swap: '<path d="M3 5.5h9l-2.5-2.5M13 10.5H4l2.5 2.5"/>',
    trash: NotesDoc.TRASH,
    reset: '<path d="M3.6 8.6a4.5 4.5 0 1 0 1.3-3.8"/><path d="M4.6 2.4v2.6h2.6"/>',
  };
  function icon(n, c) {
    return n === 'note'
      ? noteIcon(c)
      : '<svg class="pnt-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
          (ICONS[n] || '') +
          '</svg>';
  }
  var esc = PC.esc;
  var WS = /\s/;
  var HL = !!(window.CSS && CSS.highlights && window.Highlight);
  var BLOCK = 'p, li, h2, h3, h4, h5, h6, dd, dt, td, th, blockquote, figcaption, pre';
  var reduce = function () {
    return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  };
  var coarse = function () {
    return !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
  };

  function create(cfg) {
    cfg = cfg || {};
    var root = document.documentElement,
      P = cfg.key || 'notes',
      PAGE = cfg.page || PC.pagePath();
    if (!cfg.page) PC.carryPageKeys(P); // keys of the older path form (not NFC) carried over once (Claude L18)
    var SP = cfg.settings || null,
      CP = cfg.contents || null,
      PR = cfg.print || null,
      AI = cfg.ai || null;
    var KEY = P + '@' + PAGE + '.notes',
      WINK = P + '.noteWindow';
    var doc = NotesDoc.of({
      key: P,
      page: PAGE,
      title: cfg.title,
      fileName: cfg.fileName,
      folder: cfg.folder,
      ai: AI,
      lang: cfg.lang,
    });
    var store = cfg.store || {
      get: function (k) {
        try {
          return localStorage.getItem(k);
        } catch (e) {
          return null;
        }
      },
      set: function (k, v) {
        try {
          localStorage.setItem(k, v);
          return true;
        } catch (e) {
          return false;
        }
      },
      remove: function (k) {
        try {
          localStorage.removeItem(k);
          return true;
        } catch (e) {
          return false;
        }
      },
    };
    var mt = PC.texts(TEXT, cfg),
      lang = mt.lang;
    var clearing = false,
      notes = [],
      ranges = {},
      layer = null,
      fly = null,
      plus = null,
      dlg = null,
      lists = [];
    var OWNSKIP = '[data-notes-skip], .pnt-layer, .pnt-list, .psc-panel' + (cfg.skip ? ', ' + cfg.skip : ''),
      SKIP = PC.FURNITURE + ', ' + OWNSKIP; // the page's furniture is the core's list
    function scopeEl() {
      return (
        (typeof cfg.scope === 'string' ? document.querySelector(cfg.scope) : cfg.scope) ||
        document.querySelector('main') ||
        document.body
      );
    }
    function dateStr(t) {
      try {
        return new Date(t).toLocaleString(lang(), { dateStyle: 'medium', timeStyle: 'short' });
      } catch (e) {
        return new Date(t).toISOString();
      }
    }

    // ---- a note's version (NotesDoc.version): v says which browser changed its text last and when, h is the hash of that text (another one:
    // a page of an earlier version or a person changed the text and not the version, counted as the browser "~"); the colour and the icon's
    // place go by the time (updated). gone: the deleted notes {id: {at, v, h, w}}, old: only its time is known, draft: it never had a text;
    // seen: the texts the browser's storage last had (for two open copies); last: the hashes of the texts the notes file last had
    var V = NotesDoc.version,
      hash = NotesDoc.hash,
      ME = V.who(P),
      gone = {},
      seen = {},
      last = {};
    function textOf(n) {
      return String(n.text || '');
    }
    function stamp(n) {
      return Math.max(Date.now(), (n.updated || 0) + 1);
    } // later than the change before, also when the other browser's clock is ahead
    function setText(n, t) {
      if (!n.v) n.was = hash(textOf(n));
      n.text = t;
      V.touch(n, ME);
      n.h = hash(t);
      n.updated = stamp(n);
    }
    function bury(n, draft) {
      if (!n.v) n.was = hash(textOf(n));
      V.touch(n, ME);
      gone[n.id] = { at: Date.now(), v: n.v, h: last[n.id] || hash(textOf(n)), w: n.was };
      if (draft) gone[n.id].draft = true;
    }
    function kind(n) {
      return { v: n.v, was: n.was, h: hash(textOf(n)), at: n.updated || 0 };
    }
    function byTime(m, v) {
      if (!m.v && v && v['~'] != null) {
        m.v = { '~': m.updated || 0 };
        m.h = hash(textOf(m));
      }
    } // a note of an earlier version this page met before
    function setSeen() {
      seen = {};
      notes.forEach(function (n) {
        seen[n.id] = textOf(n);
      });
    }
    function storedNames(o) {
      var g = Array.isArray(o) ? {} : V.names(o.deleted, o.gone),
        was = (!Array.isArray(o) && o.gone) || {};
      Object.keys(g).forEach(function (id) {
        if (!was[id] || was[id].old) g[id].old = true;
        else if (was[id].draft) g[id].draft = true;
      });
      return g;
    }

    // ---- in the browser: {v: 2, notes, deleted: {id: time}, gone} (an array of version 1 is read too), kept by the page core's record: another open
    // copy's change is merged before a write, a full storage is said once with the notes to download (Codex 1), stored text that cannot be
    // read is kept aside, not overwritten
    // a stored value without its broken notes (null, no quoted text): the sound ones stay
    function mend(o, lost) {
      var a = (Array.isArray(o) ? o : o.notes).filter(function (n) {
        if (n && (typeof n.quote === 'string' || typeof n.quote === 'number') && sane(n)) return true;
        lost();
        return false;
      });
      if (Array.isArray(o)) return a;
      o.notes = a;
      if (o.deleted != null && (typeof o.deleted !== 'object' || Array.isArray(o.deleted))) delete o.deleted;
      if (o.gone != null && (typeof o.gone !== 'object' || Array.isArray(o.gone))) delete o.gone;
      return o;
    }
    // a note from outside (the storage, a file) in the form the page works with: its id goes into the page's HTML and selectors (Gemini 46)
    function sane(n) {
      if (!n || typeof n !== 'object') return null;
      ['quote', 'find', 'text', 'place', 'before', 'after', 'anchor'].forEach(function (k) {
        if (n[k] != null && typeof n[k] !== 'string') n[k] = String(n[k]);
      });
      ['offset', 'created', 'updated'].forEach(function (k) {
        if (n[k] != null && typeof n[k] !== 'number') n[k] = +n[k] || 0;
      });
      if (!/^[\w-]{1,64}$/.test(n.id)) n.id = 'n-' + NotesDoc.hash(n.id || n.quote + n.text); // the same note gets the same id each time
      if (n.color && !Object.prototype.hasOwnProperty.call(COLORS, n.color)) delete n.color;
      if (n.icon && typeof n.icon !== 'object') delete n.icon;
      ['was', 'h'].forEach(function (k) {
        if (n[k] != null && typeof n[k] !== 'string') delete n[k];
      });
      if (n.v != null) {
        if (typeof n.v === 'object' && !Array.isArray(n.v)) n.v = V.join(n.v);
        else delete n.v;
      }
      if (n.v && n.h !== hash(textOf(n))) {
        n.v['~'] = Math.max(n.updated || 0, (n.v['~'] || 0) + 1);
        n.h = hash(textOf(n));
      }
      return n;
    }
    var rec = PC.record(KEY, {
      store: store,
      page: true,
      valid: function (o) {
        return typeof o === 'object' && (Array.isArray(o) || Array.isArray(o.notes));
      },
      mend: mend,
      unreadable: function () {
        setTimeout(function () {
          PC.notify(mt('Some sticky notes stored in this browser could not be read; they were kept aside.'), {
            stay: true,
            lang: lang(),
          });
        }, 0);
      },
      value: function () {
        var t = {};
        Object.keys(gone).forEach(function (id) {
          t[id] = gone[id].at;
        });
        return notes.length || Object.keys(gone).length ? { v: 2, notes: notes, deleted: t, gone: gone } : null;
      },
      merge: function (o) {
        mergeIn(Array.isArray(o) ? o : o.notes, storedNames(o), 'tab');
      },
      clear: function (was) {
        var w = {};
        (Array.isArray(was) ? was : (was && was.notes) || []).forEach(function (n) {
          w[n.id] = n.updated || 0;
        });
        emptied(function (n) {
          return w[n.id] !== (n.updated || 0);
        });
      },
      changed: function () {
        resolveAll();
        drawLists();
        if (CP && CP.refresh) CP.refresh();
      },
      failed: function () {
        PC.notify(
          mt(
            'These notes could not be kept in this browser (its storage is full or blocked). Download them, or choose a folder.'
          ),
          { stay: true, lang: lang(), action: { label: mt('Download'), run: download } }
        );
      },
    });
    (function () {
      var o = rec.load();
      if (!o) return;
      gone = storedNames(o);
      notes = (Array.isArray(o) ? o : o.notes || []).map(sane).filter(function (n) {
        // a note left as an empty draft (the page closed while its window was open) is not kept
        if (!n) return false;
        if (n.draft && String(n.text || '').trim()) delete n.draft;
        return !n.draft;
      });
      setSeen();
    })();
    function saveLocal() {
      if (clearing) return true;
      var ok = rec.save();
      if (ok) setSeen();
      return ok;
    }
    // the notes leave memory and the page (Clear This File's Browser Data…, here or in another open copy), the open window closes without saving:
    // else the next save wrote them back (the user's report 28.12.2026); keep(n): notes written here since stay
    function emptied(keep) {
      clearing = true;
      var out = notes.filter(function (n) {
        return !keep || !keep(n);
      });
      try {
        if (
          cur &&
          out.some(function (n) {
            return n.id === cur.id;
          })
        ) {
          cur.finish('clear', true);
          if (dlg && dlg.open) dlg.close('clear');
        }
      } catch (e) {
        console.error(e);
      }
      notes = notes.filter(function (n) {
        return out.indexOf(n) < 0;
      });
      out.forEach(function (n) {
        delete ranges[n.id];
      });
      gone = {};
      seen = {};
      last = {};
      clearing = false;
      doc.recheck();
      if (PV) PV.close('gone');
    }
    function save() {
      if (clearing) return;
      saveLocal();
      doc.schedule();
      drawLists();
      if (CP && CP.refresh) CP.refresh();
      if (cfg.onChange)
        try {
          cfg.onChange(notes);
        } catch (e) {
          console.error(e);
        }
    }
    // the notes of another open copy (how: 'tab'), of the notes file ('file') or of a file the reader chose ('load': a note deleted here comes
    // back, Gemini 39) taken in; names: the notes deleted there. A text changed only there comes in, one changed in both stays and the other
    // becomes a note of its own beside it, said once; a deletion holds for the text it knew, never for one changed since (Codex 3)
    function mergeIn(list, names, how) {
      var r = { added: 0, skipped: 0 },
        both = [],
        tab = how === 'tab';
      if (how !== 'load')
        Object.keys(names || {}).forEach(function (id) {
          var n = byId(id);
          if (n) {
            byTime(n, names[id].v);
            if (!V.knew(names[id], kind(n))) return;
            notes.splice(notes.indexOf(n), 1);
            delete ranges[id];
          }
          var g = V.joinNames(gone[id], names[id]);
          if ((!gone[id] || gone[id].old) && names[id].old) g.old = true;
          if (names[id].draft && !n) g.draft = true;
          gone[id] = g;
        });
      (Array.isArray(list) ? list : []).forEach(function (m) {
        if (!m || !m.id || !m.quote || !sane(m)) return;
        if (!tab) delete m.draft;
        var n = byId(m.id),
          g = gone[m.id];
        if (tab) seen0[m.id] = textOf(m);
        else if (how === 'file') last[m.id] = hash(textOf(m));
        if (g && how === 'load') {
          m.v = V.join(m.v, g.v);
          V.touch(m, ME);
          m.h = hash(textOf(m));
          m.updated = stamp(m);
          delete gone[m.id];
        } else if (g) {
          byTime(m, g.v);
          if (V.knew(g, kind(m))) {
            if (g.old && !tab) gone[m.id] = { at: g.at, v: m.v, h: hash(textOf(m)) };
            r.skipped++;
            return;
          } // now its text is known: the file may name it
          delete gone[m.id];
        }
        if (!n) {
          if (beside(m)) {
            r.skipped++;
            return;
          }
          if (!tab && !m.v) {
            m.v = { '~': m.updated || 0 };
            m.h = hash(textOf(m));
          }
          notes.push(m);
          r.added++;
          return;
        }
        if (textOf(m) === textOf(n)) {
          if (m.v || n.v) n.v = V.join(n.v, m.v);
          else if (!tab) n.v = { '~': Math.max(n.updated || 0, m.updated || 0) };
          if (n.v) n.h = hash(textOf(n));
          r.skipped++;
        } else {
          byTime(m, n.v);
          var w = tab
            ? textOf(m) === seen[m.id]
              ? 'mine'
              : textOf(n) === seen[m.id]
                ? 'theirs'
                : 'both'
            : V.later(kind(n), kind(m));
          if (w === 'both') {
            // an empty text is no second note
            if (!textOf(n).trim()) w = 'theirs';
            else {
              if (textOf(m).trim() && !beside(m)) both.push(secondOf(m, tab ? 'another tab' : 'from the notes file'));
              n.v = V.join(n.v, m.v);
              n.h = hash(textOf(n));
              r.added++;
            }
          }
          if (w === 'theirs') {
            n.text = textOf(m);
            if (m.v || n.v) {
              n.v = V.join(n.v, m.v);
              n.h = hash(n.text);
            }
            if (m.was) n.was = m.was;
            r.added++;
          } else if (w === 'mine') r.skipped++;
        }
        if ((m.updated || 0) > (n.updated || 0)) {
          // the colour, the icon's place: the later one
          Object.keys(m).forEach(function (k) {
            if (['text', 'v', 'h', 'was', 'lost', 'draft'].indexOf(k) < 0) n[k] = m[k];
          });
          ['color', 'icon'].forEach(function (k) {
            if (!(k in m)) delete n[k];
          });
        }
      });
      if (tab)
        Object.keys(seen0).forEach(function (id) {
          seen[id] = seen0[id];
        });
      seen0 = {};
      both.forEach(function (c) {
        notes.push(c);
        delete gone[c.id];
      });
      if (both.length)
        V.bothKept(
          both.map(function (c) {
            return c.place;
          }),
          lang()
        );
      winFollows();
      return r;
    }
    var seen0 = {};
    function beside(m) {
      return notes.some(function (x) {
        return x.quote === m.quote && x.anchor === m.anchor && textOf(x) === textOf(m);
      });
    } // the same text at the same place
    function secondOf(m, from) {
      // the other text as a note of its own; its id is the same in every browser that makes it
      var c = Object.assign({}, m, {
        id: 'n-' + hash(m.id + '|' + textOf(m)),
        place: (m.place || mt('Note')) + ' (' + mt(from) + ')',
        updated: Date.now(),
        h: hash(textOf(m)),
        v: {},
      });
      ['icon', 'was', 'draft'].forEach(function (k) {
        delete c[k];
      });
      V.touch(c, ME);
      return c;
    }
    // the open window's note changed from outside: the window shows the new text (closing it wrote the old one back), a deleted note's window closes
    function winFollows() {
      if (!cur || cur.done || !dlg || !dlg.open) return;
      var n = byId(cur.id),
        ta = dlg.querySelector('textarea');
      if (!n) {
        clearing = true;
        try {
          cur.finish('clear', true);
          dlg.close('clear');
        } finally {
          clearing = false;
        }
        return;
      }
      if (ta.value !== textOf(n)) {
        var at = [ta.selectionStart, ta.selectionEnd];
        ta.value = textOf(n);
        ta.setSelectionRange(at[0], at[1]);
      }
    }
    function kept() {
      return sorted().filter(function (n) {
        return !(n.draft && !String(n.text || '').trim());
      });
    } // without an empty draft
    function placesMd() {
      return kept()
        .map(function (n) {
          return (
            '### ' +
            (n.place || mt('Note')) +
            (n.lost ? ' (' + mt('place not found') + ')' : '') +
            '\n\n> ' +
            String(n.quote).replace(/\n/g, '\n> ') +
            (n.text && n.text.trim() ? '\n\n' + n.text.trim() : '') +
            '\n\n<sub>' +
            dateStr(n.updated || n.created) +
            (n.anchor ? ' · #' + n.anchor : '') +
            '</sub>'
          );
        })
        .join('\n\n');
    }
    doc.section({
      id: 'notes',
      order: 1,
      title: function (l) {
        return PC.T(TEXT, 'Sticky Notes', null, l);
      },
      md: function () {
        return placesMd();
      },
      data: function () {
        return notes
          .filter(function (n) {
            return !(n.draft && !String(n.text || '').trim());
          })
          .map(function (n) {
            if (!n.draft) return n;
            var c = Object.assign({}, n);
            delete c.draft;
            return c;
          });
      }, // its window still open here: no draft elsewhere
      names: function () {
        var o = {};
        Object.keys(gone).forEach(function (id) {
          if (!gone[id].old && !gone[id].draft) o[id] = gone[id];
        });
        return o;
      },
      wrote: function (list) {
        list.forEach(function (n) {
          last[n.id] = hash(textOf(n));
        });
      },
      merge: function (list, load, names) {
        var was = JSON.stringify([notes, gone]),
          r = mergeIn(list, names, load ? 'load' : 'file');
        if (JSON.stringify([notes, gone]) !== was) {
          saveLocal();
          resolveAll();
          drawLists();
          if (CP && CP.refresh) CP.refresh();
        }
        return r;
      },
    });
    doc.parts.notes = true;
    doc.parts.toScratch = function (r) {
      return toScratch(r);
    }; // the scratch pad's ⇧ S uses the place notes' place names
    doc.onState(function () {
      drawLists();
    });
    function download() {
      PC.download(doc.fileName(), doc.markdown());
    } // the core's helper (ÖNERİ-523)

    // ---- the page's text as one string (white space as one space) with the way back to its nodes
    function index(rootEl) {
      return indexOf(PC.textNodes(rootEl, { skip: OWNSKIP }));
    }
    function indexOf(nodes) {
      var S = [],
        map = [],
        last = ' ';
      nodes.forEach(function (t) {
        for (var v = t.nodeValue, o = 0; o < v.length; o++) {
          var c = v[o];
          if (WS.test(c)) {
            if (last === ' ') continue;
            c = ' ';
          }
          S.push(c);
          map.push([t, o]);
          last = c;
        }
      });
      return { s: S.join(''), map: map };
    }
    // a range's text as the index has it (a formula by its drawn letters): what the note is found again by (n.find). What the reader sees is
    // n.quote, the core's plainText (0 < b < a); the two differ only where a formula stands
    function findText(range) {
      var c = range.commonAncestorContainer;
      c = c.nodeType === 1 ? c : c.parentElement;
      if (!scopeEl().contains(c)) c = scopeEl();
      var I = index(c),
        n = I.map.length,
        first = function (past, d) {
          var a = 0,
            z = n;
          while (a < z) {
            var m = (a + z) >> 1,
              x = I.map[m],
              q = 1;
            try {
              q = range.comparePoint(x[0], x[1] + d);
            } catch (e) {}
            if (past ? q > 0 : q >= 0) z = m;
            else a = m + 1;
          }
          return a;
        };
      return clean(I.s.slice(first(false, 0), first(true, 1)));
    }
    function readText(range) {
      var o = { flat: true, skip: OWNSKIP };
      return PC.readText(range, o) || PC.plainText(range, o);
    } // the second: a selection inside a part the page leaves out (a result mark)
    function clean(s) {
      return String(s).replace(/\s+/g, ' ').trim();
    }
    function rangeAt(I, i, len) {
      var r = document.createRange(),
        a = I.map[i],
        z = I.map[i + len - 1];
      r.setStart(a[0], a[1]);
      r.setEnd(z[0], z[1] + 1);
      return r;
    }
    function all(s, q) {
      var out = [],
        i = s.indexOf(q);
      while (i >= 0) {
        out.push(i);
        i = s.indexOf(q, i + 1);
      }
      return out;
    }
    function common(a, b, fromEnd) {
      var n = 0;
      while (n < a.length && n < b.length && (fromEnd ? a[a.length - 1 - n] === b[b.length - 1 - n] : a[n] === b[n]))
        n++;
      return n;
    }
    // the index position of a range's start inside an index (the occurrence the reader marked, not the first one; Codex 5)
    function posIn(I, range, q) {
      var occ = all(I.s, q);
      for (var k = 0; k < occ.length; k++) {
        var m = I.map[occ[k]];
        try {
          if (range.comparePoint(m[0], m[1]) === 0) return occ[k];
        } catch (e) {}
      }
      return occ.length ? occ[0] : -1;
    }
    // a note's place: (1) its anchor element, the quote nearest its offset; (2) the whole text, the quote whose surroundings agree most
    function resolve(n) {
      var r = (n.find && resolveBy(n, clean(n.find))) || resolveBy(n, clean(n.quote));
      if (r || n.find) return r;
      // a note of an earlier version beside a formula: its quote has the formula two or three times (its MathML and TeX too) and is not in the
      // index. It is looked up once in the page's whole text, then gets the two texts and its surroundings as a new note has them
      var sc = scopeEl();
      if (!sc.querySelector('.katex-mathml')) return null;
      var all_ = [],
        w = document.createTreeWalker(sc, NodeFilter.SHOW_TEXT),
        t;
      while ((t = w.nextNode())) if (!t.parentElement.closest('script, style, template')) all_.push(t);
      r = resolveBy(n, clean(n.quote), indexOf(all_));
      if (!r) return null;
      r = PC.wholeFormulas(r);
      var f = findText(r);
      if (f.length < 2) return null;
      var pl = placeOf(r, f);
      n.find = f;
      n.quote = readText(r).slice(0, 400);
      ['offset', 'before', 'after'].forEach(function (k) {
        n[k] = pl[k];
      });
      if (pl.anchor) n.anchor = pl.anchor;
      repaired = true;
      return resolveBy(n, f);
    }
    var repaired = false;
    function resolveBy(n, q, whole) {
      if (!q) return null;
      var el = n.anchor && document.getElementById(n.anchor);
      if (el && !whole && scopeEl().contains(el)) {
        var A = index(el),
          occ = all(A.s, q);
        if (occ.length) {
          var best = occ.sort(function (x, y) {
            return Math.abs(x - (n.offset || 0)) - Math.abs(y - (n.offset || 0));
          })[0];
          return rangeAt(A, best, q.length);
        }
      }
      var I = whole || index(scopeEl()),
        o2 = all(I.s, q);
      if (!o2.length) return null;
      var score = function (i) {
        return (
          common(I.s.slice(Math.max(0, i - 60), i), n.before || '', true) +
          common(I.s.slice(i + q.length, i + q.length + 60), n.after || '', false)
        );
      };
      o2.sort(function (x, y) {
        return score(y) - score(x);
      });
      return rangeAt(I, o2[0], q.length);
    }
    function resolveAll() {
      var changed = false;
      notes.forEach(function (n) {
        var r = resolve(n);
        ranges[n.id] = r;
        var lost = !r;
        if (!!n.lost !== lost) {
          n.lost = lost;
          changed = true;
        }
      });
      if (repaired) {
        repaired = false;
        changed = true;
      }
      if (changed) {
        saveLocal();
        drawLists();
        if (CP && CP.refresh) CP.refresh();
      }
      drawMarks();
    }
    function headingPlace(node) {
      // the headings above the place: "2. Widerstand › Teil 2.1"
      if (cfg.placeOf)
        try {
          var p = cfg.placeOf(node);
          if (p) return p;
        } catch (e) {}
      var hs = scopeEl().querySelectorAll('h2, h3, h4'),
        path = [];
      hs.forEach(function (h) {
        if (h.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) {
          var lv = +h.tagName[1];
          while (path.length && path[path.length - 1][0] >= lv) path.pop();
          path.push([lv, readText(h).slice(0, 60)]);
        }
      });
      return path
        .map(function (x) {
          return x[1];
        })
        .join(' › ');
    }
    // the fields of a place from a range: quote, anchor and its offset, the text around it, the headings
    function placeOf(range, q) {
      var I = index(scopeEl()),
        at = posIn(I, range, q);
      var start = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      var anc = start.closest('[id]'),
        offset = 0;
      if (anc && scopeEl().contains(anc)) {
        var A = index(anc),
          o = posIn(A, range, q);
        offset = o < 0 ? 0 : o;
      } else anc = null;
      return {
        quote: q,
        anchor: anc ? anc.id : '',
        offset: offset,
        place: headingPlace(start),
        before: at >= 0 ? I.s.slice(Math.max(0, at - 60), at) : '',
        after: at >= 0 ? I.s.slice(at + q.length, at + q.length + 60) : '',
        range: at >= 0 ? rangeAt(I, at, q.length) : range.cloneRange(),
      };
    }
    // a paragraph as a place (the "+" beside it, a sticky note dragged onto it): its first words are the quote
    function blockRange(b) {
      var I = index(b),
        t = clean(I.s),
        q = t.length > 80 ? t.slice(0, 80).replace(/\s\S*$/, '') : t;
      if (q.length < 2) return null;
      var i = I.s.indexOf(q);
      if (i < 0) return null;
      return { range: rangeAt(I, i, q.length), quote: q };
    }

    // ---- adding a note from a selection (or a range the AI bridge gives, or a paragraph)
    function selRange() {
      var s = getSelection();
      if (!s || s.isCollapsed || !s.rangeCount) return null;
      var r = PC.wholeFormulas(s.getRangeAt(0)),
        a = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
      if (!a || !scopeEl().contains(a) || a.closest(SKIP)) return null;
      return readText(r).length >= 2 ? r : null;
    }
    var COLK = P + '.noteColor'; // the colour last chosen in a note window: new notes start in it (ÖNERİ-526 d)
    function add(range, text, quote, near) {
      range = range || selRange();
      if (!range) return null;
      range = PC.wholeFormulas(range);
      var f = quote || findText(range).slice(0, 400),
        pl = placeOf(range, f),
        q = readText(range).slice(0, 400) || f;
      var now = Date.now(),
        n = {
          id: 'n' + now.toString(36) + Math.random().toString(36).slice(2, 5),
          quote: q,
          find: f === q ? undefined : f,
          text: text || '',
          before: pl.before,
          after: pl.after,
          anchor: pl.anchor,
          offset: pl.offset,
          place: pl.place,
          created: now,
          updated: now,
          lost: false,
          v: {},
        };
      n.v[ME] = now;
      n.h = hash(n.text);
      var lc = store.get(COLK);
      if (lc && lc !== 'yellow' && COLORS[lc]) n.color = lc;
      n.draft = true;
      notes.push(n);
      ranges[n.id] = pl.range; // a draft until it is closed with text: an empty one is never kept
      try {
        getSelection().removeAllRanges();
      } catch (e) {}
      hideFly();
      save();
      drawMarks();
      edit(n.id, near);
      return n;
    }
    // a paragraph as a place (N.addAt, the reading paragraph): its first line
    function addAtBlock(b, near) {
      var ln = lineAt(b, b.getBoundingClientRect().top);
      if (ln) return add(ln.range, '', ln.quote, near);
      var x = blockRange(b);
      if (!x) return null;
      return add(x.range, '', x.quote, near);
    }
    // the visual line of a paragraph at a window height y (between two lines: the next one; above or below the text: the first or the
    // last): its range and its text as the quote (at most 80 characters, cut at a word). The characters of a paragraph go down the page
    // in order, so two binary searches find the line's first and last character (ÖNERİ-531, 526 a)
    function lineAt(b, y) {
      if (!b) return null;
      var I = index(b),
        n = I.s.length;
      if (n < 2) return null;
      var box = function (i) {
        var m = I.map[i],
          r = document.createRange();
        r.setStart(m[0], m[1]);
        r.setEnd(m[0], m[1] + 1);
        var rs = r.getClientRects();
        return rs.length ? rs[rs.length - 1] : r.getBoundingClientRect();
      };
      var mid = function (i) {
        var q = box(i);
        return (q.top + q.bottom) / 2;
      };
      var lo = 0,
        hi = n - 1,
        k = -1;
      while (lo <= hi) {
        var m = (lo + hi) >> 1,
          q = box(m);
        if (y < q.top) hi = m - 1;
        else if (y >= q.bottom) lo = m + 1;
        else {
          k = m;
          break;
        }
      }
      if (k < 0) k = Math.max(0, Math.min(n - 1, lo));
      var q0 = box(k),
        T = q0.top,
        B = q0.bottom,
        a = 0,
        z = k;
      while (a < z) {
        var m2 = (a + z) >> 1;
        if (mid(m2) >= T) z = m2;
        else a = m2 + 1;
      }
      var s0 = a;
      a = k;
      z = n - 1;
      while (a < z) {
        var m3 = (a + z + 1) >> 1;
        if (mid(m3) <= B) a = m3;
        else z = m3 - 1;
      }
      var e0 = a;
      while (s0 <= e0 && I.s[s0] === ' ') s0++;
      while (e0 >= s0 && I.s[e0] === ' ') e0--;
      if (e0 - s0 + 1 < 2) return null;
      var t = I.s.slice(s0, e0 + 1),
        qt = t.length > 80 ? t.slice(0, 80).replace(/\s\S*$/, '') : t;
      return { range: rangeAt(I, s0, qt.length), quote: qt };
    }
    function caretAt(x, y) {
      // the text position at a window point
      try {
        if (document.caretPositionFromPoint) {
          var c = document.caretPositionFromPoint(x, y);
          return c && c.offsetNode ? { node: c.offsetNode, off: c.offset } : null;
        }
        if (document.caretRangeFromPoint) {
          var r = document.caretRangeFromPoint(x, y);
          return r ? { node: r.startContainer, off: r.startOffset } : null;
        }
      } catch (e) {}
      return null;
    }
    function caretY(c) {
      // the middle of a text position's line in the window, or null
      if (!c || !c.node || !c.node.isConnected) return null;
      var r = document.createRange();
      try {
        r.setStart(c.node, c.off);
        r.collapse(true);
      } catch (e) {
        return null;
      }
      var b = r.getClientRects()[0];
      if ((!b || !b.height) && c.node.nodeType === 3 && c.node.nodeValue.length) {
        try {
          r.setStart(c.node, Math.min(c.off, c.node.nodeValue.length - 1));
          r.setEnd(c.node, Math.min(c.off, c.node.nodeValue.length - 1) + 1);
          b = r.getBoundingClientRect();
        } catch (e) {}
      }
      if (!b || !b.height) {
        var el = c.node.nodeType === 1 ? c.node : c.node.parentElement;
        b = el && el.getBoundingClientRect();
      }
      return b && b.height ? (b.top + b.bottom) / 2 : null;
    }
    // S without a selection (ÖNERİ-526 a): the line under the mouse pointer; the pointer not over the text: the line where the reader last
    // clicked (while it is in sight); else the paragraph with the focus, else the line being read (a third down the window, below the bar)
    var lastClick = null,
      hover = null;
    document.addEventListener(
      'pointerdown',
      function (e) {
        if (e.button || !e.isPrimary) return;
        var t = e.target;
        if (!t || !t.closest || t.closest(SKIP) || !scopeEl().contains(t)) {
          return;
        }
        lastClick = caretAt(e.clientX, e.clientY);
      },
      true
    );
    document.addEventListener(
      'pointermove',
      function (e) {
        hover = e.pointerType === 'touch' ? null : { x: e.clientX, y: e.clientY };
      },
      { passive: true, capture: true }
    );
    root.addEventListener('mouseleave', function () {
      hover = null;
    });
    function textAt(x, y) {
      // the paragraph under a window point (not a panel, a mark or the "+" over it)
      if (layer) layer.style.visibility = 'hidden';
      var e = document.elementFromPoint(x, y);
      if (layer) layer.style.visibility = '';
      return e && !(e.closest && e.closest(OWN)) ? blockAt(e) : null;
    }
    function readTop() {
      var hd = document.querySelector(cfg.bar || 'header');
      return hd ? Math.max(0, hd.getBoundingClientRect().bottom) : 0;
    }
    function noteHere() {
      if (selRange()) return add();
      var ln = null,
        b,
        y;
      if (hover && (b = textAt(hover.x, hover.y))) ln = lineAt(b, hover.y);
      if (!ln && lastClick && (y = caretY(lastClick)) != null && y >= readTop() && y <= innerHeight) {
        b = blockAt(lastClick.node.nodeType === 1 ? lastClick.node : lastClick.node.parentElement);
        if (b) ln = lineAt(b, y);
      }
      if (ln) return add(ln.range, '', ln.quote);
      var f = document.activeElement,
        fb = f && f !== document.body && blockAt(f);
      if (fb) return addAtBlock(fb);
      var top = readTop(),
        yr = top + (innerHeight - top) / 3;
      var bs = Array.prototype.filter.call(scopeEl().querySelectorAll(BLOCK), function (x) {
        return blockAt(x) === x;
      });
      for (var i = 0; i < bs.length; i++) {
        var rb = bs[i].getBoundingClientRect();
        if (rb.height && rb.bottom > yr) {
          var l2 = lineAt(bs[i], Math.max(yr, rb.top));
          return l2 ? add(l2.range, '', l2.quote) : addAtBlock(bs[i]);
        }
      }
      return null;
    }

    // ---- the marks: sticky notes over the page (the text is not changed). One rule places them (ÖNERİ-531): an icon sits at the height of
    // the line it belongs to (a selection's first line; S's and the +'s line) in the space right of the text; icons of one line go left
    // to right, a full row goes on at the next line down; an icon never covers the text nor another icon. An icon the reader moved stays
    // where it was put (and is avoided). Their real size is measured (44 px on touch), kept inside the page (Codex 26)
    // the icons' layer comes right after the text it belongs to (the review's M4: Tab reached an icon only after the whole Sticky Notes
    // list; WCAG 2.4.3); the page's text itself is not changed. Its position on the page is measured (a positioned parent moves it)
    function ensureLayer() {
      if (!layer) {
        layer = document.createElement('div');
        layer.className = 'pnt-layer';
        layer.setAttribute('data-notes-skip', '');
      }
      var se = scopeEl(),
        want = se && se !== document.body && se.parentNode ? se : null;
      if (
        want
          ? layer.previousSibling !== want || layer.parentNode !== want.parentNode
          : layer.parentNode !== document.body
      ) {
        if (want) want.parentNode.insertBefore(layer, want.nextSibling);
        else document.body.appendChild(layer);
      }
      return layer;
    }
    function markSize() {
      return coarse() ? 44 : 22;
    }
    // the note's number: its order on the page (the notes whose place was not found after them); the same on the icon, the card and
    // the window's title, so several notes are easy to follow
    function numOf(id) {
      var s = sorted();
      for (var i = 0; i < s.length; i++) if (s[i].id === id) return i + 1;
      return 0;
    }
    var ALT = PC.MAC ? '⌥' : 'Alt';
    // the icon put somewhere by the reader stays on the line it was let go at, whatever the window's width (the user's report
    // 28.12.2026: kept as a share of the element under it, a moved icon drifted far from its line when the text reflowed). Kept as
    // n.icon = {t: [id, path, off], dy, h, dx | fx}: the character of that line nearest to the drop point (the nearest element with an id,
    // the child path from it to the text's element, the character's offset in that element's text), the icon's height from the middle
    // of that character's line (dy, px), and its side: right of the line's block ('r', dx px from its text's right edge), left of it
    // ('l', dx px from its left edge) or over the text ('f', fx a share of its width). Without text near the drop point (a picture, an
    // empty margin): {id, path, fx, fy} of the element under it, as before
    function elOf(id, path) {
      var e = id ? document.getElementById(id) : document.body;
      if (!e) return null;
      for (var i = 0; i < (path || []).length; i++) {
        e = e.children[path[i]];
        if (!e) return null;
      }
      return e;
    }
    function iconEl(ic) {
      return elOf(ic.id, ic.path);
    }
    function pathOf(e) {
      // [id of the nearest element with an id (not the page's root), child path from it to e]
      var anc = e.closest('[id]');
      if (anc === root) anc = null;
      var base = anc || document.body,
        path = [];
      for (var x = e; x && x !== base; x = x.parentElement)
        path.unshift(Array.prototype.indexOf.call(x.parentElement.children, x));
      return [anc ? anc.id : '', path];
    }
    function lineBlock(e) {
      for (var x = e; x && x !== document.body; x = x.parentElement) {
        var d = getComputedStyle(x).display;
        if (d !== 'inline' && d !== 'contents') return x;
      }
      return document.body;
    }
    function textCaret(x, y) {
      // [text node, offset] of the page text (not the module's own panels) at a window point
      var n = null,
        o = 0;
      if (document.caretPositionFromPoint) {
        var c = document.caretPositionFromPoint(x, y);
        if (c) {
          n = c.offsetNode;
          o = c.offset;
        }
      } else if (document.caretRangeFromPoint) {
        var r = document.caretRangeFromPoint(x, y);
        if (r) {
          n = r.startContainer;
          o = r.startOffset;
        }
      }
      return n &&
        n.nodeType === 3 &&
        n.parentElement &&
        !n.parentElement.closest(OWN + ', .pnt-layer, [data-notes-skip]')
        ? [n, o]
        : null;
    }
    function charBox(n, i) {
      // the box of the character at i of a text node (its first box), or null
      if (i < 0 || i >= n.nodeValue.length) return null;
      var r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + 1);
      var rs = r.getClientRects();
      for (var k = 0; k < rs.length; k++) if (rs[k].height > 0.5) return rs[k];
      return null;
    }
    function lineCharAt(cx, cy) {
      // [text node, offset, its box] of a visible character on the line at cy nearest to cx, or null
      var W = document.documentElement.clientWidth,
        H = innerHeight,
        step = 12;
      var at = function (x, y) {
        var c = textCaret(Math.max(0, Math.min(W - 1, x)), Math.max(0, Math.min(H - 1, y)));
        if (!c) return null;
        var t = c[0].nodeValue,
          i = Math.min(c[1], t.length - 1);
        for (var d = 0; d < 40; d++) {
          // the nearest character that is not a space (a space at the end of a line has no box there)
          if (i - d >= 0 && /\S/.test(t[i - d])) {
            var b1 = charBox(c[0], i - d);
            if (b1 && y >= b1.top - 3 && y <= b1.bottom + 3) return [c[0], i - d, b1];
          }
          if (i + d < t.length && /\S/.test(t[i + d])) {
            var b2 = charBox(c[0], i + d);
            if (b2 && y >= b2.top - 3 && y <= b2.bottom + 3) return [c[0], i + d, b2];
          }
        }
        return null;
      };
      var offs = [0, -6, 6, -12, 12, -18, 18, -24, 24, -36, 36];
      for (var k = 0; k < offs.length; k++) {
        var y = cy + offs[k];
        for (var x = cx; x >= 0; x -= step) {
          var f = at(x, y);
          if (f) return f;
        }
        for (x = cx + step; x < W; x += step) {
          var g = at(x, y);
          if (g) return g;
        }
      }
      return null;
    }
    function offIn(el, node, i) {
      // the offset of (node, i) in el's text
      var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT),
        k = 0;
      while (w.nextNode()) {
        if (w.currentNode === node) return k + i;
        k += w.currentNode.nodeValue.length;
      }
      return -1;
    }
    function nodeAt(el, off) {
      // [text node, offset] at an offset of el's text
      var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT),
        k = 0;
      while (w.nextNode()) {
        var L = w.currentNode.nodeValue.length;
        if (off < k + L) return [w.currentNode, off - k];
        k += L;
      }
      return null;
    }
    function textRight(b) {
      var r = b.getBoundingClientRect(),
        cs = getComputedStyle(b);
      return [r.left + (parseFloat(cs.paddingLeft) || 0), r.right - (parseFloat(cs.paddingRight) || 0)];
    }
    function iconAt(n) {
      // the icon's centre on the page (document coordinates), or null (its element hidden or gone)
      var ic = n.icon;
      if (!ic) return null;
      if (ic.t) {
        var e = elOf(ic.t[0], ic.t[1]),
          at = e && nodeAt(e, ic.t[2]),
          bx = at && charBox(at[0], at[1]);
        if (!bx) return null;
        var lr = textRight(lineBlock(at[0].parentElement)),
          x =
            ic.h === 'r'
              ? lr[1] + ic.dx
              : ic.h === 'l'
                ? lr[0] + ic.dx
                : ic.dxc != null
                  ? Math.max(lr[0], Math.min(lr[1], bx.left + ic.dxc))
                  : lr[0] + ic.fx * (lr[1] - lr[0]);
        x = Math.max(markSize() / 2, Math.min(document.documentElement.clientWidth - markSize() / 2, x));
        return { x: x + scrollX, y: (bx.top + bx.bottom) / 2 + ic.dy + scrollY };
      }
      var el = iconEl(ic);
      if (!el || !el.getClientRects().length) return null;
      var r = el.getBoundingClientRect();
      if (ic.ox != null) return { x: r.left + scrollX + ic.ox, y: r.top + scrollY + ic.oy }; // px from the element's corner (the review's L2)
      return { x: r.left + scrollX + ic.fx * r.width, y: r.top + scrollY + ic.fy * r.height };
    }
    var OWN = '.pnt-dlg, .psc-panel, .spm-panel, .cpm-panel, .pc-ns, .pnt-fly, .pnt-plus, .fnd-bar, dialog';
    function setIcon(n, cx, cy) {
      // cx, cy: the icon's new centre in the window
      n.icon = iconSpecAt(cx, cy);
      n.updated = stamp(n);
      save();
      drawMarks();
    }
    function iconSpecAt(cx, cy) {
      // the place of an icon whose centre is let go at a window point (see iconAt)
      if (layer) layer.style.visibility = 'hidden';
      var c = null;
      try {
        c = lineCharAt(cx, cy);
      } finally {
        if (layer) layer.style.visibility = '';
      }
      if (c) {
        // the character's offset in the text of the nearest element with an id (not a child path: a host that wraps or unwraps spans
        // inside it, word marks or find highlights, does not move the icon; the review's L11)
        var pe = c[0].parentElement,
          anc = pe.closest('[id]');
        if (anc === root) anc = null;
        var base = anc || document.body,
          off = offIn(base, c[0], c[1]),
          lr = textRight(lineBlock(pe));
        var spec = { t: [anc ? anc.id : '', [], off], dy: Math.round(cy - (c[2].top + c[2].bottom) / 2) };
        if (cx >= lr[1]) {
          spec.h = 'r';
          spec.dx = Math.round(cx - lr[1]);
        } else if (cx <= lr[0]) {
          spec.h = 'l';
          spec.dx = Math.round(cx - lr[0]);
        } else {
          spec.h = 'f';
          spec.fx = Math.round(((cx - lr[0]) / Math.max(1, lr[1] - lr[0])) * 1000) / 1000;
          spec.dxc = Math.round(cx - c[2].left);
        } // over a word: kept from that word (the review's L1)
        return spec;
      }
      if (layer) layer.style.visibility = 'hidden';
      var e = document.elementFromPoint(
        Math.max(0, Math.min(cx, innerWidth - 1)),
        Math.max(0, Math.min(cy, innerHeight - 1))
      );
      if (layer) layer.style.visibility = '';
      if (!e || e === root || (e.closest && e.closest(OWN))) e = document.body;
      // without text near the drop point: px from the corner of the element under it (a share of <body> moved with the page's height: the
      // list's new row put the icon 25 px lower; the review's L2)
      var q = pathOf(e),
        r = e.getBoundingClientRect();
      return { id: q[0], path: q[1], ox: Math.round(cx - r.left), oy: Math.round(cy - r.top) };
    }
    function resetIcon(id) {
      var n = byId(id);
      if (!n || !n.icon) return;
      delete n.icon;
      n.updated = stamp(n);
      save();
      drawMarks();
    }
    // Reset All Icon Positions (at the top of the Sticky Notes list): every moved icon back beside its note's place; Undo brings the
    // positions back (ui-template §10.11)
    function resetIcons() {
      var was = notes
        .filter(function (n) {
          return n.icon;
        })
        .map(function (n) {
          return [n, n.icon];
        });
      if (!was.length) return 0;
      was.forEach(function (w) {
        delete w[0].icon;
        w[0].updated = stamp(w[0]);
      });
      save();
      drawMarks();
      drawLists();
      PC.notify(mt('Icon positions reset ({n})', { n: was.length }), {
        lang: lang(),
        undo: function () {
          was.forEach(function (w) {
            if (notes.indexOf(w[0]) >= 0) {
              w[0].icon = w[1];
              w[0].updated = stamp(w[0]);
            }
          });
          save();
          drawMarks();
          drawLists();
        },
      });
      return was.length;
    }
    var slots = []; // the icons of the last drawing, [left, top] in page coordinates: the "+" takes the next free place
    function geom() {
      // the space right of the text: where a line's first icon goes and how many fit side by side
      var se = scopeEl(),
        sc = se.getBoundingClientRect(),
        docW = document.documentElement.clientWidth,
        S = markSize();
      var textRight = sc.right - (parseFloat(getComputedStyle(se).paddingRight) || 0),
        x0 = Math.min(textRight + 4, docW - S - 2);
      return { S: S, x0: x0, cap: Math.max(1, Math.floor((docW - 2 - x0 + 4) / (S + 4))) };
    }
    function lineBox(r) {
      var rs = r.getClientRects();
      for (var i = 0; i < rs.length; i++) if (rs[i].width > 0.5 && rs[i].height > 0.5) return rs[i];
      return rs[0] || null;
    }
    function lineStep(r, S) {
      var e = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement,
        lh = parseFloat(getComputedStyle(e).lineHeight) || 0;
      return Math.max(S + 2, lh);
    }
    function freeSlot(box, step, used, g) {
      // the next free place at a line's height: left to right, then a line further down
      var S = g.S,
        top = Math.round(box.top + scrollY + (box.height - S) / 2);
      for (var row = 0; row < 400; row++, top = Math.round(top + step))
        for (var j = 0; j < g.cap; j++) {
          var x = Math.round(g.x0 + j * (S + 4) + scrollX),
            hit = false;
          for (var i = 0; i < used.length && !hit; i++)
            hit = Math.abs(used[i][1] - top) < S && Math.abs(used[i][0] - x) < S + 2;
          if (!hit) return [x, top];
        }
      return [Math.round(g.x0 + scrollX), top];
    }
    function drawMarks() {
      if (!document.body) return;
      ensureLayer();
      var focusId =
        layer.contains(document.activeElement) && document.activeElement.dataset
          ? document.activeElement.dataset.id
          : null;
      var se = scopeEl(),
        sc = se.getBoundingClientRect(),
        docW = document.documentElement.clientWidth,
        html = '',
        S = markSize();
      // no margin beside the text (a phone): the text gives the icons a gutter on its right, so they never cover it (Claude L9)
      var gw = S + 8,
        gon = se.classList.contains('pnt-gutter'),
        pad = parseFloat(getComputedStyle(se).paddingRight) || 0,
        pad0 = gon ? pad - gw : pad;
      var need = (notes.length > 0 || (coarse() && cfg.plus !== false)) && sc.right - pad0 + 4 + S + 2 > docW;
      if (need !== gon) {
        se.style.setProperty('--pnt-gw', gw + 'px');
        se.style.setProperty('--pnt-pad0', pad0 + 'px');
        se.classList.toggle('pnt-gutter', need);
      }
      var g = geom(),
        used = [],
        pos = {},
        list = sorted();
      var shown = list.filter(function (n) {
        var r = ranges[n.id];
        return r && r.getClientRects().length;
      }); // not in a hidden part
      shown.forEach(function (n) {
        var at = n.icon ? iconAt(n) : null;
        if (at) {
          pos[n.id] = [Math.round(at.x - S / 2), Math.round(at.y - S / 2)];
          used.push(pos[n.id]);
        }
      });
      // the others in the order of their numbers: icons of a line read 1 2 3; a new note takes its number's place and the icons after it
      // move one place on (the user's decision 28.12.2026)
      shown.forEach(function (n) {
        if (pos[n.id]) return;
        var r = ranges[n.id],
          bx = lineBox(r);
        if (!bx) return;
        pos[n.id] = freeSlot(bx, lineStep(r, S), used, g);
        used.push(pos[n.id]);
      });
      slots = used;
      var lo = layer.getBoundingClientRect(),
        ox = Math.round(lo.left + scrollX),
        oy = Math.round(lo.top + scrollY); // the layer's own place on the page
      list.forEach(function (n, k) {
        var p = pos[n.id];
        if (!p) return;
        p = [p[0] - ox, p[1] - oy];
        var short = clean(n.text || n.quote).slice(0, 60);
        html +=
          '<button type="button" class="pnt-mark" data-id="' +
          n.id +
          '" style="top:' +
          p[1] +
          'px;left:' +
          p[0] +
          'px" aria-label="' +
          esc(mt('Sticky Note {n}: {text}', { n: k + 1, text: short })) +
          '" title="' +
          esc(
            mt(
              pvMode() === 'alt'
                ? 'Opens the note; hold {k} over it to see its first lines; drag the icon anywhere on the page, or move it with {k} + arrow keys'
                : 'Opens the note; rest the pointer on it to see its first lines; drag the icon anywhere on the page, or move it with {k} + arrow keys',
              { k: ALT }
            )
          ) +
          '">' +
          icon('note', n.color) +
          '<span class="pnt-num" aria-hidden="true">' +
          (k + 1) +
          '</span></button>';
      });
      layer.innerHTML = html;
      if (focusId) {
        var f = layer.querySelector('.pnt-mark[data-id="' + focusId + '"]');
        if (f) f.focus({ preventScroll: true });
      } // the focus stays on its note (Codex 46)
      if (PV && PV.isOpen() && PV.trigger() && !PV.trigger().isConnected) {
        var pm = markOf(PV.trigger().dataset.id);
        if (pm) preview(pm, PV.how());
        else PV.close('gone');
      } // drawn again: the preview stays with its note
      // the "+" goes to the line's next free place again: a note made with the pointer resting on the line took the place the "+" had, and
      // a click on the new icon opened another, empty note (the review's H1)
      if (plus && !plus.hidden && plus._b && plus._b.isConnected) showPlus(plus._b, plus._y - scrollY);
    }
    function markOf(id) {
      return layer && layer.querySelector('.pnt-mark[data-id="' + id + '"]');
    }
    // the noted words marked (CSS Custom Highlight; the text is not changed) while the icon is pointed at, has the focus or shows its
    // preview: the link between an icon and its words stays visible (Google Docs, Word; the review's M8)
    var shownPlace = null;
    function showPlace(id) {
      var r = id && ranges[id];
      if (!HL || !r) return;
      shownPlace = id;
      clearTimeout(flash.t);
      CSS.highlights.set('pnt-place', new Highlight(r));
    }
    function hidePlace(id) {
      if (!HL || (id && shownPlace !== id)) return;
      if (PV && PV.isOpen() && PV.trigger() && PV.trigger().dataset.id === shownPlace && id !== 'force') return;
      shownPlace = null;
      CSS.highlights.delete('pnt-place');
    }
    document.addEventListener('pointerover', function (e) {
      var m = e.target.closest && e.target.closest('.pnt-mark');
      if (m && layer && layer.contains(m)) showPlace(m.dataset.id);
    });
    document.addEventListener('pointerout', function (e) {
      var m = e.target.closest && e.target.closest('.pnt-mark');
      if (
        m &&
        layer &&
        layer.contains(m) &&
        !(e.relatedTarget && m.contains(e.relatedTarget)) &&
        document.activeElement !== m
      )
        hidePlace(m.dataset.id);
    });
    document.addEventListener('focusin', function (e) {
      var m = e.target.closest && e.target.closest('.pnt-mark');
      if (m && layer && layer.contains(m)) showPlace(m.dataset.id);
    });
    document.addEventListener('focusout', function (e) {
      var m = e.target.closest && e.target.closest('.pnt-mark');
      if (m && layer && layer.contains(m)) hidePlace(m.dataset.id);
    });
    function flash(id) {
      var r = ranges[id];
      if (!r) return;
      if (HL) {
        CSS.highlights.set('pnt-place', new Highlight(r));
        clearTimeout(flash.t);
        flash.t = setTimeout(function () {
          CSS.highlights.delete('pnt-place');
        }, 2400);
      }
    }

    // ---- going to a note's place
    function go(id) {
      var r = ranges[id];
      if (!r) return false;
      if (!r.getClientRects().length) {
        // a hidden part: closed <details> open, the host shows the rest
        var node = r.startContainer.parentElement;
        for (var d = node.closest('details'); d; d = d.parentElement && d.parentElement.closest('details'))
          d.open = true;
        if (cfg.reveal && !r.getClientRects().length)
          try {
            cfg.reveal(node);
          } catch (e) {
            console.error(e);
          }
        drawMarks();
      }
      var b = r.getBoundingClientRect(),
        hd = document.querySelector(cfg.bar || 'header'),
        top = hd ? Math.max(0, hd.getBoundingClientRect().bottom) : 0;
      window.scrollBy({ top: b.top - top - (innerHeight - top) / 3, behavior: 'instant' });
      flash(id);
      drawMarks();
      var m = markOf(id);
      if (m) m.focus({ preventScroll: true });
      return true;
    }

    // ---- the note window: beside its paragraph in the right margin (comments in Word, Google Docs), never over it; without room in the
    // margin under the paragraph, the page scrolled so that the paragraph stays in sight above it (ÖNERİ-491). It is a floating panel
    // (position: fixed): the page scrolls under it and the reader moves the text away from it by scrolling. Its title bar moves it
    // (ÖNERİ-492; ⇄ puts it on the other side without dragging, WCAG 2.5.7); every edge and corner resizes it, the size is remembered
    // (ÖNERİ-494). What is typed is kept at once (Codex 2). Done shrinks it into its sticky note (ÖNERİ-493). Esc and Done close it; a
    // click on the page never does (it holds typed text, ui-template §10.8). A new note closed empty is removed (ÖNERİ-506)
    var winSide = 'auto',
      winManual = false,
      doneT = 0;
    function winSize() {
      try {
        var o = JSON.parse(store.get(WINK) || 'null');
        return o && o.w ? o : null;
      } catch (e) {
        return null;
      }
    }
    // ⇄ says where it puts the window (the review's L4: "Move to the Other Side" with a left-right icon read as left ↔ right)
    function sideLabel() {
      var b = dlg && dlg.querySelector('.pnt-side');
      if (!b) return;
      var t = winSide === 'margin' ? mt('Put Window Under the Paragraph') : mt('Put Window Beside the Paragraph'),
        k = PC.keys.shown('noteWindow.place');
      b.setAttribute('aria-label', t);
      b.title = t + (k ? ' (' + k + ')' : '');
      b.style.display = dlg.classList.contains('pnt-sheet') ? 'none' : ''; // a bottom sheet has no other place
    }
    // a phone (narrower than 600 px): the window is a bottom sheet and the noted line goes above it (ui-template §10.16, Apple HIG sheets
    // on compact width; the review's M6: the window covered its line)
    function sheet() {
      return innerWidth < 600;
    }
    function placeWin(id, side, near) {
      if (sheet()) {
        dlg.classList.add('pnt-sheet');
        dlg.style.left = '';
        dlg.style.top = '';
        dlg.style.width = '';
        dlg.style.height = '';
        winSide = 'sheet';
        var lb = ranges[id] && lineBox(ranges[id]),
          sh = dlg.getBoundingClientRect();
        if (lb && lb.bottom > sh.top - 12) window.scrollBy({ top: lb.bottom - (sh.top - 24), behavior: 'instant' });
        else if (lb && lb.top < 60) window.scrollBy({ top: lb.top - 80, behavior: 'instant' });
        return;
      }
      dlg.classList.remove('pnt-sheet');
      var r = ranges[id],
        sz = winSize(),
        w = Math.min(sz ? sz.w : 340, innerWidth - 16),
        h = sz ? Math.min(sz.h, innerHeight - 24) : 0;
      dlg.style.width = w + 'px';
      dlg.style.height = h ? h + 'px' : '';
      if (near) {
        // opened from the "+": beside it (right, else left), never over it (the user's test, 27.12.2026)
        var cw = document.documentElement.clientWidth,
          nx = near.right + 8 + w <= cw - 8 ? near.right + 8 : Math.max(8, near.left - 8 - w),
          ny = Math.max(8, Math.min(near.top, innerHeight - (dlg.offsetHeight || 300) - 8));
        if (nx < near.right && nx + w > near.left) nx = Math.max(8, Math.min(cw - w - 8, near.right + 8));
        dlg.style.left = Math.round(nx) + 'px';
        dlg.style.top = Math.round(ny) + 'px';
        winSide = 'margin';
        return;
      }
      var se = scopeEl().getBoundingClientRect(),
        blk = r && (r.startContainer.parentElement.closest(BLOCK) || r.startContainer.parentElement),
        b = blk ? blk.getBoundingClientRect() : se;
      var right = document.documentElement.clientWidth - se.right,
        room = right >= Math.min(w, 220) + 24; // a narrower window fits a smaller margin
      var s = side === 'auto' ? (room ? 'margin' : 'below') : side;
      winSide = s;
      var x, y;
      if (s === 'margin' && room) {
        if (w > right - 24) {
          w = right - 24;
          dlg.style.width = w + 'px';
        }
        x = se.right + 12;
        y = b.top;
      } else if (s === 'margin') {
        x = Math.max(8, document.documentElement.clientWidth - w - 8);
        y = b.top;
      } else {
        x = Math.max(8, Math.min(b.left, document.documentElement.clientWidth - w - 8));
        y = b.bottom + 8;
      }
      dlg.style.left = Math.round(x) + 'px';
      dlg.style.top = Math.round(y) + 'px';
      var dh = dlg.offsetHeight,
        hd = document.querySelector(cfg.bar || 'header'),
        top = hd ? Math.max(0, hd.getBoundingClientRect().bottom) : 0;
      if (y + dh > innerHeight - 8) {
        // not enough room below: the page goes up as far as the paragraph stays in sight, the window with it
        var by = Math.min(y + dh - innerHeight + 16, b.top - top - 8),
          y0 = scrollY;
        if (by > 0) window.scrollBy({ top: by, behavior: 'instant' });
        y = Math.max(top + 4, Math.min(y - (scrollY - y0), innerHeight - dh - 8));
        dlg.style.top = Math.round(y) + 'px';
      }
    }
    // the window's keys (ÖNERİ-524, 525; established apps: Finder, Mail, Notes): in the text field keys type, ⌘ ↩ (Ctrl+Enter) or Esc is
    // Done; with the focus on the window's buttons (Tab) ⌫ or Delete deletes the note (⌘ Z brings it back), Esc closes, G goes to the place,
    // P puts the window on the other side, 1–6 choose the colour. Single keys go through the page core's registry, scoped to the window
    // (the Single-key shortcuts switch holds them too)
    var DONEK = PC.combo('mod', '↩');
    // the title names the note by its number; its colour shows in the swatches (ÖNERİ-526 c)
    function titleText(id) {
      return mt('Sticky Note') + ' ' + numOf(id);
    }
    var cur = null; // the open window's note: {id, finish(why)}
    function edit(id, near) {
      var n = byId(id);
      if (!n) return;
      // another note's window open (or one shrinking after Done): its closing work is done now, at once; the browser's close event comes
      // later and is ignored (it ran the new note's handler and deleted the new, empty note: Claude H1, M2)
      if (dlg && (dlg.open || doneT) && dlg.dataset.id !== id) {
        var prev = cur,
          wasDone = !!doneT;
        if (doneT) {
          clearTimeout(doneT);
          doneT = 0;
          dlg.style.transition = '';
          dlg.style.transform = '';
          dlg.style.opacity = '';
          dlg.style.pointerEvents = '';
        }
        if (dlg.open) dlg.close(wasDone ? 'done' : 'switch');
        if (prev) prev.finish(wasDone ? 'done' : 'switch', true);
      } else if (doneT) {
        clearTimeout(doneT);
        doneT = 0;
        dlg.style.transition = '';
        dlg.style.transform = '';
        dlg.style.opacity = '';
        dlg.style.pointerEvents = '';
        if (dlg.open) dlg.close('done');
        if (cur) cur.finish('done', true);
      }
      var back = document.activeElement;
      if (!dlg) {
        dlg = document.createElement('dialog');
        dlg.className = 'pnt-dlg';
        dlg.setAttribute('aria-labelledby', DH);
        dlg.setAttribute('data-notes-skip', '');
        document.body.appendChild(dlg);
        dlg.addEventListener('keydown', function (e) {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            if (cur) done(cur.id);
            return;
          }
          if (e.key === 'Enter' && (PC.MAC ? e.metaKey : e.ctrlKey) && cur) {
            e.preventDefault();
            done(cur.id);
          }
        });
        // a close event while the window is open again belongs to a window already finished (Claude H1)
        dlg.addEventListener('close', function () {
          if (dlg.open || !cur || cur.done) return;
          cur.finish(dlg.returnValue || '');
        });
      }
      PC.panels.closeOthers(closeWin); // one panel at a time (§10.9): Settings, Peek or Find opened later close it, its text kept (Gemini 1)
      dlg.setAttribute('lang', lang());
      dlg.dataset.id = id;
      winManual = false;
      var col = n.color || 'yellow',
        blkEl = blockOf(id),
        K = function (k) {
          return k ? ' (' + k + ')' : '';
        },
        KN = function (id) {
          return K(PC.keys.shown('noteWindow.' + id));
        };
      dlg.innerHTML =
        '<div class="pnt-in"><div class="pnt-bar" title="' +
        esc(mt('Drag to move the window')) +
        '"><h2 id="' +
        DH +
        '"><span class="pnt-dic">' +
        icon('note', col) +
        '</span> <span class="pnt-dt">' +
        esc(titleText(id)) +
        '</span></h2>' +
        '<button type="button" class="pnt-btn pc-hit pnt-side">' +
        icon('swap') +
        '</button></div>' +
        '<p class="pnt-place">' +
        esc(n.place || '') +
        (n.lost ? ' · ' + esc(mt('place not found')) : '') +
        '</p>' +
        '<blockquote class="pnt-q">' +
        esc(n.quote) +
        '</blockquote>' +
        '<label class="pnt-lab" for="' +
        DH +
        '-t">' +
        esc(mt('Your note')) +
        '</label><textarea id="' +
        DH +
        '-t" rows="5" spellcheck="true" title="' +
        esc(mt('Done: {k} or Esc; Tab goes to the buttons', { k: DONEK })) +
        '">' +
        esc(n.text) +
        '</textarea>' +
        '<p class="pnt-date">' +
        esc(dateStr(n.updated || n.created)) +
        '</p>' +
        '<div class="pnt-cols"><span class="pnt-coll" id="' +
        DH +
        '-c">' +
        esc(mt('Colour')) +
        '</span><span class="pnt-colg" role="radiogroup" aria-labelledby="' +
        DH +
        '-c">' +
        COLOR_IDS.map(function (c, i) {
          var k = COLORS[c];
          return (
            '<button type="button" role="radio" class="pnt-col pc-hit" data-c="' +
            c +
            '" aria-checked="' +
            (c === col) +
            '" tabindex="' +
            (c === col ? 0 : -1) +
            '" aria-label="' +
            esc(mt(COLOR_NAMES[c])) +
            '" title="' +
            esc(mt('Gives the note and its icon this colour') + KN('color' + (i + 1))) +
            '" style="background:' +
            k[0] +
            ';border-color:' +
            k[2] +
            '"></button>'
          );
        }).join('') +
        '</span>' +
        (n.icon
          ? '<button type="button" class="pnt-btn pc-hit pnt-reset" aria-label="' +
            esc(mt('Reset Icon Position')) +
            '" title="' +
            esc(mt('Reset Icon Position')) +
            '">' +
            icon('reset') +
            '</button>'
          : '') +
        '</div>' +
        '<div class="pnt-b"><button type="button" class="pnt-del pc-hit" aria-label="' +
        esc(mt('Delete Note')) +
        '" title="' +
        esc(mt('Delete Note') + KN('delete')) +
        '">' +
        icon('trash') +
        '</button><span class="pnt-gap"></span>' +
        (n.lost
          ? ''
          : '<button type="button" class="pnt-goto pc-hit" title="' +
            esc(mt('Goes to the place of this note') + KN('goTo')) +
            '">' +
            esc(mt('Go to Place')) +
            '</button>') +
        '<button type="button" class="pnt-done pc-hit" title="' +
        esc(mt('Keeps the note and closes the window') + K(DONEK + ', Esc')) +
        '">' +
        esc(mt('Done')) +
        '</button></div></div>' +
        ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']
          .map(function (k) {
            return '<div class="pnt-rz pnt-rz-' + k + '" data-e="' + k + '" aria-hidden="true"></div>';
          })
          .join('');
      var ta = dlg.querySelector('textarea');
      var me = (cur = {
        id: id,
        done: false,
        pick: null,
        finish: function (why, quiet) {
          // the window's closing work, once
          if (me.done) return;
          me.done = true;
          clearTimeout(ta._t);
          if (ta.value !== textOf(n)) setText(n, ta.value);
          if (n.draft && !n.text.trim() && why !== 'delete')
            drop(id); // a new note closed empty, however it was closed (another note, N, a panel): gone
          else {
            delete n.draft;
            if (why !== 'delete') {
              save();
              drawMarks();
            }
            if (why === 'done') {
              var mg = markOf(id);
              if (mg) {
                mg.classList.add('pnt-glow');
                setTimeout(function () {
                  mg.classList.remove('pnt-glow');
                }, 1100);
              }
            }
          }
          if (quiet || why === 'go' || why === 'switch' || why === 'panel') return;
          // the focus: the note's icon (the window shrank into it), else where the reader was, else the note's paragraph (Codex 46, Claude L8)
          focusEl(
            markOf(id) ||
              (back && back.isConnected && back !== document.body && !dlg.contains(back) ? back : null) ||
              blkEl
          );
        },
      });
      var pick = (me.pick = function (b) {
        // a note colour: chosen at once (ui-template §10.4: no OK), the icon follows; new notes start in it
        n.color = b.dataset.c === 'yellow' ? undefined : b.dataset.c;
        if (!n.color) delete n.color;
        n.updated = stamp(n);
        saveLocal();
        doc.schedule();
        dlg.querySelectorAll('.pnt-col').forEach(function (x) {
          var on = x === b;
          x.setAttribute('aria-checked', String(on));
          x.tabIndex = on ? 0 : -1;
        });
        dlg.querySelector('.pnt-dic').innerHTML = icon('note', b.dataset.c);
        dlg.querySelector('.pnt-dt').textContent = titleText(id);
        store.set(COLK, b.dataset.c);
        drawMarks();
        drawLists();
      });
      dlg.querySelectorAll('.pnt-col').forEach(function (b) {
        b.addEventListener('click', function () {
          pick(b);
        });
        b.addEventListener('keydown', function (e) {
          var d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
          if (!d) return;
          e.preventDefault();
          var all = Array.prototype.slice.call(dlg.querySelectorAll('.pnt-col')),
            nb = all[(all.indexOf(b) + d + all.length) % all.length];
          pick(nb);
          nb.focus();
        });
      });
      var rb = dlg.querySelector('.pnt-reset');
      if (rb)
        rb.addEventListener('click', function () {
          resetIcon(id);
          rb.remove();
          ta.focus({ preventScroll: true });
        });
      ta.addEventListener('input', function () {
        setText(n, ta.value);
        saveLocal();
        doc.schedule();
        clearTimeout(ta._t);
        ta._t = setTimeout(function () {
          drawLists();
          drawMarks();
        }, 300);
      });
      var mv = {
        el: dlg,
        minW: 260,
        minH: 200,
        move: function (b, how) {
          // the core's dragBox (ÖNERİ-523)
          if (how === 'move') winManual = true;
          var L = Math.max(4 - b.w + 80, Math.min(b.x, document.documentElement.clientWidth - 80)),
            T = Math.max(0, Math.min(b.y, innerHeight - 40));
          dlg.style.left = Math.round(L) + 'px';
          dlg.style.top = Math.round(T) + 'px';
          dlg.style.width = Math.round(b.w) + 'px';
          dlg.style.height = Math.round(b.h) + 'px';
        },
        end: function (how) {
          if (how !== 'move')
            store.set(WINK, JSON.stringify({ w: Math.round(dlg.offsetWidth), h: Math.round(dlg.offsetHeight) }));
        },
      };
      dlg.querySelector('.pnt-bar').addEventListener('pointerdown', function (e) {
        if (!e.target.closest('button')) PC.dragBox(e, 'move', e.currentTarget, mv);
      });
      dlg.querySelectorAll('.pnt-rz').forEach(function (z) {
        z.addEventListener('pointerdown', function (e) {
          PC.dragBox(e, z.dataset.e, z, mv);
        });
      });
      dlg.querySelector('.pnt-side').addEventListener('click', function () {
        placeWin(id, winSide === 'margin' ? 'below' : 'margin');
        sideLabel();
      });
      dlg.querySelector('.pnt-del').addEventListener('click', function () {
        delNote(id);
      });
      var g = dlg.querySelector('.pnt-goto');
      if (g)
        g.addEventListener('click', function () {
          dlg.close('go');
          me.finish('go');
          go(id);
        });
      dlg.querySelector('.pnt-done').addEventListener('click', function () {
        done(id);
      });
      dlg.returnValue = '';
      if (!dlg.open) dlg.show();
      placeWin(id, 'auto', near);
      sideLabel();
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(ta.value.length, ta.value.length);
      flash(id);
    }
    function delNote(id) {
      if (!dlg || !cur || cur.id !== id) return;
      var me = cur;
      dlg.close('delete');
      remove(id);
      me.finish('delete');
    } // removed first: the focus does not go to its icon
    // the note's paragraph (a place the focus can go to when the note and its icon are gone)
    function blockOf(id) {
      var r = ranges[id],
        b = r && (r.startContainer.parentElement.closest(BLOCK) || r.startContainer.parentElement);
      return b || null;
    }
    function focusEl(f) {
      if (!f || !f.isConnected || !f.focus) return;
      if (f.tabIndex < 0 && !f.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|TEXTAREA|SELECT)$/.test(f.tagName))
        f.setAttribute('tabindex', '-1');
      f.focus({ preventScroll: true });
    }
    // Done: the window shrinks into the note's sticky note (about 200 ms; at once with "reduce motion"), which glows once; no notice
    function done(id) {
      var m = markOf(id),
        me = cur,
        finish = function () {
          doneT = 0;
          dlg.style.transition = '';
          dlg.style.transform = '';
          dlg.style.opacity = '';
          dlg.style.pointerEvents = '';
          if (dlg.open) dlg.close('done');
          if (me) me.finish('done');
        };
      var n = byId(id),
        ta = dlg.querySelector('textarea');
      if (n.draft && !(ta && ta.value.trim())) {
        finish();
        return;
      }
      if (!m || reduce()) {
        finish();
        return;
      }
      var a = dlg.getBoundingClientRect(),
        b = m.getBoundingClientRect();
      dlg.style.transformOrigin = 'top left';
      dlg.style.transition = 'transform .2s ease-in, opacity .2s ease-in';
      dlg.style.transform =
        'translate(' +
        (b.left + b.width / 2 - a.left) +
        'px,' +
        (b.top + b.height / 2 - a.top) +
        'px) scale(' +
        Math.max(0.05, b.width / a.width) +
        ')';
      dlg.style.opacity = '0.2';
      dlg.style.pointerEvents = 'none'; // the shrinking window never takes a click meant for the page or the icon
      doneT = setTimeout(finish, 210);
      return n;
    }
    // the window's single keys (ÖNERİ-525): through the core's registry, only while the focus is in the window and not in its text field
    var inWin = function () {
      return dlg && dlg.open ? dlg : null;
    };
    // every key has a name (noteWindow.…): the host's keys map may change or turn it off (PageCore.keys.configure); P puts the window
    // right of the paragraph or under it (S is the page's sticky-note key; the user's decision 28.12.2026)
    function winKey(id, k, run, label, shown) {
      PC.keys.add(
        k,
        function () {
          if (cur && dlg && dlg.open) run(cur.id);
        },
        { id: 'noteWindow.' + id, owner: 'notlar-modulu', scope: inWin, label: label, shown: shown }
      );
    }
    winKey(
      'delete',
      'Backspace',
      delNote,
      function () {
        return mt('Delete the note (in the note window)');
      },
      '⌫'
    );
    winKey(
      'deleteForward',
      'Delete',
      delNote,
      function () {
        return mt('Delete the note (in the note window)');
      },
      PC.MAC ? '⌦' : 'Del'
    );
    winKey(
      'goTo',
      'g',
      function (id) {
        if (dlg.querySelector('.pnt-goto')) dlg.querySelector('.pnt-goto').click();
      },
      function () {
        return mt("Go to the note's place (in the note window)");
      }
    );
    winKey(
      'place',
      'p',
      function (id) {
        dlg.querySelector('.pnt-side').click();
      },
      function () {
        return mt('Put the note window on the other side (in the note window)');
      }
    );
    COLOR_IDS.forEach(function (c, i) {
      winKey(
        'color' + (i + 1),
        String(i + 1),
        function () {
          var b = dlg.querySelector('.pnt-col[data-c="' + c + '"]');
          if (b && cur && cur.pick) {
            cur.pick(b);
            b.focus();
          }
        },
        i
          ? null
          : function () {
              return mt('Colour of the note (in the note window)');
            },
        i ? null : '1–6'
      );
    });
    // the note window as one of the page's panels (the page core's register): another panel opening closes it, its text is kept
    var DH = 'pnt-dh-' + Math.random().toString(36).slice(2, 7);
    function closeWin() {
      if (dlg && dlg.open) dlg.close('panel');
    }
    PC.panels.add(closeWin);
    function byId(id) {
      for (var i = 0; i < notes.length; i++) if (notes[i].id === id) return notes[i];
      return null;
    }
    function drop(id) {
      var n = byId(id);
      if (!n) return;
      notes.splice(notes.indexOf(n), 1);
      delete ranges[id];
      bury(n, n.v && n.v[ME] === n.created);
      save();
      drawMarks();
    }
    function remove(id) {
      var n = byId(id);
      if (!n) return;
      var at = notes.indexOf(n);
      notes.splice(at, 1);
      var r = ranges[id];
      delete ranges[id];
      bury(n);
      save();
      drawMarks();
      PC.notify(mt('Note deleted'), {
        lang: lang(),
        undo: function () {
          n.v = V.join(n.v, (gone[id] || {}).v);
          V.touch(n, ME);
          delete gone[id];
          n.updated = stamp(n);
          notes.splice(Math.min(at, notes.length), 0, n);
          ranges[id] = r || resolve(n);
          n.lost = !ranges[id];
          save();
          drawMarks();
          var mk = markOf(id);
          if (mk) mk.focus({ preventScroll: true });
        },
      }); // the focus on the note brought back (the review's L9)
    }

    // ---- the Notes list: in the page (N.list(el)) and as a view of the Contents panel
    function sorted() {
      var ok = notes.filter(function (n) {
          return ranges[n.id];
        }),
        lost = notes.filter(function (n) {
          return !ranges[n.id];
        });
      ok.sort(function (a, b) {
        return ranges[a.id].compareBoundaryPoints(Range.START_TO_START, ranges[b.id]);
      });
      return ok.concat(lost);
    }
    // where the notes are kept: in this browser, in a folder (live), or why the folder cannot be written now, with what to do (Codex 6)
    function folderLine() {
      var st = doc.state(),
        name = doc.folderName(),
        loadB =
          ' <button type="button" class="pnt-btn pc-hit pnt-load" title="' +
          esc(
            mt(
              'Adds the notes of a notes file you choose (one kept in a folder or in Downloads); notes already here are skipped'
            )
          ) +
          '">' +
          esc(mt('Load Notes from File…')) +
          '</button>';
      var line =
        st === 'live'
          ? esc(mt('Saved in {name}', { name: name + '/notes/' + doc.fileName() }))
          : st === 'paused'
            ? esc(mt('Saving to {name} paused: the browser asks again for access.', { name: name })) +
              ' <button type="button" class="pnt-btn pc-hit pnt-resume">' +
              esc(mt('Resume Saving…')) +
              '</button>'
            : st === 'missing'
              ? esc(mt('The folder {name} is no longer there; the notes are kept in this browser.', { name: name })) +
                (window.FolderChoice
                  ? ' <button type="button" class="pnt-btn pc-hit pnt-choose">' +
                    esc(mt('Choose Folder…')) +
                    '</button>'
                  : '')
              : st === 'failed'
                ? esc(
                    mt('The notes file could not be written ({why}); the notes are kept in this browser.', {
                      why: doc.error() || '?',
                    })
                  ) +
                  ' <button type="button" class="pnt-btn pc-hit pnt-resume">' +
                  esc(mt('Try Again')) +
                  '</button>'
                : esc(mt('Kept in this browser only.')) +
                  (window.FolderChoice
                    ? ' <button type="button" class="pnt-btn pc-hit pnt-choose" title="' +
                      esc(
                        mt(
                          'Keeps the notes also as a Markdown file in a folder you choose, where an AI or another app can read them'
                        )
                      ) +
                      '">' +
                      esc(mt('Save to Folder…')) +
                      '</button>'
                    : '');
      return '<p class="pnt-where">' + line + loadB + '</p>';
    }
    function card(n, k) {
      // k: the note's number (its icon shows the same)
      var num = '<span class="pnt-cn" aria-hidden="true">' + k + '</span>',
        nm = n.place || mt('Sticky Note');
      return (
        '<li class="pnt-card' +
        (n.lost ? ' lost' : '') +
        '" data-id="' +
        n.id +
        '"><div class="pnt-head">' +
        (n.lost
          ? '<span class="pnt-pl">' + num + ' ' + esc(nm) + '</span>'
          : '<button type="button" class="pnt-pl pc-hit pnt-go" title="' +
            esc(mt('Goes to the place of this note')) +
            '" aria-label="' +
            esc(mt('Sticky Note') + ' ' + k + ': ' + nm) +
            '">' +
            icon('note', n.color) +
            num +
            ' ' +
            esc(nm) +
            '</button>') +
        (n.lost
          ? ''
          : '<button type="button" class="pnt-btn pc-hit pnt-to" aria-label="' +
            esc(mt('Go to Place')) +
            '" title="' +
            esc(mt('Goes to the place of this note')) +
            '">' +
            icon('go') +
            '</button>') +
        '<button type="button" class="pnt-btn pc-hit pnt-edit" aria-label="' +
        esc(mt('Edit Note')) +
        '" title="' +
        esc(mt('Opens the note to change it')) +
        '">' +
        icon('edit') +
        '</button>' +
        '<button type="button" class="pnt-btn pc-hit pnt-x" aria-label="' +
        esc(mt('Delete Note')) +
        '" title="' +
        esc(mt('Delete Note')) +
        '">' +
        icon('trash') +
        '</button></div>' +
        '<blockquote class="pnt-q">' +
        esc(n.quote) +
        '</blockquote>' +
        (n.text && n.text.trim() ? '<p class="pnt-text">' + esc(n.text.trim()) + '</p>' : '') +
        '<p class="pnt-date">' +
        esc(dateStr(n.updated || n.created)) +
        '</p></li>'
      );
    }
    function listHtml() {
      var s = sorted(),
        ok = s.filter(function (n) {
          return !n.lost;
        }),
        lost = s.filter(function (n) {
          return n.lost;
        });
      var moved = notes.some(function (n) {
        return n.icon;
      });
      return (
        (moved
          ? '<p class="pnt-tools"><button type="button" class="pnt-btn pc-hit pnt-resetall" aria-label="' +
            esc(mt('Reset All Icon Positions')) +
            '" title="' +
            esc(mt('Reset All Icon Positions')) +
            '">' +
            icon('reset') +
            '</button></p>'
          : '') +
        folderLine() +
        (notes.length
          ? ''
          : '<p class="pnt-empty">' +
            esc(
              mt('No notes yet. Select a few words in the text and choose “→ {name}”, or use the + beside a line.', {
                name: mt('Sticky Note'),
              })
            ) +
            '</p>') +
        (ok.length
          ? '<ol class="pnt-cards">' +
            ok
              .map(function (n, i) {
                return card(n, i + 1);
              })
              .join('') +
            '</ol>'
          : '') +
        (lost.length
          ? '<h3 class="pnt-lost-h">' +
            esc(mt('Place not found ({n})', { n: lost.length })) +
            '</h3><p class="pnt-hint">' +
            esc(mt('The text of these places has changed; the notes stay here.')) +
            '</p><ol class="pnt-cards">' +
            lost
              .map(function (n, i) {
                return card(n, ok.length + i + 1);
              })
              .join('') +
            '</ol>'
          : '')
      );
    }
    var picker = null;
    function pickFile() {
      if (!picker) {
        picker = document.createElement('input');
        picker.type = 'file';
        picker.accept = '.md,text/markdown,text/plain';
        picker.hidden = true;
        document.body.appendChild(picker);
        picker.addEventListener('change', function () {
          var f = picker.files && picker.files[0];
          picker.value = '';
          if (!f) return;
          doc.load(f).then(function (r) {
            PC.notify(
              r.none
                ? mt('{name} holds no notes of a page.', { name: f.name })
                : mt('Notes loaded: {a} added, {s} already here.', { a: r.added, s: r.skipped }),
              { lang: lang() }
            );
          });
        });
      }
      picker.click();
    }
    function wireList(el) {
      if (el._pnt) return;
      el._pnt = true;
      el.addEventListener('click', function (e) {
        var t = e.target,
          c = t.closest('.pnt-card'),
          id = c && c.dataset.id;
        if (t.closest('.pnt-choose')) {
          doc.choose();
          return;
        }
        if (t.closest('.pnt-resume')) {
          doc.resume();
          return;
        }
        if (t.closest('.pnt-load')) {
          pickFile();
          return;
        }
        if (t.closest('.pnt-resetall')) {
          resetIcons();
          var fa = document.querySelector('.pc-n:last-child .pc-na');
          if (fa) fa.focus();
          return;
        }
        if (!id) return;
        if (t.closest('.pnt-x')) {
          var nx = c.nextElementSibling || c.previousElementSibling;
          remove(id);
          var f =
            nx &&
            el.querySelector(
              '.pnt-card[data-id="' + nx.dataset.id + '"] .pnt-go, .pnt-card[data-id="' + nx.dataset.id + '"] .pnt-edit'
            );
          if (!f) {
            f = document.querySelector('.pc-n:last-child .pc-na') || el;
            if (f === el && !el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
          } // the last card: its Undo, else the list (Claude L8)
          f.focus();
          return;
        }
        if (t.closest('.pnt-edit')) {
          edit(id);
          return;
        }
        if (t.closest('.pnt-go, .pnt-to')) {
          if (CP && CP.state && CP.state() === 'peek') CP.close();
          go(id);
        }
      });
    }
    function drawLists() {
      lists = lists.filter(function (el) {
        return el.isConnected;
      });
      lists.forEach(function (el) {
        el.classList.add('pnt-list');
        el.setAttribute('lang', lang());
        el.innerHTML = listHtml();
        wireList(el);
      });
    }
    function list(el) {
      if (lists.indexOf(el) < 0) lists.push(el);
      drawLists();
      return api;
    }

    // ---- the button beside a selection (template §7: after the mouse is let go, about 350 ms, at least 28 px away from the pointer;
    // it acts on a press that starts and ends on it). "→ Sticky Note", with the Scratchpad on the page also ▾ "Add to Scratchpad"; the setting
    // "Button at selected text" says which (→ Notes, → Scratch, both, none)
    var ptr = { x: -99, y: -99 },
      flyT = 0,
      pressed = null;
    // which buttons show at selected text: two switches of the settings module (Buttons shown at selected text: → Sticky Note, → Scratchpad)
    function noteOn() {
      return cfg.selectionButton !== false && !(SP && SP.get && SP.get('noteButton') === false);
    }
    function scratchOn() {
      return (
        !!doc.parts.scratch && cfg.selectionButton !== false && !(SP && SP.get && SP.get('scratchButton') === false)
      );
    }
    function hideFly() {
      if (fly) {
        fly.hidden = true;
        var m = fly.querySelector('.pnt-flym');
        if (m) m.hidden = true;
      }
    }
    function showFly() {
      if (!noteOn() && !scratchOn()) return;
      var r = selRange();
      if (!r) {
        hideFly();
        return;
      }
      if (!fly) {
        fly = document.createElement('div');
        fly.className = 'pnt-fly';
        fly.setAttribute('data-notes-skip', '');
        document.body.appendChild(fly);
        fly.addEventListener('pointerdown', function (e) {
          pressed = e.target.closest('button');
          e.preventDefault();
        }); // keeps the selection
        fly.addEventListener('click', function (e) {
          var b = e.target.closest('button');
          if (!b || (e.detail > 0 && pressed !== b)) return;
          pressed = null;
          if (b.classList.contains('pnt-flyn')) add();
          else if (b.classList.contains('pnt-flys')) toScratch();
          else if (b.classList.contains('pnt-flyv')) {
            var m = fly.querySelector('.pnt-flym');
            m.hidden = !m.hidden;
            b.setAttribute('aria-expanded', String(!m.hidden));
            if (!m.hidden) m.querySelector('button').focus();
          }
        });
      }
      var notesB = noteOn(),
        scrB = scratchOn(),
        SN = PC.keys.shown('scratchpad');
      fly.innerHTML =
        (notesB
          ? '<button type="button" class="pnt-flyb pc-hit pnt-flyn" title="' +
            esc(mt('Keeps a note at the marked place ({key:stickyNote})')) +
            '">' +
            icon('note') +
            '<span>' +
            esc('→ ' + mt('Sticky Note')) +
            '</span></button>'
          : '') +
        (notesB && scrB
          ? '<button type="button" class="pnt-flyb pc-hit pnt-flyv" aria-haspopup="menu" aria-expanded="false" aria-label="' +
            esc(mt('More')) +
            '" title="' +
            esc(mt('Other places for the marked text')) +
            '">' +
            icon('down') +
            '</button>' +
            '<div class="pnt-flym" role="menu" hidden><button type="button" role="menuitem" class="pnt-flys">' +
            esc(mt('Add to Scratchpad')) +
            (SN ? ' <kbd>' + esc(SN) + '</kbd>' : '') +
            '</button></div>'
          : '') +
        (!notesB && scrB
          ? '<button type="button" class="pnt-flyb pc-hit pnt-flys" title="' +
            esc(mt('Adds the marked text with its place to the Scratchpad ({key:scratchpad})')) +
            '"><span>' +
            esc('→ ' + mt('Scratchpad')) +
            '</span></button>'
          : '');
      if (!fly.children.length) {
        hideFly();
        return;
      }
      fly.hidden = false;
      var rs = r.getClientRects(),
        b = rs[rs.length - 1] || r.getBoundingClientRect(),
        w = fly.offsetWidth,
        h = fly.offsetHeight;
      var x = Math.min(Math.max(8, b.right - w), document.documentElement.clientWidth - w - 8),
        y = b.bottom + 8;
      if (y + h > innerHeight - 8) y = rs[0].top - h - 8;
      if (Math.abs(ptr.x - (x + w / 2)) < w / 2 + 28 && Math.abs(ptr.y - (y + h / 2)) < h / 2 + 28)
        y = ptr.y + 28 + h / 2 > innerHeight - 8 ? ptr.y - 28 - h : ptr.y + 28;
      fly.style.left = Math.round(x + scrollX) + 'px';
      fly.style.top = Math.round(y + scrollY) + 'px';
    }
    function toScratch(range) {
      var S = doc.parts.scratch;
      range = range || selRange();
      if (!S || !range) return false;
      var q = readText(range).slice(0, 600),
        start = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      var pl = headingPlace(start);
      try {
        getSelection().removeAllRanges();
      } catch (e) {}
      hideFly();
      S.addQuote(q, pl);
      return true; // the pad then puts its caret at the added line
    }
    document.addEventListener('pointerup', function (e) {
      ptr = { x: e.clientX, y: e.clientY };
      if (fly && fly.contains(e.target)) return;
      clearTimeout(flyT);
      flyT = setTimeout(showFly, 350);
    });
    document.addEventListener('keyup', function (e) {
      if (e.shiftKey || e.key === 'Shift') {
        clearTimeout(flyT);
        flyT = setTimeout(showFly, 350);
      }
    });
    document.addEventListener('selectionchange', function () {
      if (fly && !fly.hidden && !selRange()) hideFly();
    });
    document.addEventListener(
      'pointerdown',
      function (e) {
        if (fly && !fly.contains(e.target)) {
          pressed = null;
          hideFly();
        }
      },
      true
    );
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !fly || fly.hidden) return;
      var m = fly.querySelector('.pnt-flym'),
        v = fly.querySelector('.pnt-flyv');
      if (m && !m.hidden && fly.contains(document.activeElement)) {
        e.preventDefault();
        e.stopPropagation();
        m.hidden = true;
        if (v) {
          v.setAttribute('aria-expanded', 'false');
          v.focus();
        }
        return;
      } // the menu first, the focus back on ▾ (§10.3)
      hideFly();
    });

    // ---- a note without a selection: a "+" at the line under the pointer (on touch: the line tapped), in the next free place of that
    // line right of the text (right of its icons; ÖNERİ-531): a click keeps a note at that line, its icon exactly where the + was (ÖNERİ-509)
    function blockAt(t) {
      var b = t && t.closest && t.closest(BLOCK);
      return b && scopeEl().contains(b) && !b.closest(SKIP) && clean(b.textContent).length >= 2 ? b : null;
    }
    function showPlus(b, y) {
      if (cfg.plus === false) return;
      if (!plus) {
        plus = document.createElement('button');
        plus.type = 'button';
        plus.className = 'pnt-plus';
        plus.setAttribute('data-notes-skip', '');
        document.body.appendChild(plus);
        plus.addEventListener('click', function () {
          var t = plus._b,
            near = plus.getBoundingClientRect();
          plus.hidden = true;
          if (!t || !t.isConnected) return;
          var ln = lineAt(t, plus._y - scrollY);
          if (ln) add(ln.range, '', ln.quote, near);
          else addAtBlock(t, near);
        });
      }
      var ln = b && lineAt(b, y),
        bx = ln && lineBox(ln.range);
      if (!bx) {
        plus.hidden = true;
        plus._b = null;
        return;
      }
      var S = markSize(),
        p = freeSlot(bx, lineStep(ln.range, S), slots, geom());
      plus.innerHTML = icon('plus');
      plus.setAttribute('aria-label', mt('Add a Note to This Line'));
      plus.title = mt('Keeps a note at this line');
      var po = coarse() ? (S - 22) / 2 : 0; // touch: the 22 px circle in the middle of its 44 px place (its hit area is 44 px)
      plus.style.left = p[0] + po + 'px';
      plus.style.top = p[1] + po + 'px';
      plus.hidden = false;
      plus._b = b;
      plus._y = (bx.top + bx.bottom) / 2 + scrollY;
      plus._band = [bx.top + scrollY, bx.bottom + scrollY];
    }
    // the pointer on its way from the line to the "+" (across the margin) keeps it: it vanished before the mouse reached it
    function towardPlus(e) {
      if (!plus || plus.hidden || !plus._b || !plus._b.isConnected) return false;
      var p = plus.getBoundingClientRect(),
        b = plus._b.getBoundingClientRect();
      return (
        e.clientY >= Math.min(b.top, p.top) - 8 &&
        e.clientY <= Math.max(b.bottom, p.bottom) + 8 &&
        e.clientX >= b.left &&
        e.clientX <= p.right + 12
      );
    }
    function sameLine(b, e) {
      var y = e.clientY + scrollY;
      return plus && !plus.hidden && plus._b === b && plus._band && y >= plus._band[0] - 1 && y <= plus._band[1] + 1;
    }
    document.addEventListener(
      'pointermove',
      function (e) {
        if (e.pointerType === 'touch' || drag) return;
        if (plus && (e.target === plus || plus.contains(e.target))) return;
        var b = blockAt(e.target);
        if (!b && towardPlus(e)) return;
        if (!b) {
          if (plus && !plus.hidden) showPlus(null);
          return;
        }
        if (!sameLine(b, e)) showPlus(b, e.clientY);
      },
      { passive: true }
    );
    document.addEventListener('pointerup', function (e) {
      if (e.pointerType === 'touch' && !selRange()) {
        var b = blockAt(e.target);
        if (b) showPlus(b, e.clientY);
      }
    });

    // ---- the marks open their note; dragged, the icon goes where it is let go (anywhere on the page: in the text, beside a heading, in a
    // margin); the note's place stays (the reader's decision, 27.12.2026). ⌥ + arrow keys move it too (WCAG 2.5.7), 8 px a step
    // (⇧: 40 px); Reset Icon Position in the note window puts it back
    var drag = null;
    // on a touch screen a long press (450 ms) starts the drag, the icon lifts (touch-action: none on it, so the browser does not take the
    // touch for scrolling); a short tap opens the note (the review's M5; Apple HIG: drag after a long press; WCAG 2.5.7 keeps ⌥ + arrows)
    document.addEventListener('pointerdown', function (e) {
      var m = e.target.closest && e.target.closest('.pnt-mark');
      if (!m || !layer || !layer.contains(m) || e.button) return;
      var b0 = m.getBoundingClientRect();
      drag = {
        m: m,
        id: m.dataset.id,
        x: e.clientX,
        y: e.clientY,
        moved: false,
        l: parseFloat(m.style.left),
        t: parseFloat(m.style.top),
        cx: b0.left + b0.width / 2,
        cy: b0.top + b0.height / 2,
        touch: e.pointerType === 'touch',
        ready: e.pointerType !== 'touch',
      };
      if (drag.touch) {
        var d0 = drag;
        d0.timer = setTimeout(function () {
          if (drag === d0) {
            d0.ready = true;
            m.classList.add('pnt-dragging');
          }
        }, 450);
      }
      try {
        m.setPointerCapture(e.pointerId);
      } catch (er) {}
    });
    document.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      if (!drag.ready) {
        if (Math.abs(dx) + Math.abs(dy) > 10) {
          clearTimeout(drag.timer);
          drag = null;
        }
        return;
      } // a touch that moves before the long press: no drag
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
      drag.moved = true;
      drag.m.classList.add('pnt-dragging');
      drag.m.style.left = drag.l + dx + 'px';
      drag.m.style.top = drag.t + dy + 'px';
    });
    document.addEventListener('pointerup', function (e) {
      if (!drag) return;
      var d = drag;
      drag = null;
      clearTimeout(d.timer);
      if (!d.moved) {
        if (d.touch && d.ready) {
          d.m.classList.remove('pnt-dragging');
          dragEnd = Date.now();
        }
        return;
      }
      // the drop point from the pointer, not from the dragged element: the icons may have been drawn again meanwhile (a resize, the
      // list), and a detached element measures 0, 0 (the icon went to the page's first line)
      var n = byId(d.id);
      if (n) setIcon(n, d.cx + e.clientX - d.x, d.cy + e.clientY - d.y);
      else drawMarks();
      dragEnd = Date.now();
      var m2 = markOf(d.id);
      if (m2) m2.focus({ preventScroll: true });
    });
    // a touch the browser took over (a scroll) ends the drag where it began: the next press elsewhere never moves the icon (Gemini 19)
    document.addEventListener('pointercancel', function () {
      if (drag) {
        drag = null;
        drawMarks();
      }
    });
    document.addEventListener('keydown', function (e) {
      var m = e.target && e.target.closest && e.target.closest('.pnt-mark');
      if (!m || !layer || !layer.contains(m) || !e.altKey || e.metaKey || e.ctrlKey) return;
      var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d) return;
      e.preventDefault();
      var n = byId(m.dataset.id),
        r = m.getBoundingClientRect(),
        st = e.shiftKey ? 40 : 8;
      if (!n) return;
      var was = PV && PV.isOpen() && PV.trigger() && PV.trigger().dataset.id === n.id;
      setIcon(n, r.left + r.width / 2 + d[0] * st, r.top + r.height / 2 + d[1] * st);
      var m2 = markOf(n.id);
      if (m2) {
        m2.focus({ preventScroll: true });
        if (m2.scrollIntoView) m2.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (was) preview(m2, 'key');
      } // the preview follows the icon
    });
    var dragEnd = 0; // the click that ends a drag does not open the note
    document.addEventListener('click', function (e) {
      var m = e.target.closest && e.target.closest('.pnt-mark');
      if (m && layer && layer.contains(m) && Date.now() - dragEnd > 400) {
        if (PV) PV.close('open');
        edit(m.dataset.id);
      }
    });

    // ---- the note preview (the page core's popover; ui-template §10.8): the note's first lines when the pointer rests on the icon
    // (about 500 ms, as Acrobat's comment preview; the default) or only while ⌥ is held, and ⌥ with the focus on the icon; right of the icons and the + of that line (default), below or above; the reader chooses both in
    // Settings > General > Note Preview. It stays while the pointer is on it, Esc closes it; the icon's tooltip is held back meanwhile
    function pvMode() {
      var v = SP && SP.get ? SP.get('notePreviewOpen') : null;
      return v === 'alt' ? 'alt' : 'hover';
    }
    function pvPlace() {
      var v = SP && SP.get ? SP.get('notePreviewPlace') : null;
      return v === 'auto' ? 'room' : v === 'below' || v === 'above' ? v : 'right';
    }
    var PV = PC.popover
      ? PC.popover({
          className: 'pnt-peek',
          role: 'tooltip',
          mode: pvMode,
          place: pvPlace,
          keyboard: 'alt',
          onClose: function () {
            hidePlace('force');
          },
          hoverTarget: function (t) {
            var m = t && t.closest && t.closest('.pnt-mark');
            return m && layer && layer.contains(m) ? m : null;
          },
          keyTarget: function (t) {
            var m = t && t.closest && t.closest('.pnt-mark');
            return m && layer && layer.contains(m) ? m : null;
          },
          open: function (how, m) {
            return preview(m, how);
          },
        })
      : null;
    if (PV) {
      PV.el.setAttribute('data-notes-skip', '');
    }
    // what the preview goes right of: the icon and the icons and the + after it on its row
    function rowRight(m) {
      var r = m.getBoundingClientRect(),
        R = { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
      var others = Array.prototype.slice.call(layer.querySelectorAll('.pnt-mark'));
      if (plus && !plus.hidden) others.push(plus);
      others.forEach(function (o) {
        var b = o.getBoundingClientRect();
        if (Math.abs(b.top - r.top) < r.height / 2 && b.left >= r.left) {
          R.right = Math.max(R.right, b.right);
          R.bottom = Math.max(R.bottom, b.bottom);
        }
      });
      return R;
    }
    function preview(m, how) {
      var n = m && byId(m.dataset.id);
      if (!n || !PV) return false;
      showPlace(n.id);
      var t = String(n.text || '').trim(),
        lines = t.split('\n').slice(0, 4).join('\n');
      PV.el.innerHTML =
        '<p class="pnt-pk-h">' +
        icon('note', n.color) +
        '<span>' +
        esc(mt('Sticky Note') + ' ' + numOf(n.id)) +
        '</span></p>' +
        (t
          ? '<p class="pnt-pk-t">' +
            esc(lines.length > 280 ? lines.slice(0, 280) + '…' : lines + (t.length > lines.length ? ' …' : '')) +
            '</p>'
          : '<blockquote class="pnt-q">' + esc(n.quote) + '</blockquote>');
      PV.el.setAttribute('lang', lang());
      var r = m.getBoundingClientRect();
      // Auto never on the side of the text: an icon right of the text's middle does not show its preview to the left, over the line
      PV.show(
        m,
        function () {
          var b = m.isConnected ? m.getBoundingClientRect() : r,
            sc = scopeEl().getBoundingClientRect();
          return {
            x: (b.left + b.right) / 2,
            line: b,
            block: b,
            right: rowRight(m),
            fallback: 'room',
            avoid: (b.left + b.right) / 2 > (sc.left + sc.right) / 2 ? 'left' : 'right',
          };
        },
        how || 'alt'
      );
      return true;
    }

    // ---- the other modules: the setting, the single keys (the page core's registry: they need ayarlar-modulu), the Contents view
    // the settings: "Buttons shown at selected text", one switch per button (ui-template §10.4: a setting applied at once is a switch;
    // four choices in a segmented control broke §10.4, Gemini 35); the earlier one-row choice (notesButton) carried over once
    if (SP && SP.row) {
      if (SP.group)
        SP.group({
          id: 'general:selbuttons',
          tab: 'general',
          title: function () {
            return mt('Buttons shown at selected text');
          },
          note: false,
        });
      SP.row({
        key: 'noteButton',
        type: 'switch',
        group: SP.group ? 'general:selbuttons' : undefined,
        tab: 'general',
        default: true,
        label: function () {
          return '→ ' + mt('Sticky Note');
        },
        tip: function () {
          return mt('Shows “→ {name}” beside text you select: it keeps a note at that place', {
            name: mt('Sticky Note'),
          });
        },
      });
      SP.row({
        key: 'scratchButton',
        type: 'switch',
        group: SP.group ? 'general:selbuttons' : undefined,
        tab: 'general',
        default: true,
        showIf: function () {
          return !!doc.parts.scratch;
        },
        label: function () {
          return '→ ' + mt('Scratchpad');
        },
        tip: function () {
          return mt('Shows “→ {name}” beside text you select: it adds the text with its place to the Scratchpad', {
            name: mt('Scratchpad'),
          });
        },
      });
      // the note preview: how it opens and where (the page core's popover; default: on hover, right of the icons)
      if (SP.group)
        SP.group({
          id: 'general:notepreview',
          tab: 'general',
          title: function () {
            return mt('Note Preview');
          },
          note: false,
        });
      SP.row({
        key: 'notePreviewOpen',
        type: 'segmented',
        group: SP.group ? 'general:notepreview' : undefined,
        tab: 'general',
        default: 'hover',
        label: function () {
          return mt('Opens on');
        },
        tip: function () {
          return mt('Decides when a sticky note shows its first lines, so that it appears only when you want it');
        },
        options: function () {
          return [
            ['hover', mt('Hover')],
            ['alt', mt('Hover with {k}', { k: ALT })],
          ];
        },
      });
      if (SP.on)
        SP.on('notePreviewOpen', function () {
          drawMarks();
        }); // the icons' tooltip says how the preview opens
      SP.row({
        key: 'notePreviewPlace',
        type: 'segmented',
        group: SP.group ? 'general:notepreview' : undefined,
        tab: 'general',
        default: 'right',
        label: function () {
          return mt('Position');
        },
        tip: function () {
          return mt(
            "Decides where a sticky note's first lines show, so that they do not cover the line you are reading; Auto: on the side of the icon with the most room"
          );
        },
        options: function () {
          return [
            ['auto', mt('Auto')],
            ['right', mt('Right')],
            ['below', mt('Below')],
            ['above', mt('Above')],
          ];
        },
      });
      var oldK =
        SP.storageKey && SP.storageKey('noteButton')
          ? SP.storageKey('noteButton').replace(/noteButton$/, 'notesButton')
          : null;
      if (oldK && SP.migrate) {
        var mg = {};
        mg[oldK] = function (raw) {
          var v;
          try {
            v = JSON.parse(raw);
          } catch (e) {
            v = raw;
          }
          return {
            noteButton: !(v === 'scratch' || v === 'none' || v === false),
            scratchButton: !(v === 'notes' || v === 'none' || v === false),
          };
        };
        SP.migrate(mg);
      }
    }
    PC.keys.add(
      's',
      function () {
        noteHere();
      },
      {
        id: 'stickyNote',
        label: function () {
          return mt('Keep a sticky note at the marked text, or at the line under the pointer');
        },
        owner: 'notlar-modulu',
      }
    );
    // Clear This File's Browser Data… names the notes it deletes (Claude H2)
    if (SP && SP.pageData)
      SP.pageData({
        keys: [KEY, KEY + '.unreadable'],
        label: function () {
          return notes.length === 1 ? mt('1 sticky note') : mt('{n} sticky notes', { n: notes.length });
        },
      });
    if (PC.keys.info) {
      PC.keys.info(
        ALT + ' ← ↑ → ↓',
        function () {
          return mt('Move the note icon');
        },
        { owner: 'notlar-modulu' }
      );
      PC.keys.info(
        ALT,
        function () {
          return mt('Show the first lines of the note icon under the pointer or with the focus');
        },
        { owner: 'notlar-modulu' }
      );
    }
    PC.onLang(function () {
      drawLists();
      drawMarks();
      relabelWin();
    });
    // the display language changed while a note's window is open (in another open page): its words are written again; what is typed (kept at every
    // key), the caret, the focus and the window's place and size stay
    function relabelWin() {
      if (!dlg || !dlg.open || !cur || doneT) return;
      var ta = dlg.querySelector('textarea'),
        a = document.activeElement,
        inside = dlg.contains(a),
        all = function () {
          return Array.prototype.slice.call(dlg.querySelectorAll('button, textarea'));
        },
        at = inside ? all().indexOf(a) : -1;
      var sel = [ta.selectionStart, ta.selectionEnd, ta.scrollTop],
        css = dlg.style.cssText,
        side = winSide,
        manual = winManual,
        y = scrollY;
      edit(cur.id);
      dlg.style.cssText = css;
      winSide = side;
      winManual = manual;
      sideLabel();
      window.scrollTo({ top: y, behavior: 'instant' });
      ta = dlg.querySelector('textarea');
      ta.setSelectionRange(sel[0], sel[1]);
      ta.scrollTop = sel[2];
      var f = inside ? all()[at] : a;
      if (f && f !== ta) {
        if (f === document.body || !f.focus) ta.blur();
        else f.focus({ preventScroll: true });
      }
    }
    // Clear This File's Browser Data… (the page core's 'clear' event); the notes file in a chosen folder stays as it is and is read again before
    // the next write (NotesDoc)
    if (PC.onClear)
      PC.onClear(function (info) {
        if (info.keys && info.keys.indexOf(KEY) < 0) return;
        emptied();
        drawMarks();
        drawLists();
        if (CP && CP.refresh) CP.refresh();
      });
    function contentsView() {
      if (!CP || !CP.addView) return;
      CP.addView({
        id: 'notes',
        title: function () {
          return mt('Sticky Notes');
        },
        render: function (el) {
          list(el);
        },
      });
      CP.add({
        id: 'pnt-notes',
        title: function () {
          return mt('Sticky Notes');
        },
        count: function () {
          return notes.length;
        },
        countLabel: function () {
          return notes.length === 1 ? mt('1 note') : mt('{n} notes', { n: notes.length });
        },
        order: 50,
        onSelect: function () {
          CP.show('notes');
        },
      });
    }
    contentsView();

    // ---- keeping the marks in place
    var rt = 0,
      dt = 0;
    function later() {
      clearTimeout(rt);
      rt = setTimeout(function () {
        resolveAll();
      }, 250);
    }
    addEventListener('resize', function () {
      clearTimeout(dt);
      dt = setTimeout(drawMarks, 100);
    });
    function start() {
      resolveAll();
      drawLists();
      doc.restore().then(function () {
        resolveAll();
        drawLists();
      });
      if (cfg.list) list(typeof cfg.list === 'string' ? document.querySelector(cfg.list) : cfg.list);
      // a host without a list on the page (cfg.list): a list of the module's own after the text, seen only in print
      var pbox = null,
        printed = function () {
          var on = lists.filter(function (el) {
            return !el.closest('.cpm-panel, .pnt-print');
          });
          if (cfg.list) return on;
          if (!pbox) {
            pbox = document.createElement('section');
            pbox.className = 'pnt-print';
            pbox.innerHTML = '<h2></h2><div></div>';
          }
          if (!pbox.isConnected) {
            scopeEl().appendChild(pbox);
            list(pbox.lastChild);
          }
          pbox.firstChild.textContent = mt('Sticky Notes');
          return [pbox];
        };
      if (PR && PR.part)
        PR.part({
          id: 'notes',
          label: function () {
            return mt('Sticky Notes');
          },
          tip: function () {
            return mt('Prints your sticky notes with the text they stand at');
          },
          elements: printed,
          default: true,
          order: 40,
          // which place each card belongs to: a range of the page (This Section) prints with its own notes
          rows: function () {
            var out = [];
            printed().forEach(function (el) {
              el.querySelectorAll('.pnt-card, .pnt-lost-h, .pnt-hint').forEach(function (c) {
                var r = ranges[c.dataset.id],
                  x = r && r.startContainer;
                out.push([c, x ? (x.nodeType === 1 ? x : x.parentElement) : null]);
              });
            });
            return out;
          },
          when: function () {
            return notes.length > 0;
          },
        });
      if (window.MutationObserver)
        new MutationObserver(function (ms) {
          if (
            ms.every(function (m) {
              var t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
              return t && t.closest && t.closest('.pnt-layer, .pnt-list, .pnt-fly, .pnt-plus, .fnd-bar, .pnt-dlg');
            })
          )
            return;
          later();
        }).observe(scopeEl(), {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ['hidden', 'open', 'class'],
        });
      if (window.ResizeObserver)
        new ResizeObserver(function () {
          clearTimeout(dt);
          dt = setTimeout(drawMarks, 60);
        }).observe(scopeEl());
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();

    var api = {
      add: function (rangeOrNull, text) {
        return add(rangeOrNull, text);
      },
      addAt: addAtBlock,
      edit: edit,
      remove: remove,
      go: go,
      notes: function () {
        return notes.slice();
      },
      list: list,
      markdown: function () {
        return doc.markdown();
      },
      fileName: doc.fileName,
      fileRef: function () {
        return '../notes/' + doc.fileName();
      }, // for the AI bridge record: extra.my_notes_file (relative to ai/)
      resetIcon: resetIcon,
      resetIcons: resetIcons,
      number: numOf,
      colors: COLOR_IDS.slice(),
      chooseFolder: doc.choose,
      resume: doc.resume,
      folderState: doc.state,
      write: doc.write,
      load: doc.load,
      doc: doc,
      toScratch: toScratch,
      refresh: function () {
        resolveAll();
        drawLists();
        return api;
      },
      redraw: drawMarks,
      selection: selRange,
      // both buttons for another module's row at the marked text (the AI bridge's barExtras), each with its switch (Settings > General)
      barExtras: function () {
        var on = function (k) {
            return !(SP && SP.get && SP.get(k) === false);
          },
          out = [];
        if (on('noteButton')) out.push(api.barExtra());
        if (doc.parts.scratch && on('scratchButton'))
          out.push({
            label: '→ ' + mt('Scratchpad'),
            title: mt('Adds the marked text with its place to the Scratchpad ({key:scratchpad})'),
            run: function (x) {
              toScratch(x && x.range);
            },
          });
        return out;
      },
      barExtra: function () {
        return {
          label: '→ ' + mt('Sticky Note'),
          title: mt('Keeps a note at the marked place ({key:stickyNote})'),
          show: function () {
            return true;
          },
          run: function (x) {
            add(x && x.range ? x.range : null);
          },
        };
      },
      text: mt,
      lang: lang,
      storageKey: KEY,
    };
    return api;
  }

  return { create: create, TEXT: TEXT, icon: icon, COLORS: COLORS, version: VERSION };
})();
