// module.js - what the file shares: the theme editor, the texts, small helpers

const TE = root.ThemeEditor;
const TEXT = [];
const MIN = 7; // text on a colour of a palette (web-uygulama-standartlari.md §7)
const HEX = /^#[0-9a-f]{6}$/i;
const HEXA = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
const isRec = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const copyOf = (v) => (Array.isArray(v) ? v.slice() : v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
