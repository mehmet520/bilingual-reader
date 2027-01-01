// window-html.js - the window's tabs and toolbar

// the window (wide) or the Contents view (narrow)
// the toolbar: name (aria-label), tip with a verb and the shortcut (ui-template §10.2; Gemini 40); B, I, S show whether the marked text
// has them (aria-pressed); one Tab stop, ← → Home End go through it (APG Toolbar; Claude L10)
var MODK = function (k) {
  return PC.combo ? PC.combo('mod', k) : '⌘ ' + k;
};
function html() {
  var tb = [
    ['bold', 'B', 'Bold', mt('Makes the selected text bold ({k})', { k: MODK('B') }), 1],
    ['italic', 'I', 'Italic', mt('Makes the selected text italic ({k})', { k: MODK('I') }), 1],
    ['strikeThrough', 'S', 'Strikethrough', mt('Strikes through the selected text'), 1],
    ['list', '•', 'List', mt('Turns the line into a list item, or back into text')],
    [
      'check',
      '☐',
      'To-Do',
      mt('Turns the line into a to-do with a checkbox, or back into text ({k} ticks it)', { k: MODK('↩') }),
    ],
    ['quote', '❝', 'Quote', mt('Turns the line into a quote, or back')],
  ];
  return (
    '<div class="psc-bar" title="' +
    esc(mt('Drag to move the window; double-click: back to its place')) +
    '"><h2 class="psc-h" id="' +
    uid +
    '-h">' +
    esc(mt('Scratchpad')) +
    '</h2>' +
    '<button type="button" class="psc-b pc-hit psc-x" title="' +
    esc(mt('Closes the Scratchpad (Esc)')) +
    '">' +
    PC.icon('close') +
    '<span>' +
    esc(mt('Close')) +
    '</span></button></div>' +
    '<div class="psc-tabbar"><div class="psc-tabs" role="tablist" aria-label="' +
    esc(mt('Notes of the Scratchpad')) +
    '"></div><span class="psc-tabacts"></span></div>' +
    '<div class="psc-tools" role="toolbar" aria-label="' +
    esc(mt('Formatting')) +
    '">' +
    tb
      .map(function (t, i) {
        return (
          '<button type="button" class="psc-b pc-hit psc-f" data-f="' +
          t[0] +
          '" tabindex="' +
          (i ? -1 : 0) +
          '" aria-label="' +
          esc(mt(t[2])) +
          '" title="' +
          esc(t[3]) +
          '"' +
          (t[4] ? ' aria-pressed="false"' : '') +
          '>' +
          esc(t[1]) +
          '</button>'
        );
      })
      .join('') +
    '<span class="psc-sp"></span><button type="button" class="psc-b pc-hit psc-copy" tabindex="-1" title="' +
    esc(mt('Copies every Scratchpad note as Markdown')) +
    '">' +
    esc(mt('Copy All')) +
    '</button>' +
    '<button type="button" class="psc-b pc-hit psc-dl" tabindex="-1" title="' +
    esc(mt('Saves the notes file of this page in Downloads')) +
    '">' +
    esc(mt('Download')) +
    '</button>' +
    '<button type="button" class="psc-b pc-hit psc-del" tabindex="-1" aria-label="' +
    esc(mt('Delete Note')) +
    '" title="' +
    esc(mt('Delete Note')) +
    '">' +
    TRASH +
    '</button></div>' +
    '<div class="psc-ed" id="' +
    uid +
    '-ed" contenteditable="true" role="textbox" aria-multiline="true" aria-label="' +
    esc(mt('Scratchpad')) +
    '" data-ph="' +
    esc(mt('Write here…')) +
    '" spellcheck="true"></div>' +
    '<p class="psc-where"></p>' +
    ['e', 's', 'w', 'n', 'se', 'sw', 'ne', 'nw']
      .map(function (k) {
        return '<div class="psc-rz psc-rz-' + k + '" data-e="' + k + '" aria-hidden="true"></div>';
      })
      .join('')
  );
}
// where the pad is kept: the folder (live), or why the folder cannot be written now, with what to do (the notes' rule, Codex 6; Gemini 6)
function where() {
  return file.line(doc(), 'psc-b', at === pads.folder);
}
