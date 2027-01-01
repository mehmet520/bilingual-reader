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
    var VERSION = '1.29.0';
    // @part page-core/text-pieces.js           symbols, escaping, {name} filled in
    // @part page-core/page-address.js          the page's path in the storage keys, the name of its file
    // @part page-core/formula-text.js          a formula as one line of text
    // @part page-core/plain-text.js            the text of a place as the reader sees it
    // @part page-core/name-lang.js             the language of a name that stands in another place than its heading
    // @part page-core/theme-ids.js             the names of the themes
    // @part page-core/download.js              files into Downloads, one after the other
    // @part page-core/copy.js                  a text to the clipboard
    // @part page-core/modal.js                 which window is in front, the page behind it at rest
    // @part page-core/focus-back.js            where the focus goes when what had it is gone
    // @part page-core/drag-window.js           a window moved and resized
    // @part page-core/language.js              the display language, a text in it
    // @part page-core/retell-texts.js          what stands on the page, in the new language
    // @part page-core/translator.js            a module's own texts
    // @part page-core/one-panel.js             one panel at a time
    // @part page-core/light-dismiss.js         a press outside closes
    // @part page-core/dialogs.js               the module's windows
    // @part page-core/notices.js               notices, Undo, what a screen reader hears
    // @part page-core/single-keys.js           the keys: names, conflicts, when they rest
    // @part page-core/clear-data.js            Clear This File's Browser Data…
    // @part page-core/other-tabs.js            what another open tab changed or says
    // @part page-core/button-focus.js          a clicked button has the focus, in Safari too
    // @part page-core/record.js                what the reader made, kept in the browser
    // @part page-core/popovers.js              all popovers of the page: one is open at a time
    // @part page-core/popover-place.js         where the box stands
    // @part page-core/option-key.js            ⌥ taken by the popover under the pointer
    // popover(o) -> P. o: el (an element of the host, else a <div> is made), className, role ('dialog' default, 'tooltip': no focus,
    // aria-describedby on the trigger), label; place() -> 'auto' | 'below' | 'above' | 'right'; sheet() -> true: a phone's bottom sheet
    // (the host's CSS places it); focus: false (a box opened on purpose keeps the focus where it is); onClose(why).
    // The triggers (all optional): mode() -> 'hover' | 'alt' | 'dblclick' (the reader's choice); hoverTarget(target) -> the trigger
    // element under the pointer (hover modes); canHover(); open(how, target, x, y) -> true when the host filled the box and called
    // P.show(trigger, anchor, how): how 'hover', 'alt', 'dblclick', 'touch', 'key'; dblclick: true (double-click opens whatever the mode);
    // clickTarget(target) -> the trigger under a click (a button that opens the box; Enter and Space on it click too): how 'click' or 'key';
    // touch: true (double tap); keyboard: 'activate' (Enter / Space and a click without a pointer on keyTarget(target)) or 'alt' (⌥ with
    // the focus on keyTarget(target))
    function popover(o) {
      // @part page-core/popover-box.js           the element, its state, the trigger's tooltip
      // @part page-core/popover-show.js          P: show, place, close
      // @part page-core/popover-dismiss.js       what closes it, and a click on a trigger
      // @part page-core/popover-hover.js         the pointer that rests, ⌥
      // @part page-core/popover-double-click.js  a double-click, a double tap
      // @part page-core/popover-keyboard.js      Enter, Space and ⌥ on a trigger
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
      nameLang: nameLang,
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
