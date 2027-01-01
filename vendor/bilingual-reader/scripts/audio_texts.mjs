// Takes the sentences to record for read-aloud from the page itself (build_reader.py --audio): the page splits sentences with the browser's
// sentences (the page core's rule, its line breaks, its paragraphs in parts); instead of imitating all of it in Python the texts are taken in a headless
// Edge/Chrome with the page's unitsOf() function, so the recorded sentence is exactly the sentence read.
// Usage: node audio_texts.mjs <html file> [tr,de]  ->  stdout: {"en": ["sentence", ...], ...} (in page order)
// The second argument lists the tabs to record (all if missing). Each sentence of a recorded tab goes under its own language's key (unitsOf lang:
// the sentence's, else the block's, else the tab's language): a sentence in a secondary language of the source is recorded with its own voice, that language need not be chosen separately.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
// Messages in the language of READER_UI_LANG (de|tr|en; default English), German and Turkish in messages.json
const MSGS = (() => {
  try {
    return JSON.parse(readFileSync(new URL('./messages.json', import.meta.url), 'utf8'));
  } catch {
    return {};
  }
})();
const msg = (t) => (MSGS[t] || {})[(process.env.READER_UI_LANG || 'en').slice(0, 2)] || t;

const FILE = process.argv[2];
const TABS = process.argv[3] ? process.argv[3].split(',') : null;
const EDGE = [
  process.env.READER_BROWSER,
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ...['microsoft-edge', 'google-chrome', 'chromium'].map((n) =>
    spawnSync('which', [n], { encoding: 'utf8' }).stdout?.trim()
  ),
].find((p) => p && existsSync(p));
if (!EDGE) {
  console.error(msg('Audio skipped: Edge, Chrome or Chromium not found (the path can be given with READER_BROWSER).'));
  process.exit(3);
}
// Each run opens its own profile: with a fixed profile processes running at the same time closed each other's Edge
// (5 of 8 parallel jobs ended silent). An old Edge cannot take over the page in a new profile; below only this file's tab is used anyway
const prof = mkdtempSync(join(tmpdir(), 'reader-edge-audio-'));
// The browser takes a free port (--remote-debugging-port=0) and writes it into the profile: a port drawn at random was
// sometimes taken by a browser of another run at the same time (parallel tests, two jobs)
const port = () => +readFileSync(join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0];
// Keychain: the browser runs with the user's real home (from the user database, not $HOME) and --use-mock-keychain.
// With a temporary HOME (tests) Edge found no login keychain and asked authd for system.keychain.create.loginkc: macOS
// showed "Keychain Not Found" with Reset To Defaults, which would wipe the user's keychain. --use-mock-keychain alone did
// not stop it (measured); it keeps the "Safe Storage" item out of the Keychain. --password-store=basic is its Linux
// counterpart (not in the macOS build). `open` passes our environment to the browser, so the real home goes there too.
const BENV = { ...process.env, HOME: userInfo().homedir };
const ARGS = [
  '--headless=new',
  '--disable-component-update',
  `--remote-debugging-port=0`,
  `--user-data-dir=${prof}`,
  '--window-size=1280,900',
  '--use-mock-keychain',
  '--password-store=basic',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-component-update',
  '--disable-background-networking',
  '--incognito',
  `file://${FILE}`,
];
// A browser inside an .app starts through Launch Services (open -n), not as our child: the browser is then responsible for
// itself. As a child, a pending self-update of Edge was charged to the app that started the worker, and macOS showed
// '"Bilingual-Reader.app" was prevented from modifying apps on your Mac'. It is stopped by its own profile folder.
const APP = EDGE.includes('.app/Contents/MacOS/') ? EDGE.slice(0, EDGE.indexOf('.app/') + 4) : null;
// On a CI runner (a VM, no logged-in desktop) open -a started no browser: the port never answered. When the port stays
// silent for 8 s the browser is started directly as our child (READER_NO_OPEN=1 does that at once).
const direct = () => spawn(EDGE, ARGS, { stdio: 'ignore', detached: true, env: BENV });
let viaOpen = APP && !process.env.READER_NO_OPEN;
const edge = viaOpen
  ? spawn(process.env.READER_OPEN || '/usr/bin/open', ['-n', '-g', '-j', '-a', APP, '--args', ...ARGS], {
      stdio: 'ignore',
      env: BENV,
    })
  : direct();
const stopEdge = () => {
  spawnSync('/usr/bin/pkill', ['-KILL', '-f', '--', `--user-data-dir=${prof}`]);
  spawnSync('/bin/sleep', ['0.5']);
  try {
    rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); // this run's own folder
  } catch {}
};
process.on('exit', stopEdge);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws,
  id = 0;
const pending = new Map();
// a cold start on a clean machine (CI runner) took longer than 10 s; without a page the run ends with a message, not a TypeError
let answered = false;
for (let i = 0; i < 150 && !ws; i++) {
  if (i === 40 && viaOpen && !answered) {
    // open -a may still start the browser later (CI runner: after this run had ended, 4 processes were left): the open
    // request is stopped, and a sweeper outliving this run removes whatever starts later with this run's own profile
    viaOpen = false;
    try {
      edge.kill('SIGKILL');
    } catch {}
    spawn('/bin/sh', ['-c', `sleep 45; /usr/bin/pkill -KILL -f -- '--user-data-dir=${prof}'`], {
      stdio: 'ignore',
      detached: true,
    }).unref();
    direct();
  }
  try {
    const list = await (await fetch(`http://127.0.0.1:${port()}/json`)).json();
    answered = true;
    const page = list.find(
      (t) =>
        t.type === 'page' &&
        decodeURI(t.url).replace('file:///private/', 'file:///') ===
          `file://${FILE}`.replace('file:///private/', 'file:///')
    );
    if (page) ws = new WebSocket(page.webSocketDebuggerUrl);
  } catch {}
  if (!ws) await sleep(200);
}
if (!ws) {
  console.error(msg('Audio skipped: the browser did not open the page in 30 s.'));
  process.exit(3);
}
if (ws.readyState !== 1) await new Promise((r) => (ws.onopen = r));
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) {
    pending.get(d.id)(d);
    pending.delete(d.id);
  }
};
const send = (method, params = {}) =>
  new Promise((r) => {
    const i = ++id;
    pending.set(i, r);
    ws.send(JSON.stringify({ id: i, method, params }));
  });
await sleep(1500);
const r = await send('Runtime.evaluate', {
  returnByValue: true,
  expression: `(()=>{window.AYAH_WHOLE=true;const out={},TABS=${JSON.stringify(TABS)};
  for(const l of LANGS){if(TABS&&!TABS.includes(l))continue;out[l]=out[l]||[];
   [...document.querySelectorAll('main article')].flatMap(a=>TL.units(a,l)).filter(b=>b.tagName!=='PRE')
    .forEach(b=>unitsOf(b).forEach(u=>(out[u.lang]=out[u.lang]||[]).push(u.text)));}
  out._ayah={};[...document.querySelectorAll('main article')].flatMap(a=>LANGS.flatMap(l=>TL.units(a,l))).filter(b=>b.matches('p[data-ayah]')).forEach(b=>{
   const l=langOf(b);(out._ayah[l]=out._ayah[l]||{})[paraText(b)]=b.dataset.ayah;});return out})()`,
});
const v = r.result?.result?.value;
if (!v) {
  console.error(
    msg('Audio skipped: sentences could not be read'),
    JSON.stringify(r.result?.exceptionDetails || r.error)
  );
  process.exit(1);
}
// Exit when writing is done: process.exit dropped the part not yet written to the pipe (cut at 60 KB)
process.stdout.write(JSON.stringify(v), () => {
  ws.close();
  stopEdge();
  process.exit(0);
});
