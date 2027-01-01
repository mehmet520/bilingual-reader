// page-print.js - Print… of a single-file page (yazdirma-modulu skill): a small dialog first, with a checkbox for each part
// that may go into print (remembered; Reset All Settings… of the settings module resets them), then the browser's print window. The
// host and other modules register their parts (name, default, elements or a selector, the hooks around printing, whether the part is
// on offer now). An excluded part is not printed and its heading goes with it. Print is always in the light theme, at the page's
// normal text size: the whole page or, when the host gives its sections (this section / the whole page), the part of it the reader chose: closed <details> and the parts the host hides (a page of Single Page) open for print and close
// again after. ⌘ P / Ctrl P goes through the dialog; the browser's own File > Print applies the remembered choice. The browser's print
// window does the rest (preview, printer, "Save as PDF", where the file goes). The texts, the dialog's behaviour (name, Esc, focus back,
// an outside click cancels) and one panel at a time are the page core's (sayfa-cekirdegi, PageCore). One global: PagePrint; needs
// PageCore (its head() brings it). No network. API: the skill's README.md; rules: arayuz-tasarimi ui-template.md §2, §10.9.
// Its topics stand in page-print/, one file each; they are put in here (sayfa-cekirdegi/scripts/page_core.py, joined) and share the scope they stand in.
var PagePrint = (function () {
  'use strict';
  var VERSION = '1.12.0';
  var TEXT = []; // [[en, tr, de]] (page-print-text.json, pushed by head() or the host)
  var PC = window.PageCore,
    esc = PC.esc,
    MAC = PC.MAC; // the page core's (no copies; Gemini 34)
  var DARK = PC.THEMES.dark; // the theme set's dark ids: the core's list (ÖNERİ-523)

  function create(cfg) {
    // @part page-print/setup.js         the options, what the topics share, the storage, the texts
    // @part page-print/parts.js         the parts and the reader's choice
    // @part page-print/range.js         which sections print, and their elements
    // @part page-print/section-tree.js  the sections with their sub-sections
    // @part page-print/range-parts.js   what a part has to do with the range
    // @part page-print/prepare.js       the page made ready for print, and put back
    // @part page-print/dialog-rows.js   the rows of the dialog
    // @part page-print/section-list.js  the sections with a checkbox each
    // @part page-print/dialog.js        the dialog
    // @part page-print/button.js        ⌘ P and the Print button
    // @part page-print/api.js           PR
    return api;
  }

  return { create: create, TEXT: TEXT, version: VERSION };
})();
// @part page-print/declaration.js  what the page set-up (sayfa-kurulumu-modulu) has to know
