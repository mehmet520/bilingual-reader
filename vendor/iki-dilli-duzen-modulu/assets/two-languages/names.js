// names.js - the layouts' names, what counts as a text

var TEXT = []; // [[en, tr, de]] (two-languages-text.json, pushed by head() or the host)
var PC = window.PageCore;
var LAYOUTS = ['side', 'paragraph', 'sentence'];
var NAME = { side: 'Side by Side', paragraph: 'Under Each Paragraph', sentence: 'Under Each Sentence' };
var RTL = /^(?:ar|fa|he|ur|ps|yi|dv|ckb|sd|ug)(?:-|$)/;
var SUB = '.tl-sub'; // a sentence of the second language inside a paragraph of the first
// a block that is one unit of the text, whatever it holds; the boxes units stand in; what is cut into sentences; what a sentence's end may cut in two
var UNIT_TAGS =
  /^(?:P|H[1-6]|LI|PRE|DT|DD|TABLE|FIGURE|DETAILS|HR|IMG|VIDEO|AUDIO|IFRAME|CANVAS|SVG|MATH|FORM|FIELDSET|DIALOG)$/i;
var BOX_TAGS = /^(?:DIV|SECTION|ARTICLE|UL|OL|DL|BLOCKQUOTE|HEADER|FOOTER|MAIN|ASIDE)$/;
var PROSE = /^(?:P|LI|DT|DD|TD|TH|DIV|BLOCKQUOTE|SECTION)$/;
var INLINE = /^(?:STRONG|EM|B|I|A|U|S|SPAN|MARK|CITE|Q|SMALL|SUB|SUP|DFN|ABBR|INS|DEL|FONT)$/;
var ONCE = /^(?:PRE|FIGURE|IMG|TABLE|MATH|SVG|HR)$/i; // the same in both languages (a program, a picture): shown once under the text
var WHOLE = '.katex, math, svg, button, input, select, textarea, label, ruby, code, [data-wm-key], .tpair';
var CLASSES = [
  'tl-side',
  'tl-box',
  'tl-cell',
  'tl-lines',
  'tl-under',
  'tl-sub',
  'tl-in',
  'tl-sent',
  'tl-low',
  'tl-split',
];
var VARS = ['--tl-at', '--tl-gap', '--tl-base'];

var ALONE = 0.7; // matchBlocks: what a paragraph without a counterpart costs (measured on four study pages with explanations in two languages)
