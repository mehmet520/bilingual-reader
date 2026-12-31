// page-print.js - Print… of a single-file page (yazdirma-modulu skill): a small dialog first, with a checkbox for each part
// that may go into print (remembered; Reset All Settings… of the settings module resets them), then the browser's print window. The
// host and other modules register their parts (name, default, elements or a selector, the hooks around printing, whether the part is
// on offer now). An excluded part is not printed and its heading goes with it. Print is always in the light theme, at the page's
// normal text size: the whole page or, when the host gives its sections (this section / the whole page), the part of it the reader chose: closed <details> and the parts the host hides (a page of Single Page) open for print and close
// again after. ⌘ P / Ctrl P goes through the dialog; the browser's own File > Print applies the remembered choice. The browser's print
// window does the rest (preview, printer, "Save as PDF", where the file goes). The texts, the dialog's behaviour (name, Esc, focus back,
// an outside click cancels) and one panel at a time are the page core's (sayfa-cekirdegi, PageCore). One global: PagePrint; needs
// PageCore (its head() brings it). No network. API: the skill's README.md; rules: arayuz-tasarimi ui-template.md §2, §10.9.
var PagePrint = (function () {
  'use strict';
  var VERSION = '1.8.0';
  var TEXT = [];                           // [[en, tr, de]] (page-print-text.json, pushed by head() or the host)
  var PC = window.PageCore, esc = PC.esc, fillv = PC.fill, MAC = PC.MAC;   // the page core's (no copies; Gemini 34)
  var DARK = PC.THEMES.dark;               // the theme set's dark ids: the core's list (ÖNERİ-523)

  function create(cfg) {
    cfg = cfg || {};
    var root = document.documentElement, P = cfg.key || 'print', KEY = P + '.printParts', SP = cfg.settings || null, uid = 'prn' + Math.random().toString(36).slice(2, 7);
    var store = cfg.store || {
      get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
      set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
      remove: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
    };
    var parts = [], slots = [], dlg = null, btn = null, back = null, prepared = null, hooks = {before: [], after: []}, draft = {}, handles = [];
    var RKEY = P + '@' + (cfg.page || PC.pagePath()) + '.printRange', RNG = null, rdraft = null, live = null;   // the range: chosen for each page
    if (SP && SP.resetKeys) SP.resetKeys([KEY, RKEY]);
    if (PC.pageKeys) PC.pageKeys.add(RKEY);

    // ---- texts
    var mt = PC.texts(TEXT, cfg), lang = mt.lang, ht = mt.host;   // the page core's text table and display language

    // ---- the parts and the reader's choice
    function saved() { try { return JSON.parse(store.get(KEY) || '{}') || {}; } catch (e) { return {}; } }
    function isOn(id) { var p = find(id); if (!p) return false; var s = saved(); return id in s ? !!s[id] : p.default !== false; }
    function setOn(id, on) {
      var p = find(id); if (!p) return api;
      var s = saved(); if (!!on === (p.default !== false)) delete s[id]; else s[id] = !!on;
      if (Object.keys(s).length) store.set(KEY, JSON.stringify(s)); else store.remove(KEY);
      return api;
    }
    function find(id) { for (var i = 0; i < parts.length; i++) if (parts[i].id === id) return parts[i]; return null; }
    function offered(p) { if (!p.when) return true; try { return !!p.when(); } catch (e) { return false; } }
    function elsOf(p) {
      var e = typeof p.elements === 'function' ? p.elements() : p.elements || p.select;
      if (!e) return [];
      if (typeof e === 'string') return Array.prototype.slice.call(document.querySelectorAll(e));
      return e.length !== undefined ? Array.prototype.slice.call(e) : [e];
    }
    // a part's heading goes with it: the part's own (heading option), else a heading right before the part's first element
    function headingOf(p, els) {
      if (p.heading) return typeof p.heading === 'string' ? Array.prototype.slice.call(document.querySelectorAll(p.heading)) : [].concat(p.heading);
      var f = els[0], h = f && f.previousElementSibling;
      return h && /^H[1-6]$/.test(h.tagName) ? [h] : [];
    }
    // ---- the range: which of the page's sections print. The host gives the list ({id, label, elements | from, parent}) and the id of the one being
    // read; "This Section" and "Whole Page" are two short ways to choose from it. Kept for this page: 'this' (the one being read at the time),
    // 'all', or the ids of the sections chosen; until the reader chooses the host's default, else the whole page
    function range(r) { RNG = r && r.sections ? r : null; if (dlg && dlg.open) fill(); return api; }
    function call(x) { if (typeof x !== 'function') return x; try { return x(); } catch (e) { console.error(e); return null; } }   // a host's error never stops the print: no list, the whole page
    function sections() {   // fewer than two sections (a parent only groups others) are no choice: no row, the whole page
      var l = (RNG && call(RNG.sections)) || [], up = {}; l.forEach(function (x) { if (x.parent != null) up[x.parent] = 1; });
      return l.filter(function (x) { return !up[x.id]; }).length > 1 ? l : [];
    }
    function idsOf(v, l) { var w = v === 'this' ? [call(RNG.current)] : Array.isArray(v) ? v : []; return w.filter(function (id) { return l.some(function (x) { return x.id === id; }); }); }
    function rangeNow() {
      var l = sections(), v = store.get(RKEY); if (!l.length) return null;
      if (v && v[0] === '[') try { v = JSON.parse(v); } catch (e) { v = null; }
      if (v === 'all' || (v && v !== 'all' && idsOf(v, l).length)) return v;
      return v !== 'this' && call(RNG.default) === 'this' && idsOf('this', l).length ? 'this' : 'all';   // the place being read is in no section of the list: the whole page
    }
    function setRange(v) { if (v == null) store.remove(RKEY); else store.set(RKEY, Array.isArray(v) ? JSON.stringify(v) : v); return api; }
    // a section's elements: given, or `from` its heading everything up to the next heading of the same or a higher level
    function secEls(x) {
      if (!x.from) return elsOf(x);
      var h = typeof x.from === 'string' ? document.querySelector(x.from) : call(x.from), out = []; if (!h) return out;
      for (var e = h, n = +h.tagName[1]; e && (e === h || !/^H[1-6]$/.test(e.tagName) || +e.tagName[1] > n); e = e.nextElementSibling) out.push(e);
      return out;
    }
    // the elements that print: the chosen sections with all their sub-sections, the heading of what a chosen sub-section stands under, and what the
    // host prints with every range; null: the whole page
    function rangeEls(v) {
      if (v == null || v === 'all') return null;
      var l = sections(), by = {}, ids = idsOf(v, l), out = [], heads = {}; l.forEach(function (x) { by[x.id] = x; }); if (!ids.length) return null;
      l.forEach(function (x) {
        var line = []; for (var y = x; y && line.length < 20; y = by[y.parent]) line.push(y);
        if (!line.some(function (y) { return ids.indexOf(y.id) >= 0; })) return;
        out = out.concat(secEls(x)); line.forEach(function (y) { heads[y.id] = 1; });
      });
      l.forEach(function (x) {   // over a chosen sub-section: its own elements, of one that holds the sub-section only the heading
        if (!heads[x.id]) return;
        secEls(x).forEach(function (e) { if (out.indexOf(e) >= 0) return; if (!out.some(function (o) { return e.contains(o); })) out.push(e);
          else { var h = [].filter.call(e.children, function (c) { return /^H[1-6]$/.test(c.tagName); })[0]; if (h) out.push(h); } });
      });
      if (RNG.with) out = out.concat(elsOf({elements: RNG.with}));
      out = out.filter(function (e) { return e && e.isConnected; }); return out.length ? out : null;
    }
    function here(E, r) { return r.slice(1).some(function (e) { return within(E, e); }); }   // a row of a part: [row, place, further places …]
    function within(E, e) { return !!e && E.some(function (x) { return x.contains(e); }); }
    var words = {}; TEXT.forEach(function (r) { words[r[0]] = 1; });
    function lt(x) { return typeof x === 'string' && words[x] ? mt(x) : ht(x); }   // the module's own names: This Section, Whole Page, This Text, All Texts
    // a section that is nothing but these elements: beside them only headings, introducing paragraphs and what never prints
    function only(sec, els) {
      return els.indexOf(sec) >= 0 || (els.some(function (e) { return sec.contains(e); }) && Array.prototype.every.call(sec.children, function (c) {
        return /^(H[1-6]|P|SCRIPT|STYLE|TEMPLATE)$/.test(c.tagName) || c.matches('.noprint, .pager') || els.some(function (e) { return c.contains(e) || e.contains(c); }); }));
    }
    // the part is the range itself (the reader stands in the section AI Answers): it prints whole, whatever its checkbox says
    function isRange(E, els) { return !!els.length && E.some(function (x) { return only(x, els); }); }

    function part(p) {
      var old = find(p.id); if (old) parts.splice(parts.indexOf(old), 1);
      parts.push(p); parts.sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
      if (dlg && dlg.open) fill();
      return api;
    }

    // ---- preparing the page for print and putting it back
    var expandSel = cfg.expand || '';
    function prepare() {
      if (prepared) return api;
      var undo = [];
      prepared = undo;
      root.classList.add('prn-printing');
      var E = rangeEls(rangeNow()), stay = E ? E.slice() : null; live = {};
      var off = function (e) { if (!e.classList.contains('prn-off')) { e.classList.add('prn-off'); undo.push(function () { e.classList.remove('prn-off'); }); } };
      // excluded parts and their headings, parts not on offer now
      parts.forEach(function (p) {
        var els = elsOf(p), self = !!E && isRange(E, els), on = offered(p) && (isOn(p.id) || self);
        if (on && p.before) try { p.before(); } catch (e) { console.error(e); }
        if (on && p.after) undo.push(function () { try { p.after(); } catch (e) { console.error(e); } });
        // with a range: of a part's rows only those that belong to a place in it; a part that cannot say where its rows belong prints with the
        // whole page only (or when it stands in the range)
        if (on && E && !self) {
          var rows = p.rows ? p.rows() : null, mine = (rows || []).filter(function (r) { return here(E, r); });
          if (rows) rows.forEach(function (r) { if (mine.indexOf(r) < 0) off(r[0]); });
          on = rows ? mine.length > 0 : els.some(function (e) { return within(E, e); });
        }
        if (!on) els.concat(headingOf(p, els)).forEach(off); else if (E) stay = stay.concat(els, headingOf(p, els));
        live[p.id] = on;
      });
      // the whole page: closed <details> open, the parts the host hides show (not inside an excluded part)
      var scope = (typeof cfg.scope === 'string' ? document.querySelector(cfg.scope) : cfg.scope) || document.body;
      // everything beside the range and the parts that go with it goes; a section that holds only such a part stays whole (its heading)
      if (E) {
        (function keep(box) {
          Array.prototype.forEach.call(box.children, function (c) {
            if (stay.indexOf(c) >= 0 || /^(SCRIPT|STYLE|TEMPLATE|LINK)$/.test(c.tagName)) return;
            var inside = stay.filter(function (x) { return c.contains(x); });
            if (!inside.length) off(c); else if (inside.some(function (x) { return E.indexOf(x) >= 0; }) || !only(c, inside)) keep(c);
          });
        })(scope);
      }
      scope.querySelectorAll('details:not([open])').forEach(function (d) { if (d.closest('.prn-off')) return; d.open = true; undo.push(function () { d.open = false; }); });
      if (expandSel) document.querySelectorAll(expandSel).forEach(function (e) {
        if (e.closest('.prn-off')) return;
        if (e.hidden) { e.hidden = false; undo.push(function () { e.hidden = true; }); }
        e.classList.add('prn-show'); undo.push(function () { e.classList.remove('prn-show'); });
      });
      // the light theme: the light theme of the settings module's choice, else the host's, else Ivory; a dark theme's edit goes for print
      var attr = cfg.themeAttr || (SP && SP.themeAttr && SP.themeAttr()) || 'data-theme-name', cur = root.getAttribute(attr), light = typeof cfg.lightTheme === 'function' ? cfg.lightTheme() : cfg.lightTheme;   // a function: the reader's choice now
      if (!light && SP && SP.get && SP.get('theme')) light = SP.get('theme').light;
      // always the light scheme, also on a page that is dark through prefers-color-scheme without the theme set (Gemini 15)
      var dark = cur && DARK.indexOf(cur) >= 0, ap = root.getAttribute('data-appearance'), st = root.getAttribute('style');
      if (dark || ap === 'dark' || root.style.colorScheme === 'dark') {
        if (cur) root.setAttribute(attr, light || 'ivory');
        root.setAttribute('data-appearance', 'light');
        // the dark theme's edit goes (its own tokens too, beyond the theme set's), the light theme's edit comes
        var ed = function (id) { return (SP && SP.themeEdit && SP.themeEdit(id)) || {}; }, lt = ed(light || 'ivory');
        themeTokens().concat(Object.keys(ed(cur))).forEach(function (t) { root.style.removeProperty('--' + t); });
        Object.keys(lt).forEach(function (t) { if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(lt[t])) root.style.setProperty('--' + t, lt[t]); });
      }
      root.style.colorScheme = 'light';
      undo.push(function () { if (cur) root.setAttribute(attr, cur); if (ap) root.setAttribute('data-appearance', ap); else root.removeAttribute('data-appearance'); if (st == null) root.removeAttribute('style'); else root.setAttribute('style', st); });
      hooks.before.forEach(function (f) { try { f(); } catch (e) { console.error(e); } });
      if (cfg.before) try { cfg.before(); } catch (e) { console.error(e); }
      return api;
    }
    function themeTokens() {
      var s = document.getElementById('te-themes'); if (!s || !window.ThemeEditor) return [];
      var all = ThemeEditor.parseThemes(s.textContent), out = {};
      Object.keys(all).forEach(function (id) { Object.keys(all[id]).forEach(function (t) { out[t] = 1; }); });
      return Object.keys(out);
    }
    function restore() {
      if (!prepared) return api;
      var undo = prepared; prepared = null;
      if (cfg.after) try { cfg.after(); } catch (e) { console.error(e); }
      hooks.after.forEach(function (f) { try { f(); } catch (e) { console.error(e); } });
      for (var i = undo.length - 1; i >= 0; i--) try { undo[i](); } catch (e) { console.error(e); }
      root.classList.remove('prn-printing'); live = null;
      return api;
    }
    // every way of printing (the dialog, ⌘ P, the browser's File > Print) passes through these two events
    addEventListener('beforeprint', prepare);
    addEventListener('afterprint', restore);

    // ---- the dialog
    function fill() {
      var list = parts.filter(offered), now = rangeNow(), names = (RNG && RNG.names) || {}, R = now == null ? [] : [['this', names.this || 'This Section'], ['all', names.all || 'Whole Page']], rid = uid + '-r'; rdraft = null;
      dlg.setAttribute('lang', lang());
      dlg.innerHTML = '<form method="dialog"><h2 id="' + uid + '-h">' + esc(cfg.title ? ht(cfg.title) : mt('Print')) + '</h2>'
        // the range first (the print windows of macOS, Word and Chrome begin with Pages): the settings module's segmented control
        + (R.length ? '<div class="prn-range"' + (RNG.tip ? ' title="' + esc(ht(RNG.tip)) + '"' : '') + '><span id="' + rid + '">' + esc(RNG.label ? lt(RNG.label) : mt('Range')) + '</span>' + (RNG.tip ? '<span class="prn-sr" id="' + rid + 'd">' + esc(ht(RNG.tip)) + '</span>' : '')
          + '<div class="prn-seg" role="radiogroup" aria-labelledby="' + rid + '"' + (RNG.tip ? ' aria-describedby="' + rid + 'd"' : '') + '>' + R.map(function (o) { return '<button type="button" role="radio" data-range="' + o[0] + '"' + (o[0] === 'this' && !idsOf('this', sections()).length ? ' disabled' : '') + '>' + esc(lt(o[1])) + '</button>'; }).join('') + '</div></div>' : '')
        + (list.length ? '<fieldset class="prn-parts"><legend>' + esc(mt('Include in print')) + '</legend>'
          // a part's tooltip is its checkbox's description for a screen reader too (Claude M9)
          + list.map(function (p, i) { var d = p.tip ? uid + '-d' + i : ''; return '<label class="prn-row"' + (p.tip ? ' title="' + esc(ht(p.tip)) + '"' : '') + '><input type="checkbox" data-id="' + esc(p.id) + '"' + (isOn(p.id) ? ' checked' : '') + (d ? ' aria-describedby="' + d + '"' : '') + '> <span>' + esc(ht(p.label)) + '</span>'
            + (d ? '<span class="prn-sr" id="' + d + '">' + esc(ht(p.tip)) + '</span>' : '') + '</label>'; }).join('')
          + '</fieldset>' : '')
        + '<div class="prn-slots"></div>'
        + '<p class="prn-note">' + esc(mt('Next, the browser’s print window opens: there you see the preview and choose the printer, or “Save as PDF” for a PDF file. It prints in the light theme at the normal text size.')) + '</p>'
        // Cancel is no submit button: Enter in the dialog presses Print…, its default button (HTML implicit submission; ui-template §10.2; Claude M1)
        + '<div class="prn-b"><button type="button" class="prn-no">' + esc(mt('Cancel')) + '</button><button value="print" type="submit" class="prn-go">' + esc(mt('Print…')) + '</button></div></form>';
      dlg.querySelector('.prn-no').addEventListener('click', function () { dlg.close('cancel'); });
      // the choice is kept only with Print…: Cancel, Esc and an outside click leave the stored choice as it was (Apple HIG Modality; Gemini 14)
      draft = {}; dlg.querySelectorAll('input[data-id]').forEach(function (c) { c.addEventListener('change', function () { draft[c.dataset.id] = c.checked; }); });
      // the range is a draft like the parts; a part that would not print with it is dimmed (its choice stays)
      var seg = [].slice.call(dlg.querySelectorAll('[data-range]:not([disabled])')), live0 = seg[0], show = function (id, focus) {
        seg.forEach(function (b) { var on = b.dataset.range === id; b.setAttribute('aria-checked', String(on)); b.tabIndex = on || (typeof id !== 'string' && b === live0) ? 0 : -1; if (on && focus) b.focus(); });
        var E = rangeEls(id);
        list.forEach(function (p) { var c = dlg.querySelector('input[data-id="' + CSS.escape(p.id) + '"]'), els = E ? elsOf(p) : [], out = !!E && !isRange(E, els), rows = out && p.rows ? p.rows() : null,
          none = !!rows && !rows.some(function (r) { return here(E, r); }), no = none || (out && !p.rows && !els.some(function (e) { return within(E, e); }));
          c.disabled = no; c.parentNode.classList.toggle('prn-dim', no);
          var why = c.parentNode.querySelector('.prn-why'); if (why) why.remove();   // said in the row (a tooltip is not seen on touch)
          if (no) { why = document.createElement('span'); why.className = 'prn-why'; why.textContent = none ? mt('nothing in this range') : mt('only with {range}', {range: lt(names.all || 'Whole Page')}); c.parentNode.appendChild(why); } });
      };
      seg.forEach(function (b, i) {
        b.addEventListener('click', function () { rdraft = b.dataset.range; show(rdraft, true); });
        b.addEventListener('keydown', function (e) {
          var d = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[e.key];
          if (d) { e.preventDefault(); seg[(i + d + seg.length) % seg.length].click(); }
          else if (e.key === 'Enter') { e.preventDefault(); dlg.querySelector('.prn-go').click(); }   // Enter presses Print… here as in the rest of the window
        });
      });
      if (now != null) show(now);
      // a slot's own choices are a draft too: its function may return {commit(), cancel()}, called with Print… or without it (the review's #6)
      var sl = dlg.querySelector('.prn-slots'); handles = []; slots.forEach(function (f) { var d = document.createElement('div'); sl.appendChild(d); try { var h = f(d, api); if (h && (h.commit || h.cancel)) handles.push(h); } catch (e) { console.error(e); } });
    }
    function openDialog() {
      if (!document.body) return api;
      if (!dlg) {
        dlg = document.createElement('dialog'); dlg.className = 'prn-dlg'; dlg.setAttribute('aria-labelledby', uid + '-h'); document.body.appendChild(dlg);
        dlg.addEventListener('close', function () {
          var go = dlg.returnValue === 'print', f = back && back.isConnected ? back : btn;
          if (go) { Object.keys(draft).forEach(function (id) { setOn(id, draft[id]); }); if (rdraft != null) setRange(rdraft); } draft = {}; rdraft = null;
          handles.forEach(function (h) { try { if (go) { if (h.commit) h.commit(); } else if (h.cancel) h.cancel(); } catch (e) { console.error(e); } }); handles = [];
          if (go) setTimeout(function () { print(); if (f && f.focus) f.focus(); }, 60); else if (f && f.focus) f.focus();
        });
        PC.wireDialog(dlg, {kind: 'choice', onCancel: function () { dlg.close('cancel'); }});   // an outside click (pressed and let go outside) cancels
      }
      if (dlg.open) return api;
      PC.panels.closeOthers(null);
      back = document.activeElement; fill(); dlg.returnValue = ''; dlg.showModal();
      var first = dlg.querySelector('[role=radio][aria-checked="true"], input') || dlg.querySelector('.prn-go'); if (first) first.focus();
      return api;
    }
    function print() { if (cfg.print) cfg.print(); else window.print(); return api; }
    // ⌘ P / Ctrl P: the dialog first (the browser lets a page take the key; File > Print still prints with the remembered choice)
    if (cfg.keyP !== false) document.addEventListener('keydown', function (e) {
      if (!(MAC ? e.metaKey : e.ctrlKey) || e.altKey || e.shiftKey || String(e.key).toLowerCase() !== 'p' || e.defaultPrevented) return;
      if ((dlg && dlg.open) || (PC.modalOpen ? PC.modalOpen() : false)) return;   // another modal window is open: not a second one over it (§10.9)
      e.preventDefault(); openDialog();
    });
    function label() { if (btn) { btn.title = mt('Chooses what goes into print, then opens the browser’s print window ({k})', {k: MAC ? '⌘ P' : 'Ctrl+P'}); if (!btn.textContent.trim() || btn.dataset.prnLabel) { btn.textContent = mt('Print…'); btn.dataset.prnLabel = '1'; } } }
    function wireButton() {
      var b = typeof cfg.button === 'string' ? document.querySelector(cfg.button) : cfg.button;
      if (!b || b === btn) return; btn = b; label(); btn.addEventListener('click', openDialog);
    }
    PC.onLang(function () { label(); if (dlg && dlg.open) { var keep = draft, kr = rdraft; fill(); if (kr != null) { var kb = dlg.querySelector('[data-range="' + CSS.escape(kr) + '"]'); if (kb) kb.click(); } Object.keys(keep).forEach(function (id) { var c = dlg.querySelector('input[data-id="' + id + '"]'); if (c) c.checked = keep[id]; }); draft = keep; } });
    if (cfg.keyP !== false && PC.keys.info) PC.keys.info(PC.combo('mod', 'P'), function () { return mt('Print…'); }, {owner: 'yazdirma-modulu'});
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireButton); else wireButton();

    if (cfg.range) range(cfg.range);
    var api = {
      part: part, remove: function (id) { var p = find(id); if (p) parts.splice(parts.indexOf(p), 1); return api; },
      parts: function () { return parts.map(function (p) { return {id: p.id, on: live && p.id in live ? live[p.id] : isOn(p.id), offered: offered(p)}; }); },   // while printing: what really prints
      range: range, setRange: setRange, rangeValue: rangeNow, rangeKey: RKEY,
      isOn: isOn, set: setOn, slot: function (f) { slots.push(f); return api; },
      open: openDialog, close: function () { if (dlg && dlg.open) dlg.close('cancel'); return api; }, isOpen: function () { return !!(dlg && dlg.open); },
      print: print, prepare: prepare, restore: restore, prepared: function () { return !!prepared; },
      on: function (when, f) { if (hooks[when]) hooks[when].push(f); return api; },
      label: function () { return mt('Print…'); }, text: mt, lang: lang, storageKey: KEY
    };
    return api;
  }

  return {create: create, TEXT: TEXT, version: VERSION};
})();
