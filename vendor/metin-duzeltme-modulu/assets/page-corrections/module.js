// module.js - the version, the signs, the reasons of a flag

const PC = window.PageCore;
const CT = window.CorrectionText;
const TEXT = []; // [[en, tr, de]], page-corrections-text.json, pushed by head()
const KEEP_DONE = 180 * 86400000; // how long a correction that is in the page is kept (README.md, Decisions)
const ICON = {
  edit: '<path d="M10.8 2.6l2.6 2.6L5.6 13l-3.2.6.6-3.2z"/><path d="M9.2 4.2l2.6 2.6"/>',
  flag: '<path d="M4 14V2.5"/><path d="M4 3h7.5l-1.8 2.8 1.8 2.7H4"/>',
  trash: '<path d="M2.5 4.5h11M6.3 4.5V2.8h3.4v1.7M4 4.5l.7 8.7h6.6l.7-8.7M6.7 6.8v4.4M9.3 6.8v4.4"/>',
  later: '<circle cx="8" cy="8" r="5.7"/><path d="M8 4.7V8l2.3 1.6"/>',
  check: '<path d="M3.2 8.6l3.1 3.1 6.5-7"/>',
  go: '<path d="M3 8h9.5M8.8 4.2L12.6 8l-3.8 3.8"/>',
};
const icon = (n) =>
  `<svg class="tc-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${ICON[n]}</svg>`;
const esc = PC.esc;
const clean = (s) => String(s).replace(/\s+/g, ' ').trim();
const isText = (x) => typeof x === 'string';
const REASONS = [
  { id: 'wrong', label: 'Wrong' },
  { id: 'typo', label: 'Typo' },
  { id: 'unclear', label: 'Hard to understand' },
  { id: 'display', label: 'Not shown correctly' },
  { id: 'other', label: 'Something else' },
];

// A flag the reader set to come back to a place, not because it is wrong: it is never sent, and a page made again does not make it done
const LATER = { id: 'later', label: 'Look at it later' };
const isLater = (x) => x.kind === 'flag' && x.reason === LATER.id;
