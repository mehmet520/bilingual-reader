// state.js - what the topics share and change

// the Ask AI window
let cur = null, // the place asked about
  back = null, // the element the focus goes back to
  act = 'save', // the way its first button goes: save, send or copy
  rq = null; // the ready question written into the box
let styleText = {}, // the texts of answer styles the reader changed for this question ({id: text}), until the window closes
  textOpen = false; // whether the box with that text is open
// the buttons near the marked text
let barX = null, // the marked text they stand at
  down = false, // a mouse button is pressed
  upAt = { x: -1e4, y: -1e4, t: 0 }, // where and when it was let go
  armed = null, // their button that is pressed
  barT = 0, // the wait before they come
  lastPtr = ''; // mouse, touch or pen
let dbl = false; // the marked text is a double-click's word: nothing from the bridge on it until the next press or selection key (the word box may be open there)
// the AI's answers. ANS: {anchor: {items: [asked …, one for each answer], ids: [...], doc: '<!DOCTYPE html>…' (that anchor's answers, clean, for a sandboxed frame)}}
let ANS = {},
  QS = [], // this page's questions
  answered = {}, // {question id: 'shown' or 'hidden'} of those with an answer
  counts = {}, // {question id: how many answers}
  pend = {}; // {question id: 1} of a deletion whose Undo is still offered
// the same for paper
let ONE = {}, // {id: the answer itself}
  DRAWN = {}, // {id: {src, html}}: an answer with its formulas drawn
  drawF = null; // the hidden frame that draws them
// the lists to change in Settings: the row that is open, a new row without a text
let openRow = { questions: {}, styles: {} },
  draft = {};
