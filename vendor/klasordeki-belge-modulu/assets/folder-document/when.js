// when.js - when it reads and writes; Clear This File's Browser Data…

function changed() {
  written = true;
  const now = collect();
  absent(now);
  if (returned(now)) {
    read(); // (another tab may have written meanwhile)
    keep();
  }
  noteSoon(250);
  clearTimeout(timer);
  const s = place.state();
  if (s === 'paused') G.paused();
  // a second after the last key, and every ten seconds while he writes without a pause
  if (!first) first = Date.now();
  if (s === 'live' || s === 'missing')
    timer = setTimeout(sync, Math.max(0, Math.min(DELAY, first + 10 * DELAY - Date.now())));
  emit('state');
}
// the file is looked at: another browser, a person or an AI may have written it
async function check() {
  if (place.state() !== 'live' || running || st.ask) return;
  if (wrote === null) return void sync();
  try {
    const f = await home().then((d) => FC.read(d, st.file));
    if ((f ? f.text : null) !== wrote || Object.keys(missing()).length) sync();
  } catch (e) {
    sync();
  }
}
function look() {
  looks.forEach(clearTimeout);
  looks = LOOK.map((ms) => setTimeout(check, ms));
}
let lastLook = 0;
const back = () => {
  if (document.hidden || Date.now() - lastLook < 800) return;
  lastLook = Date.now();
  check();
};
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) back();
  else if (timer || (place.state() === 'live' && Object.keys(missing()).length)) sync();
});
addEventListener('focus', back);
addEventListener('pagehide', () => {
  if (timer) sync();
});
// the reader left a field whose change from elsewhere was held back, or another open copy of the page changed something and may be asleep or closed by now
document.addEventListener('focusout', () => {
  if (parts.some((p) => p.busy) && wrote !== null && place.state() === 'live')
    setTimeout(() => !timer && !running && (heldBack || seen !== JSON.stringify(collect())) && sync(), 0);
});
let stored = 0;
function heard() {
  clearTimeout(stored);
  stored = setTimeout(() => {
    if (place.state() !== 'live') return;
    if (running || timer) return heard(); // what is under way may have begun before the other tab wrote
    read(); // what the other tab has written and this page shows is no change of its own
    if (Object.keys(missing()).length) sync();
    else emit('state');
  }, DELAY * 2);
}
// without an event (Safari, a page opened from a file; the reader comes back): only when the shared memory itself has changed
let lastText = null;
PC.onStored((e) => {
  noteSoon(0, true); // after the page has taken what another tab wrote, before the reader can change it
  let t = null;
  try {
    t = localStorage.getItem(rec.key);
  } catch (x) {}
  if (!e && t === lastText) return;
  lastText = t;
  heard();
});

// Clear This File's Browser Data…: here (own) or in another open copy. The page is empty now and forgets the folder; the file stays as it is
function cleared(here) {
  gen++;
  carried = null;
  busy = 0;
  clearTimeout(timer);
  looks.forEach(clearTimeout);
  timer = 0;
  st = blank();
  shown = {};
  away = {};
  pending = {};
  own = null;
  common = memory({});
  unkept = false;
  wrote = null;
  if (!cfg.shared && place.state() !== 'none') place.forget();
  if (!here) emit('state');
}
if (!cfg.shared)
  PC.onClear((info) => {
    if (!info || !info.keys || info.keys.includes(KEY) || place.state() !== 'none') cleared(true);
  });
