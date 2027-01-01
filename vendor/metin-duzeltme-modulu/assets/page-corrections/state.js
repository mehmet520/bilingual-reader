// state.js - what the topics share and change

let items = {}; // id -> the record
let state = {}; // id -> {el, state: 'waiting' | 'changed' | 'missing' | 'quiet'}; not kept
const original = new Map(); // a text's element -> {nodes, text}: as the page was made
let drawn = new Map(); // element -> what is drawn on it, as JSON
let held = false; // another tab's change waits while the window is open
let clash = null;
