// host.js - what the page brings: its palette file, read from the page's JSON

const PC = root.PageCore;
const doc = document.documentElement;
const json = (id) => {
  try {
    return JSON.parse(document.getElementById(id).textContent);
  } catch (e) {
    return null;
  }
};
const factoryIn = o.factory || json('colorFactory') || json('colorDefaults');
