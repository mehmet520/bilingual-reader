/* Colour palettes (tema-modulu skill): the numbered colours a tool puts on its text (sentence and paragraph colours) and the values that go
   with them (the read-aloud highlight). ThemeEditor.palettes(options) gives the list in Settings, the editor, the storage and the CSS
   variables; README.md "Colour palettes": options and API. Needs theme-editor.js and the page core (sayfa-cekirdegi).
   The chosen colour is stored; the page shows the nearest tone on which its text reads 7:1 in the theme shown (shownOf). One calculation for
   every theme, the reader's own edit of a theme included; the tone itself is the theme editor's fit(). */
(function (root) {
  'use strict';
  // @part palettes/module.js       what the file shares: the theme editor, the texts, small helpers
  if (!TE || TE.palettes) return; // no theme editor, or a second copy of this file in the page
  // @part palettes/color.js        a colour of a palette on the page, and the nearest tone on which its text reads 7:1. Pure
  // @part palettes/fields.js       the values beside the numbered colours, and what is shown of a palette. Pure
  // ---------------------------------------------------------------- palettes(options)
  function palettes(o) {
    // @part palettes/host.js         what the page brings: its palette file, read from the page's JSON
    if (!PC || !factoryIn) {
      console.error('ThemeEditor.palettes: ' + (PC ? 'no factory colours' : 'the page core is missing'));
      return null;
    }
    // @part palettes/setup.js        one page's palettes: the options, the store
    // @part palettes/values.js       a palette with every value, File Colors and the shipped ones
    // @part palettes/reader.js       the reader's palettes: one record for the browser, the list, names
    // @part palettes/choice.js       which palette is chosen
    // @part palettes/opening.js      at the opening: the palettes the file brings, the colours of earlier versions
    // @part palettes/look.js         the theme shown: its colours as the browser has them
    // @part palettes/page.js         the colours on the page, and when they are drawn again
    // @part palettes/change.js       select, edit, duplicate, rename, remove, reset
    // @part palettes/elements.js     helpers for the list and the editor
    // One drawn copy. build() makes it (again when the language changes), sync() brings it up to date in place: a row or a colour field is
    // never replaced under the pointer, and a colour picker that is open stays open
    // from: what an earlier copy was doing when its element went away (the settings panel draws its rows anew in another language)
    function view(el, from) {
      // @part palettes/view-setup.js   one drawn copy: its state and its frame
      // @part palettes/view-list.js    the list of palettes
      // @part palettes/view-rename.js  a name edited in its row; a palette removed
      // @part palettes/view-colors.js  the numbered colours
      // @part palettes/view-fields.js  the other values
      // @part palettes/view-sync.js    the copy brought up to date, what it was doing, its end
      return V;
    }
    function mount(el) {
      let from = null;
      views = views.filter((v) => {
        if (v.el !== el && (v.el.isConnected || !v.was)) return true;
        from = v.state(); // a panel drawn anew left its old element behind: the new copy goes on where it was
        v.destroy();
        return false;
      });
      const v = view(el, from);
      views.push(v);
      v.sync();
      return api;
    }

    const api = {
      current: () => {
        const p = byId(cur);
        return Object.assign({ id: p.id, name: p.name, locked: !!p.locked }, full(p, FACTORY));
      },
      shown: () => shown,
      list: () =>
        all().map((p) => ({ id: p.id, name: p.name, sub: p.sub || '', locked: !!p.locked, selected: p.id === cur })),
      slot: (n) => shown.on[((n % shown.on.length) + shown.on.length) % shown.on.length],
      select,
      edit,
      duplicate,
      rename,
      remove,
      reset,
      mount,
      refresh: apply,
      choiceKeys: () => [choiceKey].concat(lastKey || []),
      destroy: () => {
        watch.disconnect();
        darkDevice.removeEventListener('change', apply);
        offStored();
        offLang();
        offClear();
        views.forEach((v) => v.destroy());
        views = [];
        if (sheet) sheet.remove();
      },
    };
    apply();
    return api;
  }

  Object.assign(palettes, { TEXT, shownOf, cssOf, over });
  Object.assign(TE, { palettes, nearest, textOn });
})(typeof window !== 'undefined' ? window : this);
