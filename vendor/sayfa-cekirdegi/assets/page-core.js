// page-core.js - the page core of the shared page modules (sayfa-cekirdegi skill): what several modules of a single-file HTML tool do
// alike, written once. The text table ([[en, tr, de]], T, the display language and its change), notices (durations §10.10, Undo,
// ⌘ Z, the Notices setting, at most three with Undo), dialogs (name, Esc, focus back, outside click by the kind of window §10.8), the
// popover (a box opened over the text by hover, ⌥, double-click, a key or a double tap; WCAG 1.4.13),
// light dismiss of panels and menus (a press that starts AND ends outside), one panel at a time, and the single-key shortcut
// registry (conflicts, paused in text fields, menus and dialogs, the Single-key shortcuts switch, the "?" list). One global:
// PageCore; a second copy on the page (every module's head() brings it) leaves the first in place. The popover is placed by Floating UI
// (MIT, assets/floating-ui.min.js, inlined by head() before this file: the global FloatingUIDOM); no network.
// API: the skill's README.md; the rules: arayuz-tasarimi skill, references/ui-template.md (§10.8, §10.9, §10.10, §10.13).
var PageCore =
  window.PageCore ||
  (function () {
    'use strict';
    var VERSION = '1.25.0';
    var TEXT = []; // the core's own strings [[en, tr, de]] (page-core-text.json, pushed by head())
    var MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    var ICONS = { close: '<path d="M4 4l8 8M12 4l-8 8"/>' };
    function icon(n, cls) {
      return (
        '<svg class="' +
        (cls || 'pc-ic') +
        '" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor"' +
        ' stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
        (ICONS[n] || '') +
        '</svg>'
      );
    }
    function esc(s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }
    // {name} from vars; {key:id} is the key registered under that id as it is shown ("S", "⇧ S", ","): a text never holds a key's letter,
    // so a host that changes or turns off a key changes every tooltip and help text with it; a key turned off takes its " (…)" with it
    function fill(x, v) {
      var s = String(x);
      if (s.indexOf('{key:') >= 0)
        s = s.replace(/( ?\()?\{key:([\w.]+)\}(\))?/g, function (m, a, id, b) {
          var k = keyShownId(id);
          return k ? (a || '') + k + (b || '') : a && b ? '' : (a || '') + (b || '');
        });
      return s.replace(/\{(\w+)\}/g, function (m, k) {
        return v && k in v ? v[k] : m;
      });
    }
    function norm(l) {
      l = String(l || 'en')
        .slice(0, 2)
        .toLowerCase();
      return l === 'tr' || l === 'de' ? l : 'en';
    }
    function words(t) {
      return (String(t).trim().match(/\S+/g) || []).length;
    }
    // a percent-encoded text that may be malformed (a folder "100% Physics", a link "#100%"): what can be decoded is, the rest stays; in
    // Unicode NFC, so a file name reached in its decomposed form (macOS, NFD) gives the same storage key (Claude L18)
    function nfc(s) {
      return s.normalize ? s.normalize('NFC') : s;
    }
    function safeDecode(s) {
      s = String(s);
      try {
        return nfc(decodeURIComponent(s));
      } catch (e) {}
      return nfc(
        s.replace(/(?:%[0-9a-f]{2})+/gi, function (m) {
          try {
            return decodeURIComponent(m);
          } catch (e) {
            return m;
          }
        })
      );
    }
    // the page's path as the modules' storage keys use it ("<key>@<path>."), and the keys of an older form (not NFC) carried over once
    function pagePath() {
      return safeDecode(location.pathname || '');
    }
    // the page's path as older versions wrote it into their keys; '' when it is the same (a module with one key reads the older one once)
    function oldPath() {
      var raw;
      try {
        raw = decodeURIComponent(location.pathname || '');
      } catch (e) {
        raw = String(location.pathname || '');
      }
      return raw === pagePath() ? '' : raw;
    }
    function carryPageKeys(P) {
      var raw = oldPath();
      if (!raw) return 0;
      var a = P + '@' + raw + '.',
        b = P + '@' + pagePath() + '.';
      var n = 0;
      try {
        var ks = [];
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (k.indexOf(a) === 0) ks.push(k);
        }
        ks.forEach(function (k) {
          var to = b + k.slice(a.length);
          if (localStorage.getItem(to) == null) localStorage.setItem(to, localStorage.getItem(k));
          localStorage.removeItem(k);
          n++;
        });
      } catch (e) {}
      return n;
    }
    // ownName(o) -> Promise of a name: the file a page keeps in a folder it may share with other pages. The name comes from the page's title, so
    // two pages with one title meet in one file: when the file there is another page's, this page takes a name of its own beside it ("Title
    // (k3q8)_my notes.md"; the short code comes from its path) and never writes over the other's. o: name (the usual one), now (the one used so
    // far), page (its path), taken(name) -> true or a Promise of it: the file belongs to another page; renamed(name, was): the new name to
    // keep; suffix: the end of the name the code goes before (default: "_kind.ext"). Three tries, then the Promise is rejected
    function hash4(s) {
      var h = 5381;
      for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
      return h.toString(36).slice(0, 4);
    }
    function ownName(o) {
      var re = o.suffix || /(_[^_]*)?\.\w+$/;
      var own = function (n) {
        var tag = ' (' + hash4(o.page) + (n ? '-' + (n + 1) : '') + ')';
        return re.test(o.name)
          ? o.name.replace(re, function (m) {
              return tag + m;
            })
          : o.name + tag;
      };
      var step = function (name, n) {
        return Promise.resolve(o.taken(name)).then(function (t) {
          if (!t) return name;
          if (n >= 3) throw new Error('no free name for ' + o.name);
          var to = own(n);
          if (o.renamed) o.renamed(to, name);
          return step(to, n + 1);
        });
      };
      return step(o.now || o.name, 0);
    }
    // ---- the text of a place, each formula once. A KaTeX formula stands in the page twice (its MathML with the TeX for a screen reader,
    // and the drawn glyphs) and the drawn glyphs of a fraction come denominator first: textContent, a selection's text and innerText give it
    // two or three times over. plainText reads it from its MathML as one line: 0 < b < a, (a−b)/(d−a), e^x (the linear form of Unicode Technical
    // Note 28); {tex: true}: $…$ (a displayed one $$…$$) with the source TeX, as KaTeX's own copy-tex extension copies it
    // accents: over one letter a combining mark (ẑ, x̄), else the name ASCIIMath gives it (hat(vec z)); an arrow always by its name (vec b): its
    // combining mark U+20D7 is an empty box in the interface fonts (measured: San Francisco, Avenir Next, Helvetica, Georgia, Charter)
    var ACCENT = {
      '^': ['hat', '\u0302'],
      '¯': ['bar', '\u0304'],
      ˉ: ['bar', '\u0304'],
      '~': ['tilde', '\u0303'],
      '˙': ['dot', '\u0307'],
      '¨': ['ddot', '\u0308'],
      '\u20d7': ['vec'],
      '→': ['vec'],
    };
    // a relation stands between spaces, as it is drawn (0 < b < a), except in an index or a power (x_(n=1))
    var REL = '=<>≤≥≠≈≡≢∼≃≅≪≫∝→←↔⇒⇐⇔↦∈∉∋⊂⊃⊆⊇⟂∥≔≕≐',
      RELX = new RegExp('^[' + REL + ']$'),
      RELS = new RegExp(' ([' + REL + ']) ', 'g');
    function mathLine(m) {
      var kids = function (e) {
          return [].slice.call(e.children);
        },
        all = function (e) {
          return kids(e).map(f).join('');
        };
      var one = function (s) {
        return !s || /^(?:[\d.,]+|[\p{L}∞∂∇]\p{M}*[′″]*)$/u.test(s) ? s : '(' + s + ')';
      }; // a number or one letter needs no brackets
      var tight = function (s) {
        return s.replace(RELS, '$1').trim();
      };
      var up = function (b, s) {
          s = tight(s);
          return !s ? b : /^[′″‴*†]+$/.test(s) ? b + s : end(b) + '^' + one(s) + '\ue001';
        },
        lo = function (b, s) {
          s = tight(s);
          return !s || /^[⏟⏞]$/.test(s) ? b : end(b) + '_' + one(s) + '\ue001';
        };
      var end = function (b) {
        return b.replace(/\ue001$/, '');
      };
      function f(e) {
        if (!e) return ''; // a part an unfinished formula does not have (<mfrac> with one child)
        var k = kids(e),
          n = e.localName;
        switch (n) {
          case 'annotation':
          case 'annotation-xml':
          case 'mphantom':
            return '';
          case 'mi':
          case 'mn':
          case 'mo':
          case 'mtext':
          case 'ms': {
            var x = e.textContent.replace(/\u2061/g, '\ue001').replace(/[\u200b\u2062-\u2064]/g, '');
            return n === 'mo' && RELX.test(x) ? ' ' + x + ' ' : x;
          }
          case 'mspace':
            return parseFloat(e.getAttribute('width')) >= 1 ? ' ' : '';
          case 'mfrac':
            return '\ue000' + one(f(k[0])) + '/' + one(f(k[1])) + '\ue002';
          case 'msup':
            return up(f(k[0]), f(k[1]));
          case 'msub':
            return lo(f(k[0]), f(k[1]));
          case 'msubsup':
          case 'munderover':
            return up(lo(f(k[0]), f(k[1])), f(k[2]));
          case 'munder':
            return lo(f(k[0]), f(k[1]));
          case 'mover': {
            var o = f(k[1]).trim(),
              b = f(k[0]),
              a = ACCENT[o];
            if (e.getAttribute('accent') !== 'true') return up(b, o);
            return !a
              ? one(b) + o
              : a[1] && /^\p{L}$/u.test(b)
                ? b + a[1]
                : '\ue000' + a[0] + (/^\p{L}$/u.test(b) ? ' ' + b : '(' + b + ')') + '\ue001';
          }
          case 'msqrt':
            return '√' + one(all(e));
          case 'mroot':
            return one(f(k[1])) + '√' + one(f(k[0]));
          case 'mtable':
            return k
              .map(function (row) {
                return kids(row).map(f).join(' ').trim();
              })
              .join('; ');
          default:
            return k.length ? all(e) : '';
        }
      }
      // \ue000 … \ue001 around a name, a fraction (its end \ue002), an index: a space where a letter or a number touches it (q vec E, a/d q)
      return f(m)
        .replace(/([\p{L}\p{M}\p{N})′″])[\ue001\ue002]?\ue000/gu, '$1 ')
        .replace(/\ue001(?=[\p{L}\p{N}])|\ue002(?=[\p{L}\p{N}(])/gu, ' ')
        .replace(/[\ue000-\ue002]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    }
    function formulaText(el, tex, fn) {
      // el: .katex or a <math> of its own; fn(line, TeX, el): the caller's own form of it
      var html = el.querySelector('.katex-html'),
        m = el.localName === 'math' ? el : el.querySelector('math'),
        out,
        t = null;
      if (tex || fn) {
        var a = el.querySelector('annotation[encoding="application/x-tex"]');
        t = el.getAttribute('data-tex');
        if (t == null && a) t = a.textContent;
      }
      if (tex && t != null) {
        var d = el.closest('.katex-display') || (m && m.getAttribute('display') === 'block');
        out = d ? '\n$$' + t.trim() + '$$\n' : '$' + t.trim() + '$';
      }
      if (out == null) out = m ? mathLine(m) : html ? html.textContent.replace(/\u200b/g, '') : el.textContent;
      if (fn) out = fn(out, t, el);
      // punctuation the page set right behind the formula, into its drawn part (so that no line breaks before it): what the drawn part's end has
      // more than the MathML ("…)." after a formula in brackets); the end of a drawn fraction is its numerator, so the marks are counted
      if (m && html) {
        var sem = m.querySelector('semantics'),
          src = ((sem && sem.firstElementChild) || m).textContent,
          dr = html.textContent.replace(/\u200b/g, ''),
          run = (/[.,;:!?…)\]“”"»]+$/.exec(dr) || [''])[0],
          more = '';
        var cnt = function (t, c) {
          return t.split(c).length - 1;
        };
        for (var q = run.length - 1; q >= 0 && cnt(more, run[q]) < cnt(dr, run[q]) - cnt(src, run[q]); q--)
          more = run[q] + more;
        if (more) out = out.replace(/\n$/, '') + more + (/\n$/.test(out) ? '\n' : '');
      }
      return out;
    }
    // x: an element, a text node, a fragment or a Range (a formula it touches is taken whole). o: {tex, shown: only what is shown on the
    // screen, skip: a selector of parts left out, figures: a word: a figure, drawing or picture as "[Figure: caption]" (else its caption alone),
    // as: {selector: text => text} for parts written otherwise, formula: (line, TeX, element) => the text a formula stands as}. Blocks (by their tag, or drawn as one by the page's CSS) and <br> end a line, a block behind a text
    // starts one too (a list inside a list item), a table cell ends with a space; flat: on one line. A Range that lies wholly inside a part left out is read: the reader marked it
    var NOTEXT = 'script,style,noscript,template,svg,canvas',
      LINES =
        /^(?:address|article|aside|blockquote|dd|div|dl|dt|figcaption|figure|h[1-6]|hr|li|ol|p|pre|section|summary|table|tr|ul)$/;
    // an element the page's CSS draws as a line of its own (a label <span> or <b> set as a block above its text): it ends a line too, as in innerText
    function blockBox(n) {
      var d = getComputedStyle(n).display;
      return !!d && !/^(?:inline|contents|none|ruby|table-cell)/.test(d);
    }
    // whether what this node says begins with a block (the block itself, or an inline element around one): then it starts a line of its own
    function startsBlock(n) {
      while (n && n.nodeType === 1) {
        if (LINES.test(n.localName)) return true;
        n = n.firstElementChild === n.firstChild ? n.firstChild : null;
      }
      return false;
    }
    function flatText(s) {
      return String(s == null ? '' : s)
        .replace(/\s+/g, ' ')
        .trim();
    }
    function plainText(x, o) {
      if (x == null) return '';
      if (typeof x === 'string') return x;
      o = o || {};
      var R = typeof Range !== 'undefined' && x instanceof Range ? wholeFormulas(x) : null,
        root = R ? R.commonAncestorContainer : x,
        as = Object.keys(o.as || {});
      var up = root.nodeType === 1 ? root : root.parentElement,
        k = up && up.closest ? up.closest('.katex, math') : null;
      if (k) root = k.closest('.katex') || k;
      var inside = function (n) {
        var t = '';
        for (var i = n.firstChild; i; i = i.nextSibling) {
          var s = walk(i);
          if (s && startsBlock(i) && /\S[^\n]*$/.test(t) && s[0] !== '\n') t += '\n';
          t += s;
        }
        return t;
      };
      function walk(n) {
        if (R && !R.intersectsNode(n)) return '';
        if (n.nodeType === 3) {
          var v = n.nodeValue;
          if (R && n === R.endContainer) v = v.slice(0, R.endOffset);
          if (R && n === R.startContainer) v = v.slice(R.startOffset);
          return v;
        }
        if (n.nodeType !== 1) return n.nodeType === 11 ? inside(n) : '';
        if (o.skip && n !== root && n.matches(o.skip)) return '';
        if (o.shown) {
          var c = getComputedStyle(n);
          if (c.display === 'none' || c.visibility === 'hidden') return '';
        }
        if (o.figures && n.matches('figure,svg,canvas,img')) {
          var cap = n.localName === 'figure' ? n.querySelector('figcaption') : null,
            t = cap ? flatText(inside(cap)) : n.getAttribute('alt') || '',
            w = '[' + o.figures + (t ? ': ' + t : '') + ']';
          return n.localName === 'figure' ? '\n' + w + '\n' : ' ' + w + ' ';
        }
        if (n.matches(NOTEXT)) return '';
        if (n.localName === 'br') return '\n';
        if (n.localName === 'math' || n.classList.contains('katex')) return formulaText(n, o.tex, o.formula);
        var s = inside(n),
          own = false;
        as.forEach(function (q) {
          if (n.matches(q)) {
            s = o.as[q](s, n);
            own = true;
          }
        });
        if (!own && n !== root && s && !LINES.test(n.localName) && (n.previousSibling || n.nextSibling) && blockBox(n))
          return '\n' + s + '\n';
        return (
          s + (n !== root && LINES.test(n.localName) ? '\n' : n.localName === 'td' || n.localName === 'th' ? ' ' : '')
        );
      }
      var out = walk(root);
      return o.flat ? flatText(out) : out;
    }
    // the page's own parts of its text, said once for every module: textRules({skip: a selector of what is no text (a result mark, an answer
    // button), as: {selector: text => text} for parts written otherwise (a label "Looking for" with its colon)}). readText(x, o) is plainText with these rules and
    // without buttons, fields and the notes' icons: the text of a place for the AI, a note, a word's sentence
    var RULES = { skip: '', as: {} },
      NOREAD = 'button,select,textarea,input,output,.pnt-layer';
    function textRules(o) {
      if (o) RULES = { skip: o.skip || '', as: o.as || {} };
      return RULES;
    }
    function readText(x, o) {
      o = o || {};
      return plainText(
        x,
        Object.assign({}, o, {
          skip: [NOREAD, RULES.skip, o.skip].filter(Boolean).join(','),
          as: Object.assign({}, RULES.as, o.as || {}),
        })
      );
    }
    // a range with the formulas it starts or ends in taken whole (as KaTeX's copy-tex extension does)
    function wholeFormulas(range) {
      var r = range.cloneRange(),
        of = function (n) {
          var e = n.nodeType === 1 ? n : n.parentElement;
          return e ? e.closest('.katex') || e.closest('math') : null;
        },
        a = of(r.startContainer),
        z = of(r.endContainer);
      if (a) r.setStartBefore(a);
      if (z) r.setEndAfter(z);
      return r;
    }
    // the text nodes of a part of the page as the reader sees it, in order: for a module that looks a text up in the page and marks it (Find,
    // the sticky notes). Not the page's furniture (menus, panels, dialogs, fields, drawings) nor o.skip; of a formula only its drawn part.
    // o.base replaces the furniture list; o.accept(node) → false leaves a node out. header and aside are furniture at the edge of the page;
    // inside its main text they are read (HTML: an aside there is content beside the paragraph, a hint box, a note)
    var FURNITURE =
      'script, style, noscript, template, textarea, input, select, button, svg, nav, :is(header, aside):not(main *), dialog, [role=dialog], [role=menu], [role=search], ' +
      '.spm-panel, .pc-ns, .pc-pop, .cpm-panel, .cpm-chip, .fnd-bar';
    function textNodes(root, o) {
      o = o || {};
      var skip = (o.base || FURNITURE) + (o.skip ? ', ' + o.skip : ''),
        memo = new Map(),
        out = [];
      var ok = function (e) {
        var v = memo.get(e);
        if (v !== undefined) return v;
        var k = e.closest('.katex, math');
        v = k ? !!e.closest('.katex-html') && !k.closest(skip) : !e.closest(skip);
        memo.set(e, v);
        return v;
      };
      var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT),
        t;
      while ((t = w.nextNode()))
        if (t.parentElement && t.nodeValue && ok(t.parentElement) && (!o.accept || o.accept(t))) out.push(t);
      return out;
    }
    // a modal dialog is open (showModal): a non-modal one (show(), the note window beside the text) does not stop keys or Esc
    function isModal(d) {
      try {
        return d.matches(':modal');
      } catch (e) {
        return d.open && d.hasAttribute('aria-modal');
      }
    }
    function modalOpen() {
      try {
        return !!document.querySelector('dialog:modal');
      } catch (e) {
        return Array.prototype.some.call(document.querySelectorAll('dialog[open]'), isModal);
      }
    }
    // a shortcut as it is shown: combo('mod', 'Z') -> "⌘ Z" on a Mac, "Ctrl+Z" elsewhere; mods: mod (⌘ or Ctrl), ctrl, alt, shift
    function combo(mods, k) {
      var m = String(mods || '')
          .split(/[+ ]/)
          .filter(Boolean),
        mac = { mod: '⌘', ctrl: '⌃', alt: '⌥', shift: '⇧', meta: '⌘' },
        pc = { mod: 'Ctrl', ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', meta: 'Win' };
      var order = ['ctrl', 'alt', 'shift', 'mod', 'meta'];
      m.sort(function (a, b) {
        return order.indexOf(a) - order.indexOf(b);
      });
      return MAC
        ? m
            .map(function (x) {
              return mac[x] || x;
            })
            .concat([k])
            .join(' ')
        : m
            .map(function (x) {
              return pc[x] || x;
            })
            .concat([k])
            .join('+');
    }
    // a text field: a single key there is typing, not a command (ui-template.md §10.13)
    function editable(el) {
      if (!el || el.nodeType !== 1) return false;
      if (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
      return el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file|image)$/i.test(el.type);
    }

    // ================================================================ small helpers several modules need (ÖNERİ-523: one copy, here)
    // the theme set's ids (tema-modulu themes.css): the settings panel draws them, print knows the dark ones
    var THEMES = {
      light: ['original', 'ivory', 'paper', 'sepia', 'parchment', 'green', 'fresh', 'blue'],
      dark: ['night', 'quiet', 'gray', 'slate', 'calm', 'focus', 'ocean', 'forest'],
    };
    // download(name, text or Blob, type) -> Promise, kept when the browser has been given the file: it saves it into Downloads. One after the other, 300 ms apart:
    // Safari drops the first of two that begin in the same moment (measured in WebKit 01.01.2027: both arrive from 50 ms on). While one waits, the browser asks
    // before the page is left
    var DOWNS = [],
      downAt = 0,
      downT = 0;
    function waits(e) {
      e.preventDefault();
      e.returnValue = ''; // Safari before 18 asks only for this
    }
    function nextDown() {
      if (downT || !DOWNS.length) return;
      var left = downAt ? downAt + 300 - performance.now() : 0;
      if (left > 0) {
        addEventListener('beforeunload', waits);
        downT = setTimeout(function () {
          downT = 0;
          nextDown();
        }, left);
        return;
      }
      downAt = performance.now();
      var d = DOWNS.shift();
      if (!DOWNS.length) removeEventListener('beforeunload', waits);
      try {
        give(d.name, d.blob);
        d.done();
      } catch (e) {
        d.fail(e);
      }
      nextDown();
    }
    function download(name, data, type) {
      var blob =
        data instanceof Blob ? data : new Blob([String(data)], { type: type || 'text/markdown;charset=utf-8' });
      return new Promise(function (done, fail) {
        DOWNS.push({ name: name, blob: blob, done: done, fail: fail });
        nextDown();
      });
    }
    function give(name, blob) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      // the address stays while the browser may still ask whether the page may download
      setTimeout(function () {
        URL.revokeObjectURL(a.href);
      }, 40000);
      setTimeout(function () {
        a.remove();
      }, 1000);
    }
    // copy(text) -> Promise of true when the text is on the clipboard: execCommand's answer, else the Clipboard API's; the focus and the
    // marked text stay where they were; inside an open modal dialog the helper field goes into it (outside it is inert)
    function copy(text) {
      var was = document.activeElement,
        sel = window.getSelection(),
        keep = [],
        ok = false;
      for (var i = 0; sel && i < sel.rangeCount; i++) keep.push(sel.getRangeAt(i).cloneRange());
      var ta = document.createElement('textarea');
      ta.value = String(text);
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      (topModal() || document.querySelector('dialog[open]') || document.body).appendChild(ta);
      ta.select();
      try {
        ok = document.execCommand('copy');
      } catch (e) {}
      ta.remove();
      if (was && was !== document.body && was.focus) was.focus({ preventScroll: true });
      if (keep.length && sel) {
        sel.removeAllRanges();
        keep.forEach(function (r) {
          sel.addRange(r);
        });
      }
      if (ok) return Promise.resolve(true);
      if (navigator.clipboard && window.isSecureContext !== false)
        return navigator.clipboard.writeText(String(text)).then(
          function () {
            return true;
          },
          function () {
            return false;
          }
        );
      return Promise.resolve(false);
    }
    function topModal() {
      var all;
      try {
        all = document.querySelectorAll('dialog:modal');
      } catch (e) {
        all = [];
      }
      return all.length ? all[all.length - 1] : null;
    }
    // inertOthers(owner, on, keep): a panel that is modal on a phone makes the rest of the page inert (its own element, the notices, the
    // live region and dialogs stay usable); owner tells whose marks are taken back
    function inertOthers(owner, on, keep) {
      keep = [].concat(keep || []);
      Array.prototype.forEach.call(document.body.children, function (c) {
        if (
          keep.indexOf(c) >= 0 ||
          /^(SCRIPT|STYLE|DIALOG)$/.test(c.tagName) ||
          c.classList.contains('pc-ns') ||
          c.classList.contains('pc-live')
        )
          return;
        if (on) {
          if (!c.hasAttribute('inert')) {
            c.setAttribute('inert', '');
            c.dataset.pcInert = owner;
          }
        } else if (c.dataset.pcInert === owner) {
          c.removeAttribute('inert');
          delete c.dataset.pcInert;
        }
      });
    }
    // trapTab(box, e): Tab and ⇧ Tab go round inside box (a modal panel); true when the key was taken
    function trapTab(box, e) {
      if (e.key !== 'Tab' || !box) return false;
      var fs = Array.prototype.slice
        .call(
          box.querySelectorAll(
            'a[href], button, select, input, textarea, [tabindex], [contenteditable]:not([contenteditable="false"])'
          )
        )
        .filter(function (x) {
          return !x.disabled && x.tabIndex >= 0 && x.getClientRects().length;
        });
      if (!fs.length) return false;
      var k = fs.indexOf(document.activeElement);
      if (e.shiftKey && k <= 0) {
        e.preventDefault();
        fs[fs.length - 1].focus();
        return true;
      }
      if (!e.shiftKey && (k === fs.length - 1 || k < 0)) {
        e.preventDefault();
        fs[0].focus();
        return true;
      }
      return false;
    }
    // dragBox(e, how, handle, o): moving (how 'move') or resizing (n, s, e, w, ne, …) a floating window with the pointer from its title bar
    // or an edge; o.el the window, o.minW/o.minH, o.move({x, y, w, h}, how) on every step (the module clamps and applies), o.end(how)
    function dragBox(e, how, t, o) {
      if (e.button) return false;
      e.preventDefault();
      var r0 = o.el.getBoundingClientRect(),
        x0 = e.clientX,
        y0 = e.clientY,
        mw = o.minW || 0,
        mh = o.minH || 0;
      try {
        t.setPointerCapture(e.pointerId);
      } catch (er) {}
      var mv = function (ev) {
        var dx = ev.clientX - x0,
          dy = ev.clientY - y0,
          b = { x: r0.left, y: r0.top, w: r0.width, h: r0.height };
        if (how === 'move') {
          b.x += dx;
          b.y += dy;
        } else {
          if (how.indexOf('e') >= 0) b.w = Math.max(mw, r0.width + dx);
          if (how.indexOf('s') >= 0) b.h = Math.max(mh, r0.height + dy);
          if (how.indexOf('w') >= 0) {
            b.w = Math.max(mw, r0.width - dx);
            b.x = r0.right - b.w;
          }
          if (how.indexOf('n') >= 0) {
            b.h = Math.max(mh, r0.height - dy);
            b.y = r0.bottom - b.h;
          }
        }
        o.move(b, how);
      };
      var up = function () {
        t.removeEventListener('pointermove', mv);
        t.removeEventListener('pointerup', up);
        t.removeEventListener('pointercancel', up);
        if (o.end) o.end(how);
      };
      t.addEventListener('pointermove', mv);
      t.addEventListener('pointerup', up);
      t.addEventListener('pointercancel', up);
      return true;
    }

    // ================================================================ the text table and the display language
    // The display language: set by the settings module (its Display language row) or a host (PageCore.setLang); else <html lang>.
    var LANG = null,
      langHooks = [];
    function lang() {
      return LANG || norm(document.documentElement.lang || 'en');
    }
    function setLang(l) {
      var was = lang();
      LANG = l == null ? null : norm(l);
      if (lang() !== was)
        langHooks.slice().forEach(function (f) {
          try {
            f(lang());
          } catch (e) {
            console.error(e);
          }
        });
      if (lang() !== was) openTexts(was);
    }
    function onLang(f) {
      langHooks.push(f);
      return function () {
        var i = langHooks.indexOf(f);
        if (i >= 0) langHooks.splice(i, 1);
      };
    }
    // a string of a table [[en, tr, de]] in a language (the English text is the key), {name} filled from vars
    function T(table, s, vars, l) {
      return said(
        find(table, s, vars, l || lang()),
        l && norm(l) !== lang()
          ? null
          : function (x, v) {
              return find(table, s, v, x);
            },
        vars
      );
    }
    function find(table, s, vars, l) {
      var i = { tr: 1, de: 2 }[norm(l)] || 0;
      for (var k = 0; k < (table || []).length; k++) if (table[k][0] === s) return fill(table[k][i] || s, vars);
      return fill(s, vars);
    }

    // What the modules and the host said last, and how each text reads in another language: a notice or a dialog gets finished texts and is still open when the
    // display language changes. said(text, f, vars): f(language, vars, live) gives it again, vars with their own texts in that language; live: the display
    // language has changed, a module with a language of its own keeps to it. inLang(text, language): null when no table gave the text
    var SAID = new Map();
    function said(text, f, vars) {
      SAID.delete(text);
      if (!f || !text) return text;
      var own = {};
      Object.keys(vars || {}).forEach(function (k) {
        if (typeof vars[k] === 'string' && SAID.has(vars[k])) own[k] = SAID.get(vars[k]);
      });
      SAID.set(text, function (l, live) {
        var v = vars && Object.assign({}, vars);
        Object.keys(own).forEach(function (k) {
          v[k] = own[k](l, live);
        });
        return f(l, v, live);
      });
      if (SAID.size > 500) SAID.delete(SAID.keys().next().value);
      return text;
    }
    function inLang(text, l) {
      var f = SAID.get(text);
      return f ? f(norm(l)) : null;
    }
    // keepTexts(el): the texts standing in el (and its tooltips and names) are told again in a new display language while el is in the page; what a module
    // has changed since is left alone. Looked at again after the running step: a caller may still add a button
    var OPEN = [];
    function keepTexts(e) {
      var x = { el: e, parts: [] },
        add = function (node, attr) {
          var t = attr ? node.getAttribute(attr) : node.data,
            f = t && SAID.get(t.trim());
          if (
            f &&
            !x.parts.some(function (p) {
              return p.node === node && p.attr === attr;
            })
          )
            x.parts.push({ node: node, attr: attr, was: t, f: f });
        };
      OPEN = OPEN.filter(shownStill).concat(x);
      var look = function () {
        var w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        for (var n = w.nextNode(); n; n = w.nextNode())
          if (n.nodeType === 3) add(n);
          else
            ['title', 'aria-label', 'placeholder'].forEach(function (a) {
              if (n.hasAttribute(a)) add(n, a);
            });
      };
      look();
      Promise.resolve().then(look);
    }
    function shownStill(x) {
      return x.el.isConnected;
    }
    function openTexts(was) {
      OPEN = OPEN.filter(shownStill);
      OPEN.forEach(function (x) {
        x.parts.forEach(function (p) {
          if ((p.attr ? p.node.getAttribute(p.attr) : p.node.data) !== p.was) return;
          var t = p.was.trim(),
            s = p.f(lang(), true);
          SAID.set(s, p.f);
          p.was = p.was.replace(t, function () {
            return s;
          });
          if (p.attr) p.node.setAttribute(p.attr, p.was);
          else p.node.data = p.was;
        });
        if (x.parts.length && norm(x.el.getAttribute('lang') || was) === was && x.el.hasAttribute('lang'))
          x.el.setAttribute('lang', lang());
        if (x.el.classList.contains('pc-n')) fit(x.el);
      });
    }
    // a module's translator: its own table, the language from its cfg (a function or a code) or the page's
    function texts(table, cfg) {
      cfg = cfg || {};
      var L = function () {
        return typeof cfg.lang === 'function' ? norm(cfg.lang()) : cfg.lang ? norm(cfg.lang) : lang();
      };
      var mt = function (s, v) {
        return own(table, s, v);
      };
      function own(tb, s, v) {
        return said(
          find(tb, s, v, L()),
          function (l, v, live) {
            return find(tb, s, v, live ? L() : l);
          },
          v
        );
      }
      // a host's text: {en, tr, de}, a function of the language, a key of cfg.t or of cfg.texts ([[en, tr, de]]), else as it is
      mt.host = function (x, v) {
        if (x == null || x === false) return '';
        var k = typeof x;
        if (k !== 'function' && k !== 'object' && !cfg.t) return cfg.texts ? own(cfg.texts, x, v) : fill(x, v);
        var give = function (l, v, live) {
          if (live) l = L();
          if (k === 'function') return String(x(l));
          if (k === 'object') return fill(x[l] != null ? x[l] : x.en != null ? x.en : '', v);
          return String(cfg.t(x, v));
        };
        return said(give(L(), v), give, v);
      };
      mt.lang = L;
      return mt;
    }
    var ct = function (s, v) {
      return T(TEXT, s, v);
    };

    // ================================================================ one panel at a time (ui-template.md §10.9)
    var PANELS = [];
    var panels = {
      // el: the panel's element, or a function giving it: what opens from inside it (a menu) leaves it open
      add: function (close, el) {
        if (PANELS.indexOf(close) < 0) PANELS.push(close);
        if (el) close.panel = el;
        return panels;
      },
      remove: function (close) {
        var i = PANELS.indexOf(close);
        if (i >= 0) PANELS.splice(i, 1);
        return panels;
      },
      closeOthers: function (keep, from) {
        PANELS.slice().forEach(function (f) {
          var p = typeof f.panel === 'function' ? f.panel() : f.panel;
          if (f !== keep && !(from && p && p.contains(from)))
            try {
              f();
            } catch (e) {
              console.error(e);
            }
        });
        return panels;
      },
    };

    // ================================================================ light dismiss (§10.8): a panel, menu or box closes on a press that
    // starts AND ends outside it (a drag or a text selection that starts inside never closes it). o.inside: more elements (its button)
    // that count as inside; o.eat: the closing click does nothing else on the page (a function(e): only when it returns true);
    // o.when(): only while it returns true. el may be a function (an element drawn again). Only the primary button counts: a right-click
    // outside neither closes nor eats the next click (Gemini 13); a notice and a modal dialog count as inside, a non-modal window does not
    function lightDismiss(el0, close, o) {
      o = o || {};
      var downOut = false,
        eatT = 0,
        el = function () {
          return typeof el0 === 'function' ? el0() : el0;
        };
      var inside = function (e) {
        var E = el(),
          p = e.composedPath ? e.composedPath() : [e.target],
          els = [E].concat(typeof o.inside === 'function' ? o.inside() : o.inside || []);
        return (
          els.some(function (x) {
            return x && p.indexOf(x) >= 0;
          }) ||
          p.some(function (n) {
            return (
              n.nodeType === 1 &&
              n !== E &&
              !(E && n.contains(E)) &&
              (n.classList.contains('pc-ns') || (n.tagName === 'DIALOG' && n.open && isModal(n)))
            );
          })
        );
      };
      var primary = function (e) {
        return (e.button == null || e.button === 0) && e.isPrimary !== false;
      };
      var active = function () {
        var E = el();
        return (o.when ? o.when() : true) && !!E && E.isConnected && !E.hidden;
      };
      var down = function (e) {
        eatT = 0;
        downOut = primary(e) && active() && !inside(e);
      }; // a new press: a click that never came is not eaten later
      var up = function (e) {
        // a focus change on the press may have closed it already: the click is still eaten
        var ok = downOut && primary(e) && !inside(e);
        downOut = false;
        if (!ok) return;
        if (o.eat && (typeof o.eat !== 'function' || o.eat(e))) eatT = Date.now();
        if (active()) close(e);
      };
      var click = function (e) {
        var t = eatT;
        eatT = 0;
        if (t && e.detail > 0 && Date.now() - t < 1000) {
          e.stopPropagation();
          e.preventDefault();
        }
      }; // a keyboard click (detail 0) is never eaten
      document.addEventListener('pointerdown', down, true);
      document.addEventListener('pointerup', up, true);
      document.addEventListener('click', click, true);
      return function () {
        document.removeEventListener('pointerdown', down, true);
        document.removeEventListener('pointerup', up, true);
        document.removeEventListener('click', click, true);
      };
    }

    // ================================================================ dialogs (§10.9, §10.8)
    // wireDialog(d, o): a module's own <dialog> gets the shared behaviour: an accessible name (aria-labelledby its first heading, an id
    // made when it has none), the focus back to the element that had it when the dialog opened, and the outside click by its kind:
    // 'choice' (only choices: closes like Cancel), 'view' (only shows something: closes), 'typed' (the reader typed something: never)
    var DN = 0;
    function nameDialog(d) {
      if (d.hasAttribute('aria-labelledby') && document.getElementById(d.getAttribute('aria-labelledby'))) return;
      var h = d.querySelector('h1, h2, h3, [data-dialog-title]');
      if (!h) return;
      if (!h.id) h.id = 'pc-dh-' + ++DN;
      d.setAttribute('aria-labelledby', h.id);
    }
    function wireDialog(d, o) {
      o = o || {};
      if (d._pc) {
        d._pc.o = o;
        return d;
      }
      var st = (d._pc = { o: o, back: null, downOut: false });
      var out = function (e) {
        var r = d.getBoundingClientRect();
        return (
          e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        );
      };
      d.addEventListener('pointerdown', function (e) {
        st.downOut = out(e);
      });
      d.addEventListener('click', function (e) {
        var ok = st.downOut && out(e);
        st.downOut = false;
        if (!ok) return;
        var k = st.o.kind || 'choice';
        if (k === 'typed') return;
        if (st.o.onOutside) st.o.onOutside();
        else if (k === 'choice' && st.o.onCancel) st.o.onCancel();
        else d.close('');
      });
      var show = d.showModal;
      d.showModal = function () {
        if (!d.open) st.back = document.activeElement; // a dialog opened from a panel (Reset All Settings…) leaves the panel open beneath it
        nameDialog(d);
        show.call(d);
      };
      d.addEventListener('close', function () {
        var b = st.o.returnFocus || st.back;
        st.back = null;
        setTimeout(function () {
          if (d.open) return;
          var a = document.activeElement;
          if (b && b.isConnected && b.focus && (!a || a === document.body || d.contains(a)))
            b.focus({ preventScroll: true });
        }, 0);
      });
      return d;
    }
    // dialog(o): a small dialog of its own: {title, html (body), buttons [[value, label, class?]], kind, className, lang, onClose(value)}
    function dialog(o) {
      o = o || {};
      var d = document.createElement('dialog');
      d.className = 'pc-dlg' + (o.className ? ' ' + o.className : '');
      if (o.lang) d.setAttribute('lang', o.lang);
      d.innerHTML =
        '<form method="dialog"><h2></h2><div class="pc-dlgbody"></div><div class="pc-dlgb">' +
        (o.buttons || [['close', ct('Close')]])
          .map(function (b, i) {
            return (
              '<button value="' +
              esc(b[0]) +
              '"' +
              (b[2] ? ' class="' + esc(b[2]) + '"' : '') +
              (i === 0 ? ' autofocus' : '') +
              '>' +
              esc(b[1]) +
              '</button>'
            );
          })
          .join('') +
        '</div></form>';
      d.querySelector('h2').textContent = o.title || '';
      d.querySelector('.pc-dlgbody').innerHTML = o.html || '';
      document.body.appendChild(d);
      keepTexts(d);
      wireDialog(d, {
        kind: o.kind || 'choice',
        onCancel: function () {
          d.close('cancel');
        },
      });
      d.addEventListener('close', function () {
        var v = d.returnValue;
        setTimeout(function () {
          d.remove();
        }, 0);
        if (o.onClose)
          try {
            o.onClose(v);
          } catch (e) {
            console.error(e);
          }
      });
      d.returnValue = '';
      d.showModal();
      return d;
    }

    // ================================================================ notices (§10.10): at the bottom; ✕ closes; a new short notice takes
    // the place of the last one, each notice with Undo keeps its own (at most three); the time stops while the pointer, the focus or a
    // touch is on it and while the tab is hidden, afterwards at least 3 s are left; ⌘ Z / Ctrl Z takes the newest Undo. The Notices
    // setting (the settings module): 'standard' (4 s + 0.4 s a word, at most 10 s; longer text stays), 'longer' (double, at most 20 s),
    // 'closed' (every notice stays until closed)
    var MODE = 'standard',
      ns = null,
      live = null,
      plain = null,
      acts = [],
      others = [];
    function noticeMs(text, mode, stay) {
      var ms = 4000 + 400 * words(text);
      if (stay || mode === 'closed' || ms > 10000) return Infinity;
      return mode === 'longer' ? Math.min(20000, ms * 2) : ms;
    }
    // while a modal dialog is open everything outside it is inert (HTML): the notices and the live region go into it and come back to the
    // page when it closes, so a notice shown over it can be read, heard and pressed (Claude L7)
    function nsEl() {
      if (!ns) {
        ns = document.createElement('div');
        ns.className = 'pc-ns';
      }
      toTop(ns);
      toTop(liveEl());
      return ns;
    }
    function toTop(n) {
      var host = topModal() || document.body;
      if (!n || n.parentNode === host) return;
      host.appendChild(n);
      if (host !== document.body && !host._pcNs) {
        host._pcNs = true;
        host.addEventListener('close', function () {
          host._pcNs = false;
          [ns, live].forEach(function (x) {
            if (x && x.parentNode === host) document.body.appendChild(x);
          });
        });
      }
    }
    // the screen reader hears a notice from a live region that was there, empty, before it (APG live regions; a region made in the same
    // step as its text is often not read; Gemini 28); the notices themselves with their buttons are not inside it
    function liveEl() {
      if (!document.body) return null;
      if (!live || !live.isConnected) {
        live = document.createElement('div');
        live.className = 'pc-live';
        live.setAttribute('role', 'status');
        live.setAttribute('aria-live', 'polite');
        document.body.appendChild(live);
      }
      return live;
    }
    // say(text, {lang}): for a screen reader only, what a control's own place shows and does not announce (a slider at rest); one said before it was read is replaced
    function say(text, o) {
      var l = liveEl();
      if (!l) return;
      toTop(l);
      l.textContent = '';
      if (o && o.lang) l.lang = o.lang;
      else l.removeAttribute('lang');
      setTimeout(function () {
        l.textContent = String(text);
      }, 60);
    }
    if (document.body) liveEl();
    else document.addEventListener('DOMContentLoaded', liveEl);
    function timer(n, ms, done) {
      var why = {},
        left = ms,
        at = 0,
        t = 0,
        off = false,
        paused = false;
      function held() {
        return why.p || why.f || why.t || document.hidden;
      }
      function stop() {
        if (t) {
          clearTimeout(t);
          t = 0;
          left = Math.max(0, left - (Date.now() - at));
        }
      }
      function go() {
        if (off || t || left === Infinity || held()) return;
        at = Date.now();
        t = setTimeout(function () {
          t = 0;
          off = true;
          done();
        }, left);
      }
      function upd() {
        if (held()) {
          stop();
          paused = true;
        } else if (paused) {
          paused = false;
          if (left !== Infinity) left = Math.max(left, 3000);
          go();
        }
      }
      var h = function (k, v) {
        return function (e) {
          if (k === 'f' && !v && e.relatedTarget && n.contains(e.relatedTarget)) return;
          why[k] = v;
          upd();
        };
      };
      n.addEventListener('pointerenter', h('p', true));
      n.addEventListener('pointerleave', h('p', false));
      n.addEventListener('focusin', h('f', true));
      n.addEventListener('focusout', h('f', false));
      n.addEventListener('touchstart', h('t', true), { passive: true });
      n.addEventListener('touchend', h('t', false));
      n.addEventListener('touchcancel', h('t', false));
      document.addEventListener('visibilitychange', upd);
      if (held()) paused = true;
      go();
      return {
        stop: function () {
          off = true;
          stop();
          document.removeEventListener('visibilitychange', upd);
        },
        left: function () {
          return t ? left - (Date.now() - at) : left;
        },
      };
    }
    // notify(text, {undo, undoLabel, action: {label, run}, stay, ms, lang, focus, returnFocus, onClose(why)}) -> {el, close, left, action}
    // Three kinds keep their places apart: a notice with Undo (at most three; ⌘ Z takes the newest), one with another button (Open in a
    // New Tab, Download; at most three; ⌘ Z never presses it, Gemini 5), and a plain one (a new plain notice takes the place of the last
    // short one; a plain notice that stays, an error, is not replaced by a short one, Gemini 23)
    // a notice whose buttons leave its text a column under 200 px, on more than one line, has them under the text (class pc-low); one that fits stays on its line.
    // Asked again when its width or its buttons change (the phone turned, a host that adds a second button)
    function fit(n) {
      var t = n.querySelector('.pc-nt');
      n.classList.remove('pc-low');
      if (n.querySelector('.pc-na') && t.offsetWidth < 200 && t.offsetHeight > 28) n.classList.add('pc-low');
    }
    function notify(text, o) {
      o = o || {};
      var box = nsEl(),
        n = document.createElement('div'),
        l = o.lang || lang();
      var act = o.undo
        ? { label: o.undoLabel || T(TEXT, 'Undo', null, l), run: o.undo }
        : o.action
          ? { label: o.action.label, run: o.action.run }
          : null;
      n.className = 'pc-n';
      n.setAttribute('lang', l);
      n.innerHTML =
        '<span class="pc-nt"></span>' +
        (act ? '<button type="button" class="pc-na"></button>' : '') +
        '<button type="button" class="pc-nx" aria-label="' +
        esc(T(TEXT, 'Close notice', null, l)) +
        '" title="' +
        esc(T(TEXT, 'Closes the notice', null, l)) +
        '">' +
        icon('close') +
        '</button>';
      n.querySelector('.pc-nt').textContent = text;
      if (act) {
        var ab = n.querySelector('.pc-na');
        ab.textContent = act.label;
        if (o.undo) ab.title = T(TEXT, 'Takes back what was just done ({k})', { k: MAC ? '⌘ Z' : 'Ctrl+Z' }, l);
      }
      // the Notices setting applies to a given time too (Until Closed, Longer; Gemini 28)
      var ms =
          o.ms != null
            ? o.stay || MODE === 'closed'
              ? Infinity
              : MODE === 'longer'
                ? Math.min(20000, o.ms * 2)
                : o.ms
            : noticeMs(String(text) + (act ? ' ' + act.label : ''), MODE, o.stay),
        h = null,
        handle;
      function done(why) {
        // out of the lists first, also when the host took the notice out of the page itself: a notice left in them while gone from the
        // page made "at most three" loop for ever (the page froze when a fourth notice with Undo came)
        if (plain === handle) plain = null;
        [acts, others].forEach(function (a) {
          var i = a.indexOf(handle);
          if (i >= 0) a.splice(i, 1);
        });
        if (!n.isConnected) {
          if (h) h.stop();
          return;
        }
        if (h) h.stop();
        var hadFocus = n.contains(document.activeElement);
        if (ro) ro.disconnect();
        n.remove();
        if (hadFocus && o.returnFocus && o.returnFocus.focus) o.returnFocus.focus();
        if (o.onClose)
          try {
            o.onClose(why || 'closed');
          } catch (e) {
            console.error(e);
          }
      }
      handle = {
        el: n,
        ms: ms,
        undo: !!o.undo,
        close: function (why) {
          done(why || 'closed');
        },
        left: function () {
          return h ? h.left() : ms;
        },
        action: act
          ? function () {
              done('action');
              act.run();
            }
          : null,
      };
      n.querySelector('.pc-nx').addEventListener('click', function () {
        done('closed');
      });
      if (act)
        n.querySelector('.pc-na').addEventListener('click', function () {
          done('action');
          try {
            act.run();
          } catch (e) {
            console.error(e);
          }
        });
      if (o.undo) {
        acts.push(handle);
        while (acts.length > 3) acts[0].close('replaced');
      } else if (act || ms === Infinity) {
        others.push(handle);
        while (others.length > 3) others[0].close('replaced');
      } else {
        if (plain) plain.close('replaced');
        plain = handle;
      }
      n.classList.toggle('stay', ms === Infinity);
      box.appendChild(n);
      keepTexts(n);
      say(String(text));
      fit(n);
      var ro =
        act && window.ResizeObserver
          ? new ResizeObserver(function () {
              fit(n);
            })
          : null;
      if (ro) ro.observe(n.querySelector('.pc-nt'));
      h = timer(n, ms, function () {
        done('timeout');
      });
      // o.focus: a notice that asks for something (Resume Saving…) takes the focus to its button; Esc in it closes it
      n.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          done('closed');
        }
      });
      if (o.focus) {
        var fb = n.querySelector('.pc-na') || n.querySelector('.pc-nx');
        if (fb) fb.focus({ preventScroll: true });
      }
      return handle;
    }
    // ⌘ Z / Ctrl Z: the newest notice's Undo while the focus is not in a text field (a module's own ⌘ Z in its list stops the event first)
    document.addEventListener('keydown', function (e) {
      if (
        e.defaultPrevented ||
        !(e.metaKey || e.ctrlKey) ||
        e.shiftKey ||
        e.altKey ||
        String(e.key).toLowerCase() !== 'z' ||
        editable(e.target) ||
        !undoKey
      )
        return;
      var last = null;
      for (var i = acts.length - 1; i >= 0; i--)
        if (acts[i].undo && acts[i].el.isConnected && acts[i].action) {
          last = acts[i];
          break;
        }
      if (!last) return;
      e.preventDefault();
      last.action();
    });
    var undoKey = true;

    // ================================================================ single-key shortcuts (§10.13): a module registers a key with what it
    // does and its name; the same key twice is a conflict (the second is refused, with a warning). A key runs only while the Single-key
    // shortcuts switch is on: the settings module owns the switch (setEnabled); a page without it has none, so its keys stay off
    // unless the host registered them with {standalone: true}. Paused while the focus is in a text field, a menu, panel or dialog is
    // open (pause() hooks) or the host is busy
    // Every key has a name (o.id: stickyNote, scratchpad, find, contents, settings, shortcutList, noteWindow.goTo …): the host changes or
    // turns off any of them in one place at setup, keys.configure({stickyNote: 'x', scratchpad: false}); only the host does (the reader
    // has no such setting). System keys never change: Esc, Tab, Enter, the arrows and anything with ⌘ / Ctrl / ⌥. A key taken twice is
    // a conflict: the second is refused, kept in keys.conflicts(), said in the console, and on a page in development (keys.configure(map,
    // {dev: true}) or PageCore.dev = true) in a notice once the page has started
    // Two lists (the user's decision 28.12.2026; ui-template §10.13): SYSTEM keys no module or host takes as a page key: anything with
    // ⌘ / Ctrl / ⌥, Esc, Tab (⇧ Tab), the arrows, Enter, Space (it scrolls the page; play / pause only inside a player, a scoped key), Home,
    // End, Page Up, Page Down. FIXED keys keep one meaning everywhere: a page offering that function uses this key, and a page key of
    // another meaning on it is said at startup (console, the dev notice): / find, ? shortcutList, J / K next / previous item of a list,
    // N / P next / previous section or text, < / > slower / faster, "," settings. The meaning is the key's name (or its last part:
    // study.next); keys scoped to a window (the note window's P) are that window's
    var KEYS = [],
      INFO = [],
      ENABLED = null,
      pauses = [],
      keyHooks = [],
      KMAP = {},
      REFUSED = [],
      MISUSED = [];
    var FIXED = {
      '/': 'find',
      '?': 'shortcutList',
      j: 'nextItem',
      k: 'previousItem',
      n: 'next',
      p: 'previous',
      '<': 'slower',
      '>': 'faster',
      ',': 'settings',
    };
    function sysKey(k) {
      return (
        !k ||
        /^(Escape|Esc|Tab|Enter|ArrowLeft|ArrowRight|ArrowUp|ArrowDown| |Spacebar|Home|End|PageUp|PageDown)$/.test(k) ||
        /[⌘⌃⌥]|Ctrl|Meta|Cmd|Alt/.test(k)
      );
    }
    function misuse(x) {
      var m = FIXED[x.key];
      if (!m || x.scope || x.off) return;
      var id = x.id || '',
        last = id.split('.').pop();
      if (id === m || last === m) return;
      MISUSED.push({ id: id, key: x.key, meaning: m, owner: x.owner || '' });
      console.warn(
        'PageCore: the key "' +
          x.key +
          '" means ' +
          m +
          ' (ui-template §10.13); ' +
          (id || x.owner || 'a registration') +
          ' gives it another meaning'
      );
    }
    function shownOf(k) {
      if (k === 'Backspace') return '⌫';
      if (k === 'Delete') return MAC ? '⌦' : 'Del';
      if (k === ' ') return 'Space';
      if (k.length === 1 && k.toLowerCase() !== k.toUpperCase())
        return k === k.toUpperCase() ? combo('shift', k) : k.toUpperCase();
      return k;
    }
    function byId(id) {
      for (var i = 0; i < KEYS.length; i++) if (KEYS[i].id === id) return KEYS[i];
      return null;
    }
    function keyShownId(id) {
      var x = byId(id);
      return x && !x.off ? (x.shown && x.key === x.key0 ? x.shown : shownOf(x.key)) : '';
    }
    function taken(k, x) {
      return (
        KEYS.filter(function (y) {
          return y !== x && !y.off && y.key === k && !y.scope === !x.scope && (!x.scope || y.scope === x.scope);
        })[0] || null
      );
    }
    function refuse(x, other) {
      var r = { id: x.id || '', key: x.key, owner: x.owner || '', by: other.id || other.owner || '' };
      REFUSED.push(r);
      x.off = true;
      x.refused = true;
      console.warn(
        'PageCore: the key "' +
          x.key +
          '" of ' +
          (x.id || x.owner || 'a registration') +
          ' is taken by ' +
          (other.id || other.owner || 'another one') +
          '; it does not run'
      );
    }
    function hooks() {
      keyHooks.slice().forEach(function (f) {
        try {
          f();
        } catch (e) {
          console.error(e);
        }
      });
    }
    var keys = {
      add: function (k, fn, o) {
        o = o || {};
        // o.scope (an element or a function giving one): the key runs only while the focus is inside it (a window's own keys, ÖNERİ-524);
        // a scoped key may share its letter with a page key, it wins inside its scope. o.shown: how "?" shows the default key ("⌫")
        var x = {
          key: k,
          key0: k,
          fn: fn,
          id: o.id || '',
          label: o.label,
          tip: o.tip,
          owner: o.owner,
          standalone: !!o.standalone,
          scope: o.scope || null,
          shown: o.shown,
          off: false,
        };
        if (x.id && byId(x.id)) {
          console.warn('PageCore: the key name "' + x.id + '" is registered twice; the second was refused');
          return false;
        }
        if (!x.scope && sysKey(k)) {
          console.warn(
            'PageCore: "' +
              k +
              '" is a system key (Esc, Tab, Enter, Space, the arrows, Home, End, Page Up, Page Down, ⌘ / Ctrl / ⌥ keys); ' +
              (x.id || x.owner || 'a registration') +
              ' was refused'
          );
          return false;
        }
        if (x.id && x.id in KMAP && !sysKey(k)) {
          if (KMAP[x.id] === false) x.off = true;
          else x.key = KMAP[x.id];
        }
        var other = !x.off && taken(x.key, x);
        KEYS.push(x);
        if (other) {
          refuse(x, other);
          hooks();
          return false;
        }
        misuse(x);
        hooks();
        return true;
      },
      // the host's keys, once at setup (before or after the modules registered theirs): {id: 'a single key' | false (off) | null (default)}
      configure: function (map, opt) {
        if (opt && opt.dev) PageCore.dev = true;
        Object.keys(map || {}).forEach(function (id) {
          var v = map[id],
            x = byId(id);
          if (
            v != null &&
            v !== false &&
            (typeof v !== 'string' || sysKey(v) || (v.length !== 1 && !/^(Backspace|Delete|F\d{1,2})$/.test(v)))
          ) {
            console.warn(
              'PageCore: "' +
                v +
                '" cannot be the key of ' +
                id +
                " (one character; Esc, Tab, Enter, the arrows and ⌘ / Ctrl / ⌥ stay the system's)"
            );
            return;
          }
          if (x && sysKey(x.key0)) {
            console.warn('PageCore: ' + id + ' is a system key and stays ' + x.key0);
            return;
          }
          if (v == null) delete KMAP[id];
          else KMAP[id] = v;
          if (!x) return;
          x.key = v == null || v === false ? x.key0 : v;
          x.off = v === false;
          x.refused = false;
          REFUSED = REFUSED.filter(function (r) {
            return r.id !== id;
          });
          MISUSED = MISUSED.filter(function (r) {
            return r.id !== id;
          });
          var other = !x.off && taken(x.key, x);
          if (other) refuse(x, other);
          else misuse(x);
        });
        hooks();
        return keys;
      },
      key: function (id) {
        var x = byId(id);
        return x && !x.off ? x.key : '';
      },
      shown: function (id) {
        return keyShownId(id);
      },
      shownOf: shownOf,
      conflicts: function () {
        return REFUSED.slice();
      },
      misused: function () {
        return MISUSED.slice();
      },
      fixed: function () {
        var o = {};
        Object.keys(FIXED).forEach(function (k) {
          o[k] = FIXED[k];
        });
        return o;
      },
      system: sysKey,
      remove: function (k) {
        KEYS = KEYS.filter(function (x) {
          return x.key !== k && x.id !== k;
        });
        INFO = INFO.filter(function (x) {
          return x.key !== k;
        });
        return keys;
      },
      // a shortcut with ⌘, ⌃ or ⇧ that a module handles itself, only listed in "?" (ui-template §10.13: the list holds every key that
      // works on the page; Gemini 22): info(shown, label) with shown as combo() gives it ("⌃ ⌘ S", "⌘ P")
      info: function (shown, label, o) {
        o = o || {};
        INFO = INFO.filter(function (x) {
          return x.key !== shown;
        });
        INFO.push({ key: shown, label: label, owner: o.owner, info: true });
        keyHooks.slice().forEach(function (f) {
          try {
            f();
          } catch (e) {
            console.error(e);
          }
        });
        return keys;
      },
      infos: function () {
        return INFO.slice();
      },
      // [[key, name]]: the keys that run on this page now ("?" lists them); name: the label (a function of the language or a text)
      list: function () {
        return KEYS.filter(function (x) {
          return !x.off && keys.works(x);
        }).map(function (x) {
          return [x.key, typeof x.label === 'function' ? x.label(lang()) : x.label || ''];
        });
      },
      all: function () {
        return KEYS.filter(function (x) {
          return !x.off;
        });
      },
      count: function () {
        return KEYS.filter(function (x) {
          return !x.off;
        }).length;
      },
      works: function (x) {
        return ENABLED === true || (ENABLED === null && x.standalone);
      },
      setEnabled: function (v) {
        ENABLED = v == null ? null : !!v;
        return keys;
      },
      enabled: function () {
        return ENABLED;
      },
      pause: function (f) {
        pauses.push(f);
        return keys;
      },
      onChange: function (f) {
        keyHooks.push(f);
        return keys;
      },
    };
    document.addEventListener('keydown', function (e) {
      if (!KEYS.length || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      if (
        editable(document.activeElement) ||
        modalOpen() ||
        pauses.some(function (f) {
          try {
            return f();
          } catch (er) {
            return false;
          }
        })
      )
        return;
      // a letter is matched by the letter and ⇧, not by its case: Caps Lock does not turn N into ⇧ N (Claude L22)
      var k = e.key;
      if (k.length === 1 && k.toLowerCase() !== k.toUpperCase()) k = e.shiftKey ? k.toUpperCase() : k.toLowerCase();
      var a = document.activeElement,
        inScope = function (x) {
          var sc = typeof x.scope === 'function' ? x.scope() : x.scope;
          return !!(sc && a && sc.contains(a));
        };
      var hit =
        KEYS.filter(function (x) {
          return !x.off && x.key === k && x.scope && inScope(x);
        })[0] ||
        KEYS.filter(function (x) {
          return !x.off && x.key === k && !x.scope;
        })[0];
      if (!hit || !keys.works(hit)) return;
      e.preventDefault();
      try {
        hit.fn(e);
      } catch (er) {
        console.error(er);
      }
    });

    // the conflicts once the page has started (the modules registered their keys at their create()): a notice on a page in development
    function startCheck() {
      setTimeout(function () {
        if (!PageCore.dev) return;
        if (REFUSED.length)
          notify(
            'Key conflict: ' +
              REFUSED.map(function (r) {
                return r.id + ' (' + r.key + ') taken by ' + r.by;
              }).join(', '),
            { stay: true }
          );
        if (MISUSED.length)
          notify(
            'Key with a fixed meaning used otherwise: ' +
              MISUSED.map(function (r) {
                return r.key + ' (' + r.meaning + ') by ' + (r.id || r.owner);
              }).join(', '),
            { stay: true }
          );
      }, 0);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startCheck);
    else setTimeout(startCheck, 0);

    // ================================================================ the 'clear' event: "Clear This File's Browser Data…" (ayarlar-modulu)
    // removes what this browser keeps for the page; every module that keeps the reader's data in memory listens (onClear) and empties
    // it there too, drawing its part again without saving: else what stayed in memory was written back at the next save (the user's
    // report 28.12.2026). clear(info) fires it; info.keys: the storage keys removed
    var clearHooks = [];
    function onClear(f) {
      clearHooks.push(f);
      return function () {
        var i = clearHooks.indexOf(f);
        if (i >= 0) clearHooks.splice(i, 1);
      };
    }
    function clear(info) {
      clearHooks.slice().forEach(function (f) {
        try {
          f(info || {});
        } catch (e) {
          console.error(e);
        }
      });
      stored();
    }
    // the storage keys a module keeps for this page under a name of its own (the word cards' cards@<page>, the word lists' edits):
    // pageKeys.add(key or function giving keys); the settings module's Clear This File's Browser Data… removes them with the page's
    // own and names them in the 'clear' event, so no host has to know a module's keys (the review's #4, 28.12.2026)
    var PKEYS = [];
    var pageKeys = {
      add: function (k) {
        if (k && PKEYS.indexOf(k) < 0) PKEYS.push(k);
        return pageKeys;
      },
      list: function () {
        var out = [];
        PKEYS.forEach(function (k) {
          var v = typeof k === 'function' ? k() : k;
          [].concat(v || []).forEach(function (x) {
            if (x && out.indexOf(x) < 0) out.push(String(x));
          });
        });
        return out;
      },
    };

    // ================================================================ the other open tabs of this browser
    // onStored(fn) -> off: what stands in the browser's storage may have changed without this page: fn(e) with the 'storage' event of another tab, or fn(null, told):
    // look yourself (told: what record() said of its write, {key, oldValue, newValue}). Safari tells a page opened from a file (file://) nothing of another tab any
    // more once that page was loaded again, neither by the event nor by a BroadcastChannel (measured in WebKit 22625, 01.01.2027). So every page looks again when the reader comes back to it; what has not changed is not drawn again
    // stored(told): this page has just written something the other tabs should hear of: needed only where the event does not arrive, does nothing elsewhere
    // tabs(name, hear(data)) -> {say(data), close()}: a word to the other open tabs of this browser that use the same name, as over a BroadcastChannel; where that
    // is deaf, over Web Locks: every tab holds a lock of its own and is told by having it taken away; the word itself stands in the storage for a moment. hear()
    // without a word: another tab has come, or only rang
    var LOOKS = [],
      lookT = 0,
      TELL = null,
      tellT = 0;
    var DEAF =
      location.protocol === 'file:' &&
      /AppleWebKit/.test(navigator.userAgent) &&
      !/Chrom(e|ium)\//.test(navigator.userAgent) &&
      !!(navigator.locks && navigator.locks.query);
    function lookAll(e, told) {
      LOOKS.slice().forEach(function (f) {
        try {
          f(e || null, told || null);
        } catch (x) {
          console.error(x);
        }
      });
    }
    function lookSoon() {
      if (!lookT)
        lookT = setTimeout(function () {
          lookT = 0;
          lookAll(null);
        }, 0);
    }
    var looking = false;
    function onStored(fn) {
      LOOKS.push(fn);
      if (!looking) {
        looking = true;
        addEventListener('storage', function (e) {
          lookAll(e);
        });
        addEventListener('focus', lookSoon);
        addEventListener('pageshow', lookSoon);
        document.addEventListener('visibilitychange', function () {
          if (!document.hidden) lookSoon();
        });
      }
      if (DEAF && !TELL)
        TELL = tabs('stored', function (told) {
          if (told) return lookAll(null, told);
          lookSoon();
          setTimeout(lookSoon, 300); // as in tabs(): the ring may come before the value
        });
      return function () {
        var i = LOOKS.indexOf(fn);
        if (i >= 0) LOOKS.splice(i, 1);
      };
    }
    function stored(told) {
      if (!TELL) return;
      if (told) return TELL.say(told);
      if (tellT) return;
      tellT = setTimeout(function () {
        tellT = 0;
        TELL.say();
      }, 30);
    }
    function tabs(name, hear) {
      if (!DEAF) {
        var bc = null;
        try {
          bc = new BroadcastChannel('pc:' + name);
          bc.onmessage = function (e) {
            hear(e.data);
          };
        } catch (e) {}
        return {
          say: function (d) {
            if (bc)
              try {
                bc.postMessage(d);
              } catch (e) {}
          },
          close: function () {
            if (bc) bc.close();
            bc = null;
          },
        };
      }
      var all = 'pc.tab:' + name + ':',
        mine = all + Math.random().toString(36).slice(2),
        box = 'pc.said:' + name + ':', // each word under a key of its own: two tabs may speak in the same moment
        open = true,
        n = 0,
        end = null,
        peers = [],
        heard = said();
      function said() {
        // the words' keys, the oldest first; what a closed tab left behind goes
        var out = [];
        try {
          for (var i = localStorage.length - 1; i >= 0; i--) {
            var k = localStorage.key(i);
            if (k.indexOf(box) !== 0) continue;
            if (Math.abs(Date.now() - +k.slice(box.length).split(':')[0]) > 20000) localStorage.removeItem(k);
            else out.push(k);
          }
        } catch (e) {}
        return out.sort();
      }
      function take(l) {
        navigator.locks.request(l, { steal: true }, function () {}).catch(function () {});
      }
      // who else is there now
      function look(each) {
        navigator.locks.query().then(
          function (q) {
            peers = (q.held || [])
              .map(function (l) {
                return l.name;
              })
              .filter(function (l) {
                return l.indexOf(all) === 0 && l !== mine;
              });
            if (each) peers.forEach(each);
          },
          function () {}
        );
      }
      // what was said while no lock was held is read too: the lock comes back a moment after it was taken
      function listen(told) {
        if (!open) return;
        said().forEach(function (k) {
          if (heard.indexOf(k) >= 0) return;
          heard.push(k);
          var d;
          try {
            d = JSON.parse(localStorage.getItem(k));
          } catch (e) {}
          told = false;
          hear(d);
        });
        heard = heard.slice(-60);
        if (told) hear();
        look();
      }
      (function hold() {
        navigator.locks
          .request(mine, function () {
            listen(false);
            return new Promise(function (r) {
              end = r;
            });
          })
          .catch(function (e) {
            if (!open || !e || e.name !== 'AbortError') return;
            listen(true);
            // the ring may come before what the other tab wrote can be read here
            setTimeout(listen, 50);
            setTimeout(listen, 300);
            hold();
          });
      })();
      var line = {
        say: function (d) {
          if (d !== undefined) {
            var k = box + Date.now() + ':' + String(++n).padStart(6, '0') + ':' + mine.slice(all.length);
            heard.push(k);
            said();
            try {
              localStorage.setItem(k, JSON.stringify(d));
            } catch (e) {} // no room: the others are rung for without the word, and look themselves
            setTimeout(function () {
              try {
                localStorage.removeItem(k);
              } catch (e) {}
            }, 2000);
          }
          // those known are told at once: a page that is closing has no time to ask who is there
          var told = peers;
          told.forEach(take);
          look(function (l) {
            if (told.indexOf(l) < 0) take(l);
          });
        },
        close: function () {
          open = false;
          if (end) end();
        },
      };
      line.say(); // the others know of this tab from now on
      return line;
    }

    // Safari gives a button no focus when it is clicked with the mouse, and takes it away from where it was: then Esc in the dialog the button opened could not give
    // it back, and Enter went nowhere. The button gets it, as in the other browsers; not where the page kept the focus on purpose (a formatting button beside the
    // text: its mousedown is taken), and not after a touch (the keyboard on the screen would close)
    var pressed = null;
    addEventListener(
      'mousedown',
      function (e) {
        pressed = e;
      },
      true
    );
    addEventListener(
      'click',
      function (e) {
        var p = pressed,
          b;
        pressed = null;
        if (!p || !e.detail || p.defaultPrevented || e.button || e.pointerType === 'touch' || !e.target.closest) return;
        b = e.target.closest('button,a[href],summary,input,select,[tabindex]');
        if (!b || b.disabled || b.contains(document.activeElement) || !b.contains(p.target)) return;
        b.focus({ preventScroll: true, focusVisible: false });
      },
      true
    );

    // ================================================================ record(key, o): one JSON value of the reader's (notes, answers, cards)
    // in the browser's storage, safe with two open pages, a full storage and a value that cannot be read. o:
    //   value() -> what to store now (null: nothing, the key goes)
    //   merge(theirs, was, live) takes in what another open page has stored since; was: the value this page last read or wrote (null: none; after
    //     a save that failed still the one before); live: it came while the reader may be writing here; return false to hold it back, the next
    //     save() gives it again
    //   clear(was) the key is gone since (Clear This File's Browser Data… in another open page): empty memory, but for what was changed since was
    //   valid(v) -> false for a value of another shape (default: any)
    //   mend(v, lost) takes out of v (it may change it) the members that are broken, calls lost() for each and returns v: the sound ones are used and
    //     the text as it was is kept aside, so that one broken note never stops the page nor takes the others with it. Every value read goes through it
    //   changed(why) draw again, 'merged' or 'cleared'; failed() the storage is
    //     full or blocked, told once until a save works again; unreadable(v) the stored text could not be read, or not all of it (v: what could, else null),
    //     and stands at <key>.unreadable: told once for a text
    //   store: {get, set, remove} instead of localStorage (without remove a value goes as '', and '' counts as none)
    //   page: true: the key belongs to this page alone: Clear This File's Browser Data… removes it and its .unreadable copy
    // keys() -> the key and the names its copies may have, for a store with a prefix (PageCore.pageKeys wants the names in localStorage). load() -> the stored value or null. save() -> true, or false when nothing was written: the storage is read again first and another page's
    // change taken in, a value that cannot be read is copied to <key>.unreadable before anything is written over it (no room for the copy:
    // nothing is written), a failed write leaves the stored value as it was
    // Two pages that write in the same moment: each has its own view of the storage, which learns of the other's write a little later (a slow machine: seconds), so
    // the read before a write can miss it and the last write replaces the other one. The page that wrote last still gets the event of the write it replaced
    // (its old and new text): that change is laid on this page's value and both are stored
    function record(key, o) {
      var S = o.store || {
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
          } catch (e) {}
        },
        remove: function (k) {
          try {
            localStorage.removeItem(k);
          } catch (e) {}
        },
      };
      var raw = null,
        stuck = null,
        bad = false,
        hurt = false,
        told = null,
        seen = [],
        late = null,
        lateT = 0; // seen: the last texts read or written; late: {was, now} a write this page replaced without knowing it; raw: the text this page last read or wrote; stuck: an unreadable text without a copy yet
      var get = function (k) {
        var v = S.get(k);
        return v == null || v === '' ? null : v;
      };
      var put = function (k, t) {
        if (t != null) S.set(k, t);
        else if (S.remove) S.remove(k);
        else S.set(k, '');
        return get(k) === t;
      }; // read back: a store need not say that it failed
      var copies = function () {
        var out = [];
        for (var i = 1; i < 10; i++) out.push(key + '.unreadable' + (i > 1 ? i : ''));
        return out;
      };
      function parse(t) {
        // -> the value, undefined: none could be read; hurt: a part of it was broken
        hurt = false;
        try {
          var v = JSON.parse(t);
          if (v === null) return v;
          if (o.valid && !o.valid(v)) return undefined;
          return o.mend
            ? o.mend(v, function () {
                hurt = true;
              })
            : v;
        } catch (e) {
          return undefined;
        }
      }
      function know(t) {
        raw = t;
        if (t !== null && seen[seen.length - 1] !== t) {
          seen.push(t);
          if (seen.length > 8) seen.shift();
        }
      }
      function aside(t) {
        for (var i = 0, ks = copies(); i < ks.length; i++) {
          var was = get(ks[i]);
          if (was === t) return true;
          if (was === null) return put(ks[i], t);
        }
        return false;
      }
      function unread(t, v) {
        stuck = aside(t) ? null : t;
        if (t === told) return;
        told = t;
        if (o.unreadable)
          try {
            o.unreadable(v === undefined ? null : v);
          } catch (e) {
            console.error(e);
          }
      }
      function fail() {
        if (!bad) {
          bad = true;
          if (o.failed) o.failed();
        }
        return false;
      }
      function take(now, live) {
        // -> 'merged', 'cleared' or '' (nothing to take)
        var was = raw === null ? null : parse(raw);
        if (was === undefined) was = null;
        if (now === null) {
          raw = null;
          stuck = null;
          late = null;
          if (o.clear) o.clear(was);
          return 'cleared';
        }
        var v = parse(now);
        if (v === undefined) {
          unread(now);
          know(now);
          return '';
        }
        if (hurt) unread(now, v);
        if (v !== null && o.merge && o.merge(v, was, !!live) === false) return 'merged';
        know(now);
        return 'merged';
      }
      // a storage event while the storage holds this page's own text: the write it tells of was known (taken in before this page wrote), or this page replaced it unseen
      function replaced(e) {
        if (!e || !e.key || !e.newValue || raw === null || e.key.slice(-key.length) !== key) return;
        var at = null;
        try {
          at = localStorage.getItem(e.key);
        } catch (x) {}
        if (at !== raw) return; // another key with the same ending
        if (seen.indexOf(e.newValue) >= 0) {
          late = null;
          return;
        } // known; what came before it is in it
        late = { was: late ? late.was : e.oldValue, now: e.newValue };
        clearTimeout(lateT);
        lateT = setTimeout(function () {
          if (lay(true)) save();
        }, 60);
      }
      function lay(live) {
        // the replaced change onto this page's value -> true when it was laid on
        if (!late || !o.merge) return false;
        var was = late.was ? parse(late.was) : null,
          v = parse(late.now);
        if (v == null) {
          late = null;
          return false;
        }
        if (o.merge(v, was === undefined ? null : was, !!live) === false) return false; // held back: the next save() takes it
        late = null;
        if (o.changed)
          setTimeout(function () {
            o.changed('merged');
          }, 0);
        return true;
      }
      function load() {
        know(get(key));
        late = null;
        stuck = null;
        if (raw === null) return null;
        var v = parse(raw);
        if (v === undefined) {
          unread(raw);
          return null;
        }
        if (hurt) unread(raw, v);
        return v;
      }
      // the other tabs hear of it where no event tells them, with the value itself: one that wrote in the same moment lays it onto its own
      function tell(was, t) {
        if (!TELL || was === t) return;
        var full = null;
        try {
          for (var i = 0; i < localStorage.length && !full; i++) {
            var k = localStorage.key(i);
            if (k.slice(-key.length) === key && localStorage.getItem(k) === t) full = k;
          }
        } catch (e) {}
        // not a long one: the words must not fill the storage while the reader types
        stored(full && t && t.length + (was || '').length < 40000 ? { key: full, oldValue: was, newValue: t } : null);
      }
      function save() {
        lay(false);
        var now = get(key),
          why = now === raw ? '' : take(now, false);
        if (stuck !== null) {
          if (!aside(stuck)) return fail();
          stuck = null;
        }
        var v = o.value(),
          t = v == null ? null : JSON.stringify(v);
        if (!put(key, t)) return fail();
        tell(raw, t);
        know(t);
        bad = false;
        if (why && o.changed)
          setTimeout(function () {
            o.changed(why);
          }, 0);
        return true;
      }
      onStored(function (e, told) {
        // the event's key is not asked: a store may put a prefix before it
        var now = get(key);
        if (now === raw) {
          replaced(e || told);
          return;
        }
        var why = take(now, true);
        if (why && o.changed) o.changed(why);
      });
      onClear(function () {
        if (get(key) === null) {
          raw = null;
          stuck = null;
          late = null;
        }
      }); // this page's own Clear…: the module empties its memory itself
      if (o.page)
        pageKeys.add(function () {
          return [key].concat(copies());
        });
      return {
        key: key,
        load: load,
        save: save,
        keys: function () {
          return [key].concat(copies());
        },
      };
    }

    // ================================================================ popover (ui-template.md §10.8, WCAG 1.4.13): the one component for
    // every box that opens over the text from a trigger (a word's meaning, a sticky note's preview). The HTML popover attribute (the top
    // layer, above every panel) where the browser has it, else a fixed element; placed by Floating UI (computePosition with offset, flip,
    // shift, autoPlacement and size; CSS anchor positioning is not in Safari). It stays when the pointer moves onto it, Esc closes it, it
    // never goes away on a timer, the page scrolls under it (the text it covered comes out; it is placed again when the window is resized),
    // one popover is open at a time, and the trigger's title tooltip is held back while it is open (and when ⌥ is pressed over the trigger).
    // Opened by hover (after 500 ms), hover with ⌥ (at once), double-click, the keyboard (Enter / Space on the trigger, or ⌥ with the
    // focus on it) and a double tap; the host gives its default and the reader's choice (o.mode, o.place). A hover box closes 300 ms
    // after the pointer left both the trigger and the box; a box opened on purpose closes with Esc, ×, a click outside (that click does
    // nothing else) or, opened by the keyboard, when the focus goes elsewhere
    var POPS = [],
      PN = 0,
      POPSUP = typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.showPopover === 'function';
    function popOpen() {
      for (var i = 0; i < POPS.length; i++) if (POPS[i].isOpen()) return POPS[i];
      return null;
    }
    // the place. a = {x (the pointer or the trigger's middle), line (the trigger's line: top, bottom, left, right), block (the trigger's
    // sentence), right (what the box goes right of), ctx (an element of the page, for Floating UI's resize listeners)}; mode:
    // - 'auto' (Bilingual Reader's word box, with its fixes): right under the sentence, above it without room, 8 px away, so the sentence
    //   stays readable; a sentence taller than a third of the window: the trigger's line. The reference is a virtual element: the
    //   sentence's top and bottom at the pointer's x, so the box is centred on the word, never over the line being read (size keeps it in
    //   the room left on that side: the host scrolls its inside, --pc-avail-h);
    // - 'below', 'above': at the trigger's line, the other side without room;
    // - 'right': in the free space right of a.right (the text column, in a side-by-side layout the column of the trigger's language; a
    //   sticky note's icons and its +) at the height of the trigger's line, never over the line; a narrower space narrows the box down to
    //   200 px; without that space: 'auto' (the user's decision 28.12.2026);
    // - 'room' (a sticky note's preview, Auto): the side of the trigger with the most room (autoPlacement over right, left, below, above;
    //   not a.avoid, the side where the text of its line is, so the box never covers that line),
    //   the box's width chosen for a shape about 3 : 2 (between 200 and 360 px) and narrowed by size to the room there.
    // The box is measured at the window's top left corner first: a fixed box near the right edge is narrowed by the browser, and
    // measured there it was placed by its old width on the first showing after the reader changed the position (the user's report,
    // 28.12.2026). data-side and --ax give the notch. Returns a promise (Floating UI is asynchronous; it resolves before the next frame)
    var FUI = function () {
      return typeof window !== 'undefined' && window.FloatingUIDOM && window.FloatingUIDOM.computePosition
        ? window.FloatingUIDOM
        : null;
    };
    var G = 8;
    function lineOf(a) {
      if (!a) return null;
      var L = a.line || a.block;
      return L && L.top != null ? { top: L.top, bottom: L.bottom, left: L.left != null ? L.left : a.x || 0 } : null;
    }
    function vRect(l, t, r, b, ctx) {
      var R = { x: l, y: t, left: l, top: t, right: r, bottom: b, width: r - l, height: b - t };
      return {
        getBoundingClientRect: function () {
          return R;
        },
        contextElement: ctx || undefined,
      };
    }
    // a width the placing gives the box (w px); null: the host's own width and max-width back (never overwritten for good)
    function sized(el, w) {
      if (w == null) {
        if (el._pcW) {
          el.style.width = el._pcW[0];
          el.style.maxWidth = el._pcW[1];
          el._pcW = null;
        }
        return;
      }
      if (!el._pcW) el._pcW = [el.style.width, el.style.maxWidth];
      el.style.maxWidth = 'none';
      el.style.width = w + 'px';
    }
    // the lower edge of the bars that stand at the window's top (a sticky or fixed toolbar, a second row under it): a box over the text keeps clear of them
    function barBottom(el, always) {
      var y = 0,
        W = document.documentElement.clientWidth,
        H = innerHeight;
      for (var i = 0; i < 4; i++) {
        var hit = document.elementsFromPoint(W / 2, y + 1).filter(function (e) {
            return !el.contains(e) && !e.closest('.pc-pop,.pc-ns,dialog');
          })[0],
          b = null;
        for (var e = hit; e && e !== document.body && e !== document.documentElement; e = e.parentElement)
          if (/^(sticky|fixed)$/.test(getComputedStyle(e).position)) b = e;
        var r = b && b.getBoundingClientRect();
        if (!r || r.top > y + 2 || r.width < W * 0.4 || r.bottom <= y) break;
        y = r.bottom;
      }
      return !always && H - y < 300 ? 0 : Math.max(0, y); // a low window: the box needs the room
    }
    // a phone's sheet (o.sheet): the tool's CSS puts it at the bottom; it never lies over the word it was opened from (a.word: the word's rectangle, else its line).
    // It stays at the bottom while it fits under the word, else it stands at the top, under the page's bars; where it fits on neither side it takes the one with more
    // room, no higher than that, and scrolls. side: the side it has already (it does not change while the box is open and the window's width stays) -> the side
    function placeSheet(el, a, side) {
      el.removeAttribute('data-sheet');
      el.style.removeProperty('--pc-sheet-h');
      var K = a && (a.word || a.line || a.block);
      if (!K || K.top == null) return null;
      var r = el.getBoundingClientRect(),
        top = barBottom(el, true) + G,
        up = K.top - G - top,
        down = r.bottom - G - K.bottom;
      if (!side) side = r.height <= down ? 'bottom' : r.height <= up ? 'top' : up > down ? 'top' : 'bottom';
      el.style.setProperty('--pc-sheet-h', Math.max(80, Math.floor(side === 'top' ? up : down)) + 'px');
      el.style.setProperty('--pc-sheet-top', Math.round(top) + 'px');
      el.dataset.sheet = side;
      return side;
    }
    function placePop(el, a, mode, live) {
      var F = FUI(),
        H = innerHeight,
        W = document.documentElement.clientWidth || innerWidth,
        L = a.line || { top: a.y || 0, bottom: a.y || 0 };
      if (L.left === undefined) L = { top: L.top, bottom: L.bottom, left: a.x || 0, right: a.x || 0 };
      var x = a.x != null ? a.x : (L.left + L.right) / 2,
        ctx = a.ctx;
      el.style.left = '0px';
      el.style.top = '0px';
      sized(el, null);
      el.style.removeProperty('--pc-avail-h');
      el.style.removeProperty('--pc-avail-w');
      var pw = el.offsetWidth,
        ph = el.offsetHeight,
        ref,
        place,
        mw = [],
        PAD = { top: barBottom(el) + G, right: G, bottom: G, left: G };
      if (mode === 'right') {
        // the free space narrows the box down to 200 px (a narrow margin still takes it, a little taller); narrower: Auto
        // the free space ends at a.right.limit (the next column in a side-by-side layout: never over the other language), else the window
        var R = a.right || L,
          room = Math.min(W, R.limit || W) - G - (R.right + G);
        if (pw > room && room >= 200) {
          sized(el, Math.floor(room));
          pw = el.offsetWidth;
        }
        if (R.right + G + pw <= Math.min(W, R.limit || W) - G) {
          ref = vRect(R.left, L.top, R.right, L.bottom, ctx);
          place = 'right-start';
        } else {
          sized(el, null);
          mode = a.fallback || 'auto';
        }
      }
      if (mode === 'room') {
        // a shape about 3 : 2: the content's area at 280 px decides the width (a short note stays small, a long one gets wider)
        sized(el, 280);
        var area = 280 * el.offsetHeight;
        sized(el, Math.round(Math.max(200, Math.min(360, Math.sqrt(area * 1.5)))));
        ref = vRect(L.left, L.top, L.right, L.bottom, ctx);
        place = 'right-start';
      }
      if (!ref) {
        var U = a.block || L,
          whole = mode === 'auto' && U.height <= H / 3,
          top = whole ? U.top : L.top,
          bot = whole ? U.bottom : L.bottom;
        ref = vRect(x, top, x, bot, ctx);
        place = mode === 'above' ? 'top' : 'bottom';
      }
      var unit = function (q) {
        el.dataset.side = q[0] === 'r' ? 'right' : q[0] === 'l' ? 'left' : q[0] === 't' ? 'above' : 'below';
      };
      if (!F) {
        // without Floating UI (page-core.js put on a page without head()): under the line, inside the window
        var tp = L.bottom + G + ph <= H - G ? L.bottom + G : Math.max(PAD.top, L.top - G - ph);
        el.style.left = Math.max(G, Math.min(W - pw - G, x - pw / 2)) + 'px';
        el.style.top = tp + 'px';
        unit(tp >= L.bottom ? 'b' : 't');
        return Promise.resolve();
      }
      var sizeMw = F.size({
        padding: PAD,
        apply: function (s) {
          el.style.setProperty('--pc-avail-h', Math.max(80, Math.floor(s.availableHeight)) + 'px');
          el.style.setProperty('--pc-avail-w', Math.max(160, Math.floor(s.availableWidth)) + 'px');
          if (mode === 'room' && el.offsetWidth > s.availableWidth)
            sized(el, Math.max(160, Math.floor(s.availableWidth)));
        },
      });
      // a.avoid ('left' or 'right'): the side where the text of the trigger's line is (a sticky note's icon right of the text: not left)
      if (mode === 'room')
        mw = [
          F.offset(G),
          F.autoPlacement({
            padding: PAD,
            allowedPlacements: ['right-start', 'left-start', 'bottom-start', 'top-start'].filter(function (q) {
              return !a.avoid || q.indexOf(a.avoid) !== 0;
            }),
          }),
          F.shift({ padding: PAD }),
          sizeMw,
        ];
      else if (place === 'right-start') mw = [F.offset(G), F.shift({ padding: PAD }), sizeMw];
      else
        mw = [
          F.offset(G),
          F.flip({ padding: PAD, crossAxis: false, fallbackPlacements: [place === 'top' ? 'bottom' : 'top'] }),
          F.shift({ padding: PAD }),
          sizeMw,
        ];
      return F.computePosition(ref, el, { strategy: 'fixed', placement: place, middleware: mw }).then(function (res) {
        if (live && !live()) return res;
        el.style.left = Math.round(res.x) + 'px';
        el.style.top = Math.round(res.y) + 'px';
        unit(res.placement);
        var s = el.dataset.side;
        if (s === 'below' || s === 'above')
          el.style.setProperty('--ax', Math.max(14, Math.min(el.offsetWidth - 14, x - res.x)) + 'px');
        else el.style.removeProperty('--ax');
        return res;
      });
    }
    // popover(o) -> P. o: el (an element of the host, else a <div> is made), className, role ('dialog' default, 'tooltip': no focus,
    // aria-describedby on the trigger), label; place() -> 'auto' | 'below' | 'above' | 'right'; sheet() -> true: a phone's bottom sheet
    // (the host's CSS places it); focus: false (a box opened on purpose keeps the focus where it is); onClose(why).
    // The triggers (all optional): mode() -> 'hover' | 'alt' | 'dblclick' (the reader's choice); hoverTarget(target) -> the trigger
    // element under the pointer (hover modes); canHover(); open(how, target, x, y) -> true when the host filled the box and called
    // P.show(trigger, anchor, how): how 'hover', 'alt', 'dblclick', 'touch', 'key'; dblclick: true (double-click opens whatever the mode);
    // clickTarget(target) -> the trigger under a click (a button that opens the box; Enter and Space on it click too): how 'click' or 'key';
    // touch: true (double tap); keyboard: 'activate' (Enter / Space and a click without a pointer on keyTarget(target)) or 'alt' (⌥ with
    // the focus on keyTarget(target))
    // ⌥ pressed over a trigger of a hover popover (a sticky note's icon, a word with a meaning) belongs to that popover: whoever else acts on
    // ⌥ let go alone (the AI bridge) asks optionTaken() first, so that one press never opens two boxes
    var OPTION = false;
    document.addEventListener(
      'keydown',
      function (e) {
        if (e.key === 'Alt' && !e.repeat) OPTION = false;
      },
      true
    );
    function popover(o) {
      o = o || {};
      var el = o.el || document.createElement('div'),
        st = { open: false, trig: null, how: '', anchor: null, line: null },
        held = null,
        cT = 0,
        seq = 0,
        done = Promise.resolve(),
        stopAU = null,
        hovering = null,
        down = null;
      el.classList.add('pc-pop');
      if (o.className)
        o.className.split(/\s+/).forEach(function (c) {
          if (c) el.classList.add(c);
        });
      el.setAttribute('role', o.role || 'dialog');
      if (o.role !== 'tooltip' && !el.hasAttribute('tabindex')) el.tabIndex = -1;
      if (o.label) el.setAttribute('aria-label', o.label);
      if (POPSUP) el.setAttribute('popover', 'manual');
      else el.hidden = true;
      if (!el.id) el.id = 'pc-pop-' + ++PN;
      // the trigger's title held back while the box is open (and when ⌥ is pressed over it), so the browser's tooltip never covers it
      function hold(t) {
        if (held && held !== t) unhold();
        if (t && t.nodeType === 1 && t.hasAttribute('title')) {
          t.dataset.pcTitle = t.getAttribute('title');
          t.removeAttribute('title');
          held = t;
        } else if (t && t.dataset && t.dataset.pcTitle != null) held = t;
      }
      function unhold() {
        var t = held;
        held = null;
        if (t && t.dataset && t.dataset.pcTitle != null) {
          if (!t.hasAttribute('title')) t.setAttribute('title', t.dataset.pcTitle);
          delete t.dataset.pcTitle;
        }
      }
      var hoverHow = function () {
        return st.how === 'hover' || st.how === 'alt';
      };
      var P = {
        el: el,
        POPOVER: POPSUP,
        isOpen: function () {
          return st.open;
        },
        trigger: function () {
          return st.trig;
        },
        how: function () {
          return st.how;
        },
        hovered: hoverHow,
        show: function (trigger, a, how) {
          var other = popOpen();
          if (other && other !== P) other.close('other');
          if (!el.isConnected) document.body.appendChild(el);
          if (st.open && st.trig && st.trig !== trigger && o.role === 'tooltip')
            st.trig.removeAttribute('aria-describedby');
          st.trig = trigger || null;
          st.how = how || 'click';
          st.anchor = a || st.anchor;
          st.side = null;
          hold(st.trig);
          clearTimeout(cT);
          if (!st.open) {
            st.open = true;
            if (POPSUP) {
              try {
                el.showPopover();
              } catch (e) {}
            } else el.hidden = false;
          }
          P.place();
          // a resized window places it again (Floating UI's autoUpdate; the page's scroll does not move it: the text under it comes out)
          var F = FUI();
          if (F && F.autoUpdate && !stopAU) {
            var first = true;
            stopAU = F.autoUpdate(
              vRect(0, 0, 0, 0, st.trig && st.trig.nodeType === 1 ? st.trig : document.body),
              el,
              function () {
                if (first) {
                  first = false;
                  return;
                }
                P.place();
              },
              { ancestorScroll: false, elementResize: false, layoutShift: false }
            );
          }
          if (o.role === 'tooltip' && st.trig) st.trig.setAttribute('aria-describedby', el.id);
          if (!hoverHow() && o.focus !== false && o.role !== 'tooltip') el.focus({ preventScroll: true });
          return P;
        },
        // placed again (the reader's position read at every showing); P.placed() -> a promise of the last placing (tests, hosts that
        // measure the box)
        place: function (a) {
          if (a) st.anchor = a;
          if (!st.open || !st.anchor) return P;
          var n = ++seq,
            an = typeof st.anchor === 'function' ? st.anchor() : st.anchor;
          if (o.sheet && o.sheet()) {
            sized(el, null);
            delete el.dataset.side;
            if (st.sideW !== innerWidth) {
              st.side = null;
              st.sideW = innerWidth;
            }
            st.side = placeSheet(el, an, st.side);
            done = Promise.resolve();
            return P;
          }
          delete el.dataset.sheet;
          if (an && !an.ctx && st.trig && st.trig.nodeType === 1) an.ctx = st.trig;
          st.line = lineOf(an);
          delete el.dataset.detached;
          // the last call wins: an earlier placing that ends later is not applied over it
          done = placePop(el, an, o.place ? o.place() : 'auto', function () {
            return n === seq;
          }).catch(function (e) {
            console.error(e);
          });
          return P;
        },
        placed: function () {
          return done;
        },
        // why: 'esc', 'outside', 'focus' (the focus went elsewhere), 'leave' (the pointer left), 'other' (another popover), a host's word
        close: function (why) {
          if (!st.open) return P;
          var t = st.trig,
            wasHover = hoverHow(),
            had = el.contains(document.activeElement);
          st.open = false;
          clearTimeout(cT);
          seq++;
          if (stopAU) {
            stopAU();
            stopAU = null;
          }
          if (POPSUP) {
            try {
              el.hidePopover();
            } catch (e) {}
          } else el.hidden = true;
          unhold();
          if (t && o.role === 'tooltip') t.removeAttribute('aria-describedby');
          st.trig = null;
          st.how = '';
          // the focus (the user's decision 28.12.2026, as the HTML popover and WAI-ARIA): Esc and × give it back to the opener; a click
          // outside leaves it where the reader clicked: on what the press went to when that takes the focus, else (the focus was in the
          // box) back to the opener; Tab past the box's end goes on from the opener; a hover box, a tooltip and a box the focus left take none
          if (why === 'outside') {
            var to =
              down && down.isConnected && down.closest
                ? down.closest(
                    'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'
                  )
                : null;
            if (to && !el.contains(to)) {
              try {
                to.focus({ preventScroll: true });
              } catch (e) {}
            } else if (had && t && t.isConnected && t.focus) t.focus({ preventScroll: true });
          } else if (
            (why === 'tab' ||
              (why === 'scroll' && had) ||
              (!wasHover && o.role !== 'tooltip' && why !== 'focus' && why !== 'other' && why !== 'scroll')) &&
            t &&
            t.isConnected &&
            t.focus
          ) {
            if (!t.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) t.tabIndex = -1;
            t.focus({ preventScroll: true });
          }
          if (o.onClose)
            try {
              o.onClose(why || '');
            } catch (e) {
              console.error(e);
            }
          return P;
        },
      };
      POPS.push(P);
      document.addEventListener(
        'pointerdown',
        function (e) {
          down = e.target;
        },
        true
      );
      // Tab past the box's last control (⇧ Tab before its first) closes it and goes on from the opener: the focus never falls behind an
      // open box (WCAG 2.4.3, 2.4.11; the review's M4)
      el.addEventListener('keydown', function (e) {
        if (e.key !== 'Tab' || !st.open) return;
        var f = [].filter.call(
          el.querySelectorAll(
            'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'
          ),
          function (x) {
            return x.getClientRects().length;
          }
        );
        var a = document.activeElement,
          first = f[0] || el,
          last = f[f.length - 1] || el;
        if ((!e.shiftKey && (a === last || (a === el && !f.length))) || (e.shiftKey && (a === first || a === el))) {
          e.preventDefault();
          P.close('tab');
        }
      });
      // the page scrolls under the box (the text it covered comes out; the user's decision 28.12.2026): once the trigger has moved away the
      // notch goes, once it is out of the window the box closes
      var sT = 0;
      addEventListener(
        'scroll',
        function () {
          if (!st.open || sT) return;
          sT = requestAnimationFrame(function () {
            sT = 0;
            if (!st.open || !st.anchor || (o.sheet && o.sheet())) return;
            var an = typeof st.anchor === 'function' ? st.anchor() : null,
              L = an
                ? lineOf(an)
                : st.trig && st.trig.nodeType === 1 && st.trig.isConnected
                  ? st.trig.getBoundingClientRect()
                  : null;
            if (!L) return;
            if (L.bottom < 0 || L.top > innerHeight) {
              P.close('scroll');
              return;
            }
            if (st.line && (Math.abs(L.top - st.line.top) > 2 || Math.abs(L.left - st.line.left) > 2))
              el.dataset.detached = '';
            else delete el.dataset.detached;
          });
        },
        { passive: true }
      );
      // light dismiss (§10.8): a press outside closes it; after a box opened on purpose that click does nothing else on the page
      // … except on another trigger of the same kind (o.clickTarget): the press closes this box and its click opens the next one, so going from one
      // to the next takes one click (a menu bar works like this); the open box's own trigger only closes it
      var next = function (e) {
        var m = o.clickTarget ? o.clickTarget(e.target) : null;
        return m && m !== st.trig ? m : null;
      };
      lightDismiss(
        el,
        function (e) {
          P.close(next(e) ? 'other' : 'outside');
        },
        {
          when: function () {
            return st.open;
          },
          eat: function (e) {
            return !hoverHow() && !next(e);
          },
        }
      );
      if (o.open && o.clickTarget)
        document.addEventListener('click', function (e) {
          if (e.defaultPrevented || el.contains(e.target)) return;
          var m = o.clickTarget(e.target);
          if (!m) return;
          if (st.open && st.trig === m) {
            P.close('esc');
            return;
          } // the keyboard's click on the open box's trigger closes it
          var r = m.getBoundingClientRect();
          o.open(
            e.detail === 0 ? 'key' : 'click',
            m,
            e.detail === 0 ? r.left + r.width / 2 : e.clientX,
            e.detail === 0 ? r.top + r.height / 2 : e.clientY
          );
        });
      document.addEventListener(
        'keydown',
        function (e) {
          if (e.key === 'Escape' && st.open) {
            e.stopPropagation();
            P.close('esc');
          }
        },
        true
      );
      // a box opened by the keyboard closes when the focus goes elsewhere, without taking it back (it would cover what gets the focus,
      // WCAG 2.4.11; Claude L21)
      document.addEventListener('focusin', function (e) {
        if (st.open && st.how === 'key' && !el.contains(e.target) && !(st.trig && st.trig.contains(e.target)))
          P.close('focus');
      });
      var M = function () {
        return o.mode ? o.mode() : 'hover';
      };
      // hover (WCAG 1.4.13): after the pointer rests on a trigger (500 ms; in the ⌥ mode at once while ⌥ is held); not while text is being
      // selected, a button is down or the page scrolls. Another trigger while a hover box is open: the old one closes, the new one opens
      if (o.open && o.hoverTarget) {
        var hT = 0,
          hw = null,
          lastScroll = 0,
          px = 0,
          py = 0,
          alt = false,
          tap = false;
        addEventListener(
          'scroll',
          function () {
            lastScroll = Date.now();
            clearTimeout(hT);
          },
          { passive: true }
        );
        // a selection stops the hover only where the pointer is over the selected text (the reader may select to copy, the boxes go on
        // opening elsewhere; the review's L6)
        var overSel = function () {
          var s = getSelection();
          if (!s || s.isCollapsed || !String(s).trim() || !s.rangeCount) return false;
          var rs = s.getRangeAt(0).getClientRects();
          for (var i = 0; i < rs.length; i++)
            if (px >= rs[i].left && px <= rs[i].right && py >= rs[i].top && py <= rs[i].bottom) return true;
          return false;
        };
        var quiet = function () {
          return Date.now() - lastScroll > 300 && !overSel();
        };
        var how = function () {
          return M() === 'alt' ? 'alt' : 'hover';
        };
        // the host may draw a trigger anew under the resting pointer (the sticky notes redraw their icons when the page's size changes): the
        // element now under the pointer takes its place; no pointermove tells it, so ⌥ or the rest of 500 ms would open nothing
        var fresh = function () {
          if (!hw || hw.isConnected) return;
          var u = px || py ? document.elementFromPoint(px, py) : null;
          hw = hovering = (u && !el.contains(u) && o.hoverTarget(u)) || null;
        };
        // a press of ⌥ is on purpose: it opens also right after the page scrolled (a hover waits until the page is still)
        var openNow = function (key) {
          fresh();
          if (hw && (key ? !overSel() : quiet()) && (M() !== 'alt' || alt) && !st.open) o.open(how(), hw, px, py);
        };
        document.addEventListener(
          'pointermove',
          function (e) {
            if (e.pointerType === 'touch' || (M() !== 'hover' && M() !== 'alt') || (o.canHover && !o.canHover()))
              return;
            px = e.clientX;
            py = e.clientY;
            alt = e.altKey;
            var inPop = el.contains(e.target),
              m = o.hoverTarget(e.target);
            if (hoverHow() && st.open && m && m !== hw && !inPop) {
              clearTimeout(cT);
              P.close('leave');
              hw = m;
              if (quiet() && (M() !== 'alt' || alt)) o.open(how(), m, px, py);
              return;
            }
            if (hoverHow() && st.open) {
              if (inPop || (m && m === hw)) {
                clearTimeout(cT);
                return;
              }
              clearTimeout(cT);
              cT = setTimeout(
                function () {
                  if (hoverHow()) P.close('leave');
                },
                o.sheet && o.sheet() ? 1200 : 300
              );
            }
            if (m !== hw) {
              if (held === hw && !st.open) unhold();
              hw = m;
              clearTimeout(hT);
            }
            hovering = m;
            if (!m || e.buttons || st.open) return;
            clearTimeout(hT);
            hT = setTimeout(openNow, M() === 'alt' ? (alt ? 60 : 1e9) : 500);
          },
          { passive: true }
        );
        document.addEventListener('keydown', function (e) {
          if (e.key !== 'Alt') {
            tap = false;
            return;
          }
          if ((M() === 'alt' || M() === 'hover') && (!o.canHover || o.canHover())) {
            // the pointer over a trigger, or over the box a trigger opened
            var u = px || py ? document.elementFromPoint(px, py) : null;
            if (u && ((o.hoverTarget(u) && !overSel()) || (st.open && hoverHow() && el.contains(u)))) OPTION = true;
          }
          fresh();
          if (!hw) return;
          hold(hw); // ⌥ over a trigger: its tooltip goes, only the box shows (the user's request, 28.12.2026)
          if (M() === 'alt' && !e.repeat) {
            alt = tap = true;
            clearTimeout(hT);
            hT = setTimeout(function () {
              tap = false;
              openNow(true);
            }, 60);
          }
        });
        document.documentElement.addEventListener('mouseleave', function () {
          px = py = 0;
        });
        document.addEventListener('keyup', function (e) {
          if (e.key !== 'Alt') return;
          if (tap) {
            tap = false;
            clearTimeout(hT);
            openNow(true);
          } // a short press opens too
          alt = false;
        });
      }
      // a double-click drawn on over more words selects them (the system's way): no box; the word it marked stays marked, the box opens beside it; a finger's
      // double tap has its own path below
      var ptype = '';
      document.addEventListener(
        'pointerdown',
        function (e) {
          ptype = e.pointerType;
        },
        true
      );
      if (o.open && o.dblclick)
        document.addEventListener('dblclick', function (e) {
          if (/\S\s+\S/.test(String(getSelection() || '')) || (o.touch && ptype === 'touch')) return;
          o.open('dblclick', e.target, e.clientX, e.clientY);
        });
      if (o.open && o.touch) {
        // a press that is held is no tap: it marks the word (the system's text selection with its own menu, as in Apple Books)
        var last = null,
          tD = 0;
        document.addEventListener(
          'pointerdown',
          function (e) {
            if (e.pointerType === 'touch') tD = Date.now();
          },
          true
        );
        document.addEventListener('pointercancel', function () {
          last = null;
        });
        document.addEventListener('pointerup', function (e) {
          if (e.pointerType !== 'touch') return;
          var now = Date.now();
          if (now - tD > 350) {
            last = null;
            return;
          }
          if (last && now - last.t < 350 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 30) {
            last = null;
            if (o.open('touch', e.target, e.clientX, e.clientY)) e.preventDefault();
            return;
          }
          last = { t: now, x: e.clientX, y: e.clientY };
        });
      }
      // the keyboard (WCAG 2.1.1): Enter or Space on a trigger (and a click without a pointer: VoiceOver's VO-Space, iOS double-tap, Claude
      // M7), or ⌥ with the focus on it
      var mid = function (m) {
        var r = m.getClientRects()[0];
        return r ? [r.left + Math.min(r.width / 2, r.width - 1), r.top + r.height / 2] : null;
      };
      if (o.open && o.keyTarget && o.keyboard === 'activate') {
        addEventListener(
          'keydown',
          function (e) {
            var m = o.keyTarget(e.target);
            if (!m || (e.key !== 'Enter' && e.key !== ' ') || e.altKey || e.metaKey || e.ctrlKey) return;
            var c = mid(m);
            if (!c) return;
            e.preventDefault();
            e.stopPropagation();
            o.open('key', m, c[0], c[1]);
          },
          true
        );
        document.addEventListener(
          'click',
          function (e) {
            if (e.detail !== 0) return;
            var m = o.keyTarget(e.target);
            if (!m) return;
            var c = mid(m);
            if (!c) return;
            e.preventDefault();
            e.stopPropagation();
            o.open('key', m, c[0], c[1]);
          },
          true
        );
      }
      // ⌥ with the focus on a trigger: only a keyboard focus (a focus the page set after Done or a click is not one) and only while the
      // pointer is not over another trigger (that one is the hover path's; the review's H2: ⌥ over icon 1 showed the focused icon 2)
      if (o.open && o.keyTarget && o.keyboard === 'alt')
        document.addEventListener('keydown', function (e) {
          if (e.key !== 'Alt' || st.open) return;
          var m = o.keyTarget(document.activeElement);
          if (!m) return;
          if (hovering && hovering !== m) return;
          try {
            if (!m.matches(':focus-visible')) return;
          } catch (er) {}
          var c = mid(m);
          if (!c) return;
          hold(m);
          OPTION = true;
          o.open('key', m, c[0], c[1]);
        });
      return P;
    }
    popover.close = function (why) {
      var p = popOpen();
      if (p) p.close(why);
    };
    popover.open = popOpen;
    popover.place = placePop;

    return {
      VERSION: VERSION,
      version: VERSION,
      TEXT: TEXT,
      MAC: MAC,
      esc: esc,
      fill: fill,
      norm: norm,
      words: words,
      plainText: plainText,
      textRules: textRules,
      readText: readText,
      wholeFormulas: wholeFormulas,
      textNodes: textNodes,
      FURNITURE: FURNITURE,
      optionTaken: function () {
        return OPTION;
      },
      editable: editable,
      icon: icon,
      safeDecode: safeDecode,
      pagePath: pagePath,
      oldPath: oldPath,
      carryPageKeys: carryPageKeys,
      ownName: ownName,
      modalOpen: modalOpen,
      isModal: isModal,
      topModal: topModal,
      combo: combo,
      THEMES: THEMES,
      download: download,
      copy: copy,
      inertOthers: inertOthers,
      trapTab: trapTab,
      dragBox: dragBox,
      lang: lang,
      setLang: setLang,
      onLang: onLang,
      said: said,
      inLang: inLang,
      keepTexts: keepTexts,
      T: T,
      texts: texts,
      onClear: onClear,
      clear: clear,
      pageKeys: pageKeys,
      record: record,
      onStored: onStored,
      stored: stored,
      tabs: tabs,
      say: say,
      dev: false,
      panels: panels,
      lightDismiss: lightDismiss,
      wireDialog: wireDialog,
      nameDialog: nameDialog,
      dialog: dialog,
      popover: popover,
      notify: notify,
      noticeMs: noticeMs,
      setNoticeMode: function (m) {
        MODE = m === 'longer' || m === 'closed' ? m : 'standard';
      },
      noticeMode: function () {
        return MODE;
      },
      undoKey: function (on) {
        undoKey = on !== false;
      },
      keys: keys,
    };
  })();
window.PageCore = PageCore;
