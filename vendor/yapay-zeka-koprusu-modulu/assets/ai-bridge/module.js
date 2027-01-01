// module.js - texts, prompts, question sets, services; the signs in the files

var TEXT = []; // [[en, tr, de]] interface strings (ai-bridge-text.json)
var PROMPTS = {}; // {en: {preamble, chatintro, ...}, tr, de} (ai-bridge-prompts.json)
var SETS = {}; // the question sets of the page: {general, shared, science …} (question-sets/*.json; head() puts in general and the ones the page asks for)
var SERVICES = []; // the built-in AI services (ai-services.json)
var SEP = '\n\n<!-- next entry -->\n\n',
  NEXT = /\n\n<!-- next entry -->\n\n(?=---\ntype: )/; // NEXT: where a list is split: the line between two records, not one a question quotes (Gemini 37)
var FENCE = /\n(`{3,})text\n([\s\S]*?)\n\1(?=\n|$)/;
var END = '<!-- ai-answers:end -->';
var MAXQ = 2000,
  RECENT = 2 * 3600 * 1000;
