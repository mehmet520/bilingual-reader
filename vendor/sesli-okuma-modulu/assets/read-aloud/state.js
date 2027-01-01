// state.js - what the topics share and change

// The queue. S.src: a place in the page {b: block, U: its items, k}, or a list {L: items, i}
// lim: 's' only this sentence, 'b' this block; rep: how often the unit was read already; st: where it all began; alt: the other language's turn (P: its items, pi)
const S = {
  st: 'idle',
  src: null,
  u: null,
  gen: 0,
  timer: 0,
  vt: 0,
  w: null, // the watch over the sentence the voice says (utterance.js)
  cx: 0,
  follow: true,
  was: true,
  wl: null,
  skip: new Set(),
  sel: null,
  selT: 0,
  boff: 0,
  bi: 0,
  ir: 0,
  kick: false,
  ended: null,
  lang: '',
};
let CHOICE = {}, // {language: {voice, rate}}, for every page
  BROKEN = {}, // voices left out for a week: {voice: [why, when, browser]}
  FAILS = {}, // how often a voice failed one after the other
  RECCHOICE = {}, // {language: the voice chosen instead of this page's recording}
  PLACE = null; // the last sentence read: {block, n, text, lang, done}
let PROG = null; // the items of the section being read, for its line (progress)
let voiceBox = null, // the rows of the voices and of the sleep timer in Settings, once they are drawn
  sleepBox = null;
