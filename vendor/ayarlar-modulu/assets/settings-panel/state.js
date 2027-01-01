// state.js - what the topics share: the registered rows, the panel's elements, what is open; the device

var tabs = [],
  groups = [],
  rows = [],
  known = {}, // what this page last knew of a row, and of the theme edits, as it stands in the storage
  knownThemes,
  byKey = {},
  listeners = [],
  langHooks = [];
var el = null,
  scrim = null,
  btn = null,
  built = false,
  cur = null,
  isOpen = false,
  back = null;
var PRESETS = null,
  paintN = 0,
  tEd = null;
var mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
var MAC = PC.MAC;
var narrow = function () {
  return innerWidth < 600;
};
var coarse = function () {
  return !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
};
