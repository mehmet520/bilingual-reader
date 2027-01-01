// measures.js - what every topic uses: the blocks of a text, Reduce Motion, a touch screen

var esc = PC.esc;
var WS = /\s/;
var HL = !!(window.CSS && CSS.highlights && window.Highlight);
var BLOCK = 'p, li, h2, h3, h4, h5, h6, dd, dt, td, th, blockquote, figcaption, pre';
var reduce = function () {
  return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
};
var coarse = function () {
  return !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
};
