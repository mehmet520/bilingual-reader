// option-key.js - ⌥ taken by the popover under the pointer

// ⌥ pressed over a trigger of a hover popover (a sticky note's icon, a word with a meaning) belongs to that popover: whoever else acts on
// ⌥ let go alone (the AI bridge) asks optionTaken() first, so that one press never opens two boxes
var OPTION = false;
document.addEventListener(
  'keydown',
  function (e) {
    if (e.key === 'Alt' && !e.repeat) OPTION = false;
  },
  true
);
