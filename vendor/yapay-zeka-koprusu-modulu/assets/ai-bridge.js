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
  var VERSION = '1.19.2';
  // @part ai-bridge/module.js              texts, prompts, question sets, services; the signs in the files

  // ---------------------------------------------------------------- small helpers (pure; also used by the tests)
  // @part ai-bridge/record-text.js         one record as text
  // @part ai-bridge/labels.js              small pieces of the interface
  // @part ai-bridge/clean-answer.js        what of an answer may stand on the page

  // @part ai-bridge/question-list-file.js  the list ai-questions.md: kept, shortened, read

  // ================================================================ an instance on a page
  function create(cfg) {
    // @part ai-bridge/setup.js               the instance, its texts and prompts

    // @part ai-bridge/kept.js                what the reader chose, in the browser
    // @part ai-bridge/state.js               what the topics share and change
    // @part ai-bridge/question-sets.js       the tool's own questions and answer styles
    // @part ai-bridge/recommended.js         which questions suit a place
    // @part ai-bridge/reader-lists.js        the reader's changes to the two lists
    // @part ai-bridge/former-styles.js       the answer styles of earlier versions
    // @part ai-bridge/asked.js               the questions and styles on offer, and what one means

    // @part ai-bridge/page-name.js           the page's title and file, the answer file's name

    // @part ai-bridge/services.js            the AI services, built in and the reader's own

    // @part ai-bridge/folder.js              the folder the page works in
    // @part ai-bridge/page-files.js          a file of the page, in that folder or in Downloads
    // @part ai-bridge/folder-window.js       choosing the folder, coming back to it, leaving it
    // @part ai-bridge/answer-file.js         a new answer file

    // @part ai-bridge/write-record.js        a record written into the folder

    // @part ai-bridge/marked.js              what is asked about: the marked text and its kind

    // @part ai-bridge/place.js               where it stands on the page
    // @part ai-bridge/record.js              the record of a place and a question
    // @part ai-bridge/chat-text.js           the message for a chat

    // @part ai-bridge/notices.js             the clipboard, notices

    // @part ai-bridge/save.js                saved for the AI, or only copied
    // @part ai-bridge/send.js                into a browser AI; the three ways for the tool

    // @part ai-bridge/ask-html.js            the Ask AI window as it is drawn
    // @part ai-bridge/ask-question.js        its question box and the ready questions
    // @part ai-bridge/ask-style.js           its answer styles and menu
    // @part ai-bridge/ask-events.js          what the reader does in it
    // @part ai-bridge/ask-window.js          opened, filled, closed

    // @part ai-bridge/selection-buttons.js   the buttons near the marked text
    // @part ai-bridge/selection-events.js    when they come and go; the option key alone

    // @part ai-bridge/deleted-answers.js     deletions the folder does not have yet
    // @part ai-bridge/answer-frame.js        the page an answer opens in
    // @part ai-bridge/read-answers.js        the answer files read

    // @part ai-bridge/answer-words.js        a word of an answer looked up

    // @part ai-bridge/answer-print.js        an answer as plain content for paper
    // @part ai-bridge/print-part.js          AI Answers in the print window

    // @part ai-bridge/hide-answers.js        this page's questions; answers hidden and shown
    // @part ai-bridge/show-answer.js         answers loaded again, one shown in a window

    // @part ai-bridge/answer-list.js         the list AI Answers

    // @part ai-bridge/settings-rows.js       the rows, groups and switches of the settings
    // @part ai-bridge/list-editor.js         a list of the reader's to change
    // @part ai-bridge/list-row.js            one row of it and its fields
    // @part ai-bridge/list-delete.js         a row deleted, the list restored
    // @part ai-bridge/settings-tab.js        Settings > AI
    // @part ai-bridge/settings.js            the settings in the tool's panel, the answer language
    // @part ai-bridge/keys.js                the keys A, G and ⇧ G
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
