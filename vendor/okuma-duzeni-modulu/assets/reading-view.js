// reading-view.js - the reading view of a single-file HTML tool (okuma-duzeni-modulu skill): one section at a time or all of them one
// after the other, the way from section to section (links at a section's end, N and P, ← →, a swipe), the place the reader left and the
// browser's Back to it, read marks, a toolbar that moves away while the reader scrolls down, a progress line and Skip to Text.
// One global: ReadingView. Needs the page core (PageCore with places and menu); the settings module, when the page has it, keeps the view
// and the toolbar's switch. API and decisions: README.md.
// Its topics stand in reading-view/, one file each; they are put in here (sayfa-cekirdegi/scripts/page_core.py, joined) and share the scope they stand in.
var ReadingView =
  window.ReadingView ||
  (function () {
    'use strict';
    var VERSION = '1.5.0';
    // @part reading-view/module.js         the page core, measures, keys

    // @part reading-view/elements.js       small questions to an element

    function create(cfg) {
      // @part reading-view/setup.js          the options, what the topics share
      // @part reading-view/sections.js       the sections, and the one being read
      // @part reading-view/toolbar.js        the toolbar that moves away
      // @part reading-view/progress.js       the section at the reading line, how far the reader is
      // @part reading-view/steps.js          the headings inside a section
      // @part reading-view/going.js          a section or a place is brought under the toolbar
      // @part reading-view/place.js          the place the reader left
      // @part reading-view/read-marks.js     Mark as Read
      // @part reading-view/document.js       the read marks in the page's file
      // @part reading-view/former.js         the records of earlier versions
      // @part reading-view/section-end.js    what stands at the end of a section
      // @part reading-view/view.js           Single Page and Continuous Scroll
      // @part reading-view/keys.js           keys, a swipe
      // @part reading-view/settings-rows.js  the rows of the settings module
      // @part reading-view/furniture.js      Skip to Text, ↑ ↓, the progress line
      // @part reading-view/links.js          links inside the page, the browser's Back
      // @part reading-view/start.js          the page is read, the events that move it
      // @part reading-view/api.js            RV
      if (cfg.start !== false) begin();
      return RV;
    }

    return { create: create, TEXT: TEXT, VERSION: VERSION, version: VERSION };
  })();
window.ReadingView = ReadingView;
// @part reading-view/declaration.js  what the page set-up (sayfa-kurulumu-modulu) has to know
