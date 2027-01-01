// state.js - the options, and what the topics share and change

const FORMAT = typeof cfg.format === 'object' ? cfg.format : DF.formats[cfg.format || 'page-data'];
const place = cfg.folder || FC.folder({ key: 'folder:' + PAGE });
const G = together(place);
const ID = cfg.id || (cfg.id === undefined && !cfg.shared ? pageId() : null);
const DELAY = cfg.delay || 1000;
const EXT = (cfg.suffix.match(/\.\w+$/) || [''])[0];
const parts = [];
const outputs = [];
const hooks = {};
const fresh = {}; // {part: {unit: {n, at}}}: brought back on purpose since the last writing
let st = blank();
let state = 'wait';
let error = '';
let gen = 0; // goes up at Clear…: a write begun before it stops
let timer = 0;
let looks = [];
let wrote = null; // the file's text as this page last read or wrote it
let running = null;
let queued = null;
let foreign = {}; // {part: {unit: value}}: units the file has and this version of the page has no place for
let former = null; // the hash an earlier engine gave a text, for what it remembered of the file (adopt)
const told = {}; // {part: units of the file that could not be read}: said once
let first = 0; // when the oldest change that waits was made
let written = false; // the reader wrote on this page since it was opened
let heldBack = false; // a change from elsewhere waits until the reader leaves the field
let seen = ''; // {part: units} as they stood when they were written or read last, to find changes other code made

const lang = () => PC.norm(typeof cfg.lang === 'function' ? cfg.lang() : cfg.lang || PC.lang());
const T = (s, v) => PC.T(TEXT, s, v, lang());
const call = (x, ...a) => (typeof x === 'function' ? x(...a) : x);
const title = () => String(call(cfg.title) || document.title || 'page').normalize('NFC');
// the title without the signs a file name cannot have; the name of the file, {title}{suffix}
const stem = () =>
  String(call(cfg.stem) || title())
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'page';
const usual = () => call(cfg.fileName) || stem() + cfg.suffix;
const fileName = () => st.file || usual();
