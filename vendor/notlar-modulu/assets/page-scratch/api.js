// api.js - what the tool gets: PageScratch.create() gives it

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
