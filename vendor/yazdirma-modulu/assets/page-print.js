// page-print.js - Print… of a single-file page (yazdirma-modulu skill): a small dialog first, with a checkbox for each part
// that may go into print (remembered; Reset All Settings… of the settings module resets them), then the browser's print window. The
// host and other modules register their parts (name, default, elements or a selector, the hooks around printing, whether the part is
// on offer now). An excluded part is not printed and its heading goes with it. Print is always in the light theme, at the page's
// normal text size, and the whole page: closed <details> and the parts the host hides (a page of Single Page) open for print and close
// again after. ⌘ P / Ctrl P goes through the dialog; the browser's own File > Print applies the remembered choice. The browser's print
// window does the rest (preview, printer, "Save as PDF", where the file goes). The texts, the dialog's behaviour (name, Esc, focus back,
// an outside click cancels) and one panel at a time are the page core's (sayfa-cekirdegi, PageCore). One global: PagePrint; needs
// PageCore (its head() brings it). No network. API: the skill's README.md; rules: arayuz-tasarimi ui-template.md §2, §10.9.
var PagePrint = (function () {
  'use strict';
  var VERSION = '1.6.0';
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
    if (SP && SP.resetKeys) SP.resetKeys([KEY]);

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
      // excluded parts and their headings, parts not on offer now
      parts.forEach(function (p) {
        var on = offered(p) && isOn(p.id), els = elsOf(p);
        if (!on) els.concat(headingOf(p, els)).forEach(function (e) { if (!e.classList.contains('prn-off')) { e.classList.add('prn-off'); undo.push(function () { e.classList.remove('prn-off'); }); } });
        else if (p.before) try { p.before(); } catch (e) { console.error(e); }
        if (on && p.after) undo.push(function () { try { p.after(); } catch (e) { console.error(e); } });
      });
      // the whole page: closed <details> open, the parts the host hides show (not inside an excluded part)
      var scope = (typeof cfg.scope === 'string' ? document.querySelector(cfg.scope) : cfg.scope) || document.body;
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
      root.classList.remove('prn-printing');
      return api;
    }
    // every way of printing (the dialog, ⌘ P, the browser's File > Print) passes through these two events
    addEventListener('beforeprint', prepare);
    addEventListener('afterprint', restore);

    // ---- the dialog
    function fill() {
      var list = parts.filter(offered);
      dlg.setAttribute('lang', lang());
      dlg.innerHTML = '<form method="dialog"><h2 id="' + uid + '-h">' + esc(cfg.title ? ht(cfg.title) : mt('Print')) + '</h2>'
        + (list.length ? '<fieldset class="prn-parts"><legend>' + esc(mt('Include in print')) + '</legend>'
          // a part's tooltip is its checkbox's description for a screen reader too (Claude M9)
          + list.map(function (p, i) { var d = p.tip ? uid + '-d' + i : ''; return '<label class="prn-row"' + (p.tip ? ' title="' + esc(ht(p.tip)) + '"' : '') + '><input type="checkbox" data-id="' + esc(p.id) + '"' + (isOn(p.id) ? ' checked' : '') + (d ? ' aria-describedby="' + d + '"' : '') + '> <span>' + esc(ht(p.label)) + '</span>'
            + (d ? '<span class="prn-sr" id="' + d + '">' + esc(ht(p.tip)) + '</span>' : '') + '</label>'; }).join('')
          + '</fieldset>' : '')
        + '<div class="prn-slots"></div>'
        + '<p class="prn-note">' + esc(mt('Next, the browser’s print window opens: there you see the preview and choose the printer, or “Save as PDF” for a PDF file. The whole page prints in the light theme at its normal text size.')) + '</p>'
        // Cancel is no submit button: Enter in the dialog presses Print…, its default button (HTML implicit submission; ui-template §10.2; Claude M1)
        + '<div class="prn-b"><button type="button" class="prn-no">' + esc(mt('Cancel')) + '</button><button value="print" type="submit" class="prn-go">' + esc(mt('Print…')) + '</button></div></form>';
      dlg.querySelector('.prn-no').addEventListener('click', function () { dlg.close('cancel'); });
      // the choice is kept only with Print…: Cancel, Esc and an outside click leave the stored choice as it was (Apple HIG Modality; Gemini 14)
      draft = {}; dlg.querySelectorAll('input[data-id]').forEach(function (c) { c.addEventListener('change', function () { draft[c.dataset.id] = c.checked; }); });
      // a slot's own choices are a draft too: its function may return {commit(), cancel()}, called with Print… or without it (the review's #6)
      var sl = dlg.querySelector('.prn-slots'); handles = []; slots.forEach(function (f) { var d = document.createElement('div'); sl.appendChild(d); try { var h = f(d, api); if (h && (h.commit || h.cancel)) handles.push(h); } catch (e) { console.error(e); } });
    }
    function openDialog() {
      if (!document.body) return api;
      if (!dlg) {
        dlg = document.createElement('dialog'); dlg.className = 'prn-dlg'; dlg.setAttribute('aria-labelledby', uid + '-h'); document.body.appendChild(dlg);
        dlg.addEventListener('close', function () {
          var go = dlg.returnValue === 'print', f = back && back.isConnected ? back : btn;
          if (go) Object.keys(draft).forEach(function (id) { setOn(id, draft[id]); }); draft = {};
          handles.forEach(function (h) { try { if (go) { if (h.commit) h.commit(); } else if (h.cancel) h.cancel(); } catch (e) { console.error(e); } }); handles = [];
          if (go) setTimeout(function () { print(); if (f && f.focus) f.focus(); }, 60); else if (f && f.focus) f.focus();
        });
        PC.wireDialog(dlg, {kind: 'choice', onCancel: function () { dlg.close('cancel'); }});   // an outside click (pressed and let go outside) cancels
      }
      if (dlg.open) return api;
      PC.panels.closeOthers(null);
      back = document.activeElement; fill(); dlg.returnValue = ''; dlg.showModal();
      var first = dlg.querySelector('input') || dlg.querySelector('.prn-go'); if (first) first.focus();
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
    PC.onLang(function () { label(); if (dlg && dlg.open) { var keep = draft; fill(); Object.keys(keep).forEach(function (id) { var c = dlg.querySelector('input[data-id="' + id + '"]'); if (c) c.checked = keep[id]; }); draft = keep; } });
    if (cfg.keyP !== false && PC.keys.info) PC.keys.info(PC.combo('mod', 'P'), function () { return mt('Print…'); }, {owner: 'yazdirma-modulu'});
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireButton); else wireButton();

    var api = {
      part: part, remove: function (id) { var p = find(id); if (p) parts.splice(parts.indexOf(p), 1); return api; },
      parts: function () { return parts.map(function (p) { return {id: p.id, on: isOn(p.id), offered: offered(p)}; }); },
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
