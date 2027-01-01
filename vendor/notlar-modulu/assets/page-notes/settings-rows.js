// settings-rows.js - the rows of the settings module

// the other modules: the setting, the single keys (the page core's registry: they need ayarlar-modulu), the Contents view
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
      return !!file.parts.scratch;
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
