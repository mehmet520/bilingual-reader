// icons.js - the pictures of the buttons

const NUMS = /[\u2460-\u2473\u24EA-\u24FF\u2776-\u2793]/; // circled numbers are marks, not text
const ICON = {
  play: '<path d="M5 3.2v9.6l8-4.8z" fill="currentColor"/>',
  pause: '<path d="M5.5 3.5v9M10.5 3.5v9" stroke-width="2.4"/>',
  prev: '<path d="M12 3.5v9L5.5 8zM4 3.5v9"/>',
  next: '<path d="M4 3.5v9L10.5 8zM12 3.5v9"/>',
  swap: '<path d="M3 5.5h9l-2.5-2.5M13 10.5H4l2.5 2.5"/>',
  repeat: '<path d="M3 7V6a2 2 0 0 1 2-2h7l-2-2M13 9v1a2 2 0 0 1-2 2H4l2 2"/>',
  gear: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6 5 5M11 11l1.4 1.4M12.4 3.6 11 5M5 11l-1.4 1.4"/>',
  close: '<path d="M4 4l8 8M12 4l-8 8"/>',
  speaker: '<path d="M2.5 6v4h2.6L9 13V3L5.1 6zM11 5.6a3.4 3.4 0 0 1 0 4.8M12.8 3.8a6 6 0 0 1 0 8.4"/>',
};
// (the settings button looks like the settings module's own)
const svg = (n) =>
  n === 'gear' && window.SettingsPanel && SettingsPanel.icon
    ? SettingsPanel.icon('gear')
    : '<svg class="ra-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
      ICON[n] +
      '</svg>';
