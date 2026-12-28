// page_modules_test.mjs - the reading page on the shared page modules (headless Edge with a throwaway profile, network blocked, mock
// engine, word meanings): one ☰; a Find match in a closed word list is reached and the list opens; Print… from ⋯ More and ⌘ P, the
// choice applied on beforeprint (a word list left out is hidden in print); S a sticky note, ⇧ S the Scratchpad; no key conflict and
// no key of a fixed meaning used otherwise; the timer's + inside its panel leaves the text size; the reader's earlier settings
// (Single-key shortcuts, Notices, Display language) carried over once. Usage: node page_modules_test.mjs <repo> [folder for screenshots]
//   -> last line JSON {"ok": bool, "failed": [...]}
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const K = resolve(process.argv[2]), SHOTS = process.argv[3]
const T = mkdtempSync(join(tmpdir(), 'modules-page-'))
const PY = process.env.OKUMA_PYTHON || join(process.env.HOME, 'Agent-Works/00_Ortak/python3')
const env = { ...process.env, OKUMA_CACHE: 'off', OKUMA_SESSIZ: '1', OKUMA_UI_LANG: 'en', WORD_LEVELS_DIR: mkdtempSync(join(tmpdir(), 'modules-levels-')) }
writeFileSync(join(T, 'a.txt'), 'Heute lernen wir eine schwierige Sprache. Das braucht vor allem Geduld.\n\nWir spielen gemeinsam im Garten.\n\nDie Kinder malen Bilder. Sie zeigen sie den Eltern.\n')
spawnSync(PY, [join(K, 'make_reader.py'), join(T, 'a.txt'), '--hedef', join(T, 'o'), '--langs', 'tr', '--engine', 'mock', '--fallback', 'none', '--word-meanings', '--word-range', '100-150'], { env, encoding: 'utf8', timeout: 300000 })
const FILE = join(T, 'o', readdirSync(join(T, 'o')).find((f) => f.endsWith('.html')))
const EDGE = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
const port = () => +readFileSync(join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]   // the browser takes a free port and writes it into its profile
const prof = mkdtempSync(join(tmpdir(), 'pm-edge-'))
const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--use-mock-keychain', '--window-size=1280,860', '--no-first-run', '--force-device-scale-factor=1',
  '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', `file://${FILE}`], { stdio: 'ignore', detached: true })
process.on('exit', () => { try { process.kill(-edge.pid, 'SIGKILL') } catch {}; spawnSync('/bin/rm', ['-rf', prof, T, env.WORD_LEVELS_DIR]) })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let ws, id = 0; const pend = new Map(), errors = []
for (let i = 0; i < 60 && !ws; i++) { try { const p = (await (await fetch(`http://127.0.0.1:${port()}/json`)).json()).find((t) => t.type === 'page'); if (p) ws = new WebSocket(p.webSocketDebuggerUrl) } catch {}; await sleep(200) }
if (!ws) { console.log('{"ok": false, "failed": ["no Edge"]}'); process.exit(1) }
if (ws.readyState !== 1) await new Promise((r) => (ws.onopen = r))
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id) }
  if (d.method === 'Runtime.exceptionThrown') errors.push((d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 200)) }
const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
const js = async (e) => { const r = await cdp('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); return r.result?.exceptionDetails ? 'EXC ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300) : r.result?.result?.value }
const shot = async (n) => { if (SHOTS) writeFileSync(join(SHOTS, n + '.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')) }
// a real key (the page core's registry and the modules listen to the document)
const key = async (k, mods = 0) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: k, code: k.length === 1 && /[a-z]/i.test(k) ? 'Key' + k.toUpperCase() : k === '+' ? 'BracketRight' : k, text: type === 'keyDown' && !(mods & 6) && k.length === 1 ? k : undefined, modifiers: mods, windowsVirtualKeyCode: k === 'Escape' ? 27 : k.toUpperCase().charCodeAt(0) }); await sleep(250) }
await cdp('Runtime.enable'); await sleep(1500)
const out = {}
out.oneButton = await js(`[!!document.getElementById('navbtn')?.querySelector('svg'),!document.getElementById('navpeek'),!!CP&&!!FIND&&!!PRN&&!!NOTES&&!!SCR&&!!AI&&!!TMR]`)
out.keys = await js(`[PC.keys.conflicts().length,PC.keys.misused().length,PC.keys.key('reader.layout'),PC.keys.key('stickyNote'),PC.keys.key('scratchpad'),PC.keys.key('find'),PC.keys.key('contents'),PC.keys.key('timer'),PC.keys.key('reader.read')]`)
// a Find match inside a closed word list (Words): the list opens and the match is in view
await js(`CP.close();document.querySelectorAll('.wallbtn[aria-expanded="true"]').forEach(b=>b.click());1`)
out.listClosed = await js(`byId('wl-word-p')?.hidden`)
await key('/'); await cdp('Input.insertText', { text: 'gemeinsam' }); await sleep(500)
out.find = await js(`(async()=>{const n=FIND.hits();for(let i=0;i<n;i++){const r=FIND.currentRange(),e=r&&r.startContainer.parentElement;if(e&&e.closest('.wpan')){await new Promise(r=>setTimeout(r,300));const b=r.getBoundingClientRect();
  return [n,e.closest('.wpan').id,!e.closest('.wpan').hidden,b.top>=0&&b.bottom<=innerHeight];}FIND.next();await new Promise(r=>setTimeout(r,150));}return [n,'none']})()`)
await shot('find-in-word-list')
await key('Escape')
// Print… from ⋯ More and ⌘ P; the word list left out of print is hidden in print (the choice applied on beforeprint)
out.printMenu = await js(`(async()=>{byId('morebtn').click();byId('mPrint').click();await new Promise(r=>setTimeout(r,200));const a=PRN.isOpen()&&!!document.querySelector('dialog[open] #brprint');PRN.close();return a})()`)
await key('p', 4); await sleep(200)
// the review's #6: Cancel keeps the stored choice of the word lists, Print… keeps the new one (the print window itself is not opened here)
out.printKey = await js(`(async()=>{window.print=()=>{window.PRINTED=(window.PRINTED||0)+1};const a=PRN.isOpen();let c=byId('wprint-word');const on=c&&c.checked;if(c&&on)c.click();PRN.close();
  await new Promise(r=>setTimeout(r,150));const kept=WM.printKinds().includes('word');PRN.open();await new Promise(r=>setTimeout(r,150));c=byId('wprint-word');if(c&&c.checked)c.click();document.querySelector('dialog[open] .prn-go').click();
  await new Promise(r=>setTimeout(r,300));return [a,!!c,on,kept,!WM.printKinds().includes('word'),window.PRINTED===1]})()`)
out.beforePrint = await js(`(()=>{const p=byId('wl-word-p');dispatchEvent(new Event('beforeprint'));const a=getComputedStyle(p).display==='none'||p.hidden||p.classList.contains('prn-off');dispatchEvent(new Event('afterprint'));const c=byId('wprint-word');if(c&&!c.checked)c.click();return a})()`)
// S: a sticky note at the marked text; ⇧ S: the Scratchpad
out.note = await js(`(()=>{const p=document.querySelector('main .v[data-v="de"] p[data-p="1"]');p.scrollIntoView({block:'center'});const r=document.createRange();r.selectNodeContents(p);getSelection().removeAllRanges();getSelection().addRange(r);return 1})()`)
await key('s'); await sleep(400)
out.note = await js(`[NOTES.notes().length,!!document.querySelector('dialog[open]')]`)
await key('Escape'); await sleep(500); await js(`getSelection().removeAllRanges();document.activeElement?.blur();1`)
await key('S', 8); await sleep(400)
out.scratch = await js(`SCR.isOpen()`)
await js(`SCR.close();1`); await sleep(300)
// the timer's + inside its panel: the timer's key, never the page's larger text
out.timerPlus = await js(`(()=>{TMR.open();const b=document.querySelector('.ptm-panel button');b.focus();return [document.activeElement.closest('.ptm-panel')!==null,getComputedStyle(document.documentElement).getPropertyValue('--fs')]})()`)
await key('+'); out.timerPlus.push(await js(`getComputedStyle(document.documentElement).getPropertyValue('--fs')`)); await js(`TMR.close();document.activeElement?.blur();1`); await sleep(200)
await key('+'); out.timerPlus.push(await js(`getComputedStyle(document.documentElement).getPropertyValue('--fs')`))   // outside the panel + is larger text
// the reader's earlier choices of this page's own (before the settings module) are carried over once
await js(`(()=>{localStorage.clear();localStorage.setItem('keys','0');localStorage.setItem('notices','longer');localStorage.setItem('uiLang','de');location.reload();return 1})()`); await sleep(1800)
out.migrate = await js(`[SET.get('keys'),SET.get('notices'),SET.get('uiLang'),UIL,PC.keys.enabled()]`)
await js(`(()=>{SET.set('notices','standard');SET.set('keys',true);location.reload();return 1})()`); await sleep(1800)
out.once = await js(`[SET.get('notices'),SET.get('keys'),localStorage.getItem('notices')]`)
// the joint review (28.12.2026): #5 word cards go with Clear This File's Browser Data… and do not come back with the next card;
// #10 the Two languages tooltip names V; #11 text on the dark paragraph colours of Night and Quiet at least 7.2:1
await js(`(()=>{WC.add({w:'LED',lang:'de',s:'x'});byId('resetfile').click();return 1})()`); await sleep(200)
await js(`(()=>{document.querySelector('dialog[open] .pc-danger').click();return 1})()`); await sleep(300)
out.cards = await js(`(()=>{const a=[CARDS.length,localStorage.getItem(FK('cards'))];WC.add({w:'GPS',lang:'de',s:'y'});return a.concat([JSON.parse(localStorage.getItem(FK('cards'))||'[]').map(x=>x.w)])})()`)
out.twoTip = await js(`byId('two').title`)
out.dark = await js(`(()=>{const rgb=c=>{const v=document.createElement('canvas').getContext('2d');v.fillStyle=c;v.fillRect(0,0,1,1);return [...v.getImageData(0,0,1,1).data]},L=a=>{const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(a[0])+.7152*f(a[1])+.0722*f(a[2])},cr=(a,b)=>{const x=L(a),y=L(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
  const r=[],w=ms=>new Promise(f=>setTimeout(f,ms));return (async()=>{document.querySelectorAll('.flash').forEach(e=>e.classList.remove('flash'));for(const t of ['night','quiet']){document.documentElement.dataset.theme=t;await w(800);   // after the colour transition
   r.push(Math.min(...[...document.querySelectorAll('main .v [data-p][data-c]')].map(p=>[rgb(getComputedStyle(p).color),rgb(getComputedStyle(p).backgroundColor)]).filter(x=>x[1][3]===255).map(x=>cr(x[0],x[1])))) }return r.map(x=>Math.round(x*100)/100)})()})()`)
out.errors = errors.slice(0, 3)
const checks = {
  oneButton: JSON.stringify(out.oneButton) === JSON.stringify([true, true, true]),
  keys: Array.isArray(out.keys) && out.keys[0] === 0 && out.keys[1] === 0 && JSON.stringify(out.keys.slice(2)) === JSON.stringify(['v', 's', 'S', '/', 'c', 'z', 'r']),
  find: out.listClosed === true && Array.isArray(out.find) && out.find[0] >= 2 && out.find[1] === 'wl-word-p' && out.find[2] === true && out.find[3] === true,
  printMenu: out.printMenu === true, printKey: JSON.stringify(out.printKey) === '[true,true,true,true,true,true]', beforePrint: out.beforePrint === true,
  note: JSON.stringify(out.note) === '[1,true]', scratch: out.scratch === true,
  timerPlus: Array.isArray(out.timerPlus) && out.timerPlus[0] === true && out.timerPlus[1] === out.timerPlus[2] && out.timerPlus[3] === '18px',
  migrate: JSON.stringify(out.migrate) === JSON.stringify([false, 'longer', 'de', 'de', false]),
  once: JSON.stringify(out.once) === JSON.stringify(['standard', true, 'longer']),
  cards: JSON.stringify(out.cards) === JSON.stringify([0, null, ['GPS']]), twoTip: /\bV\b/.test(out.twoTip || '') && !/\bS side\b/.test(out.twoTip || ''),
  dark: Array.isArray(out.dark) && out.dark.every((x) => x >= 7.2),
  errors: out.errors.length === 0 }
out.failed = Object.keys(checks).filter((k) => !checks[k]); out.ok = !out.failed.length
console.log(JSON.stringify(out)); process.exit(0)
