// module.js - the page core, measures, keys

var TEXT = []; // [[en, tr, de]], from reading-view-text.json
var PC = window.PageCore;
var P = PC.places;
var root = document.documentElement;
var DOWN = 24; // px the reader scrolls down before the bar goes, and up before it comes back; slow or fast does not matter
var UP = 8;
var GAP = 12; // between the bar and a place shown under it
var KEYS = { next: 'n', previous: 'p', nextStep: ']', previousStep: '[', toolbar: 'h', view: null, markRead: null };
