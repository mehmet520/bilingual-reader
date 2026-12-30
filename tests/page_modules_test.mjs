// page_modules_test.mjs - the reading page on the shared page modules (headless Edge with a throwaway profile, network blocked, mock
// engine, word meanings): one ☰; a Find match in a closed word list is reached and the list opens; Print… from ⋯ More and ⌘ P, the
// choice applied on beforeprint (a word list left out is hidden in print); S a sticky note, ⇧ S the Scratchpad; no key conflict and
// no key of a fixed meaning used otherwise; the timer's + inside its panel leaves the text size; the reader's earlier settings
// (Single-key shortcuts, Notices, Display language) carried over once; the Work review's items (one print list, dialogs, folder window,
// the opened occurrence's card, the Word Cards list, the word hint strip). Usage: node page_modules_test.mjs <repo> [folder for screenshots]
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
out.printKey = await js(`(async()=>{window.print=()=>{window.PRINTED=(window.PRINTED||0)+1};const a=PRN.isOpen();let c=document.querySelector('dialog[open] input[data-id="words-wl-word"]');const on=c&&c.checked;if(c&&on)c.click();PRN.close();
  await new Promise(r=>setTimeout(r,150));const kept=WM.printKinds().includes('word');PRN.open();await new Promise(r=>setTimeout(r,150));c=document.querySelector('dialog[open] input[data-id="words-wl-word"]');if(c&&c.checked)c.click();document.querySelector('dialog[open] .prn-go').click();
  await new Promise(r=>setTimeout(r,300));return [a,!!c,on,kept,!WM.printKinds().includes('word'),window.PRINTED===1]})()`)
out.beforePrint = await js(`(()=>{const p=byId('wl-word-p');dispatchEvent(new Event('beforeprint'));const a=getComputedStyle(p).display==='none'||p.hidden||p.classList.contains('prn-off');dispatchEvent(new Event('afterprint'));PRN.set('words-wl-word',true);return a})()`)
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
// the joint review (Work, 30.12.2026): one "Include in print" list (the word lists are print parts); the page's destructive commands ask
// in the page core's dialog (the action's name on its button); the folder window's general question with this page's description;
// Add to Word Cards takes the opened occurrence's sentence (the module's pick); the module's Word Cards list (Remove with Undo, Clear
// List… asked); the first word hint a strip at the bottom with ×
await js(`(()=>{SET.set('uiLang','en');WC.clear();return 1})()`); await sleep(300)
out.printOne = await js(`(async()=>{PRN.open();await new Promise(r=>setTimeout(r,200));const d=document.querySelector('dialog[open]');const r=[...d.querySelectorAll('fieldset')].map(f=>f.querySelector('legend').textContent);
  const parts=[...d.querySelectorAll('fieldset input[data-id]')].map(i=>i.dataset.id);PRN.close();return [r,parts.includes('words-wl-word')]})()`)
out.asks = await js(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));window.CONF=0;window.confirm=()=>{CONF++;return false};const r=[];
  const dl=async()=>{await w(150);const d=document.querySelector('dialog.pc-dlg[open]');const a=d?[d.querySelector('h2').textContent,[...d.querySelectorAll('button')].map(b=>b.textContent).join('|')]:null;if(d)d.querySelector('button[value=cancel]').click();await w(150);return a};
  flags.add('x');const fb=byId('flagclear');fb.disabled=false;fb.click();r.push(await dl());flags.clear();
  EDITS['x']={t:'a'};const eb=byId('edclear');eb.disabled=false;eb.click();r.push(await dl());delete EDITS['x'];
  palDup();await w(100);palRemove();r.push(await dl());WC.add({w:'A',lang:'de',s:'a'});sideView('cards');await w(300);byId('cardbox').querySelector('.wcl-clear').click();r.push(await dl());WC.clear();
  r.push(CONF);return r})()`)
out.folder = await js(`(async()=>{AI.chooseFolder();await new Promise(r=>setTimeout(r,300));const d=document.querySelector('dialog.fc');if(!d)return null;const a=[d.querySelector('.fc-h').textContent,d.querySelector('.fc-d').textContent,d.querySelector('.fc-f').hidden];d.querySelector('.fc-c').click();return a})()`)
// a marked word written once more in the last paragraph (a sentence added for the test): opened there, its card carries that sentence
out.pick = await js(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));CP.close();WC.clear();setLookup(true);const ps=[...document.querySelectorAll('main .v[data-v="de"] [data-p]')],p=ps[ps.length-1];p.scrollIntoView({block:'center'});
  const m0=document.querySelector('main .v[data-v="de"] .wm'),word=m0.textContent,e=WM.entry(word,m0),keepM=meaningOf;meaningOf=(x,h)=>x===word?e:keepM(x,h);
  const last=p.querySelector('.s[data-s]:last-of-type')||p;last.append(' '+word+' hilft.');
  const t=[...p.querySelectorAll('*')].concat([p]).flatMap(x=>[...x.childNodes]).find(n=>n.nodeType===3&&n.nodeValue.includes(word));if(!t){meaningOf=keepM;return 'no second '+word;}
  const i=t.nodeValue.indexOf(word),r=document.createRange();r.setStart(t,i+1);r.setEnd(t,i+2);const b=r.getBoundingClientRect();
  openLookup(b.left+1,b.top+b.height/2,t.parentElement,false,null);await w(300);const a=[word,!byId('wadd').hidden];byId('wadd').click();await w(200);
  a.push(WC.items.length,/hilft/.test((WC.items[0]||{}).s||'')&&!/Heute/.test((WC.items[0]||{}).s||''),WM.isOpen());
  openLookup(b.left+1,b.top+b.height/2,t.parentElement,false,null);await w(300);a.push(byId('wadd').disabled,byId('wadd').textContent);WM.close();meaningOf=keepM;setLookup(false);return a})()`)
out.list = await js(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));WC.clear();WC.add({w:'Garten',lang:'de',s:'Wir spielen gemeinsam im Garten.'});sideView('cards');await w(300);const box=byId('cardbox');
  const a=[box.querySelectorAll('.wcl-l>li').length,[...box.querySelectorAll('.wcl-b button')].map(b=>b.textContent).join('|'),byId('cardn').textContent];
  box.querySelector('.wcl-x').click();await w(200);a.push(WC.items.length,byId('cardn').textContent);const n=[...document.querySelectorAll('.pc-n')].pop();const u=n&&[...n.querySelectorAll('button')].find(b=>/Undo/.test(b.textContent));
  if(u)u.click();await w(200);a.push(WC.items.length,byId('cardn').textContent);WC.clear();CP.close();return a})()`)
// the page's own controls in the settings panel: none in the browser's default button look, no cut text (A− / A+, a long voice name)
out.look = await js(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),bad=[];let n=0;SET.open();for(const t of document.querySelectorAll('.spm-tabs [role=tab]')){t.click();await w(120);
  for(const e of document.querySelectorAll('.spm-panel .brset :is(button,select)')){if(!e.offsetWidth)continue;n++;const c=getComputedStyle(e),b=e.getBoundingClientRect(),r=document.createRange();r.selectNodeContents(e);const x=r.getBoundingClientRect();
   if(/outset|inset/.test(c.borderTopStyle))bad.push((e.id||e.className)+' default look');if(e.matches('.ctl button')&&(x.left<b.left+1||x.right>b.right-1))bad.push(e.id+' cut')}
  const v=byId('pVoice');if(v&&v.offsetWidth){const o=v.options[0],k=o.textContent;o.textContent='Automatic (a voice with a long name · high quality)';v.selectedIndex=0;await w(100);if(v.scrollHeight>v.clientHeight+1)bad.push('pVoice cut');o.textContent=k}}
  SET.close();return [n>20,bad]})()`)
// the page's own segmented controls (Light / Dark / System, Font, the palette's appearance), with the mouse and on a 390 px touch screen, English
// and German: the two ends as round as their frame, the joints square, no text cut; on touch each part answers a tap 21 px above and below its middle (44 px)
const seg = () => js(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),bad=[],touch=matchMedia('(pointer:coarse)').matches;let n=0;SET.open('appearance');byId('palbox').open=true;await w(200);
  for(const g of document.querySelectorAll('.spm-panel .brset [role=radiogroup]:not(#palList)')){const c=getComputedStyle(g),bs=[...g.querySelectorAll('[role=radio]')],z=bs[bs.length-1];if(!g.offsetWidth||!(parseFloat(c.borderTopWidth)>0)||bs.length<2)continue;
   const id=g.id||g.getAttribute('aria-label');n++;const rad=(b,k)=>parseFloat(getComputedStyle(b)['border'+k+'Radius']),need=parseFloat(c.borderTopLeftRadius)-parseFloat(c.borderTopWidth)-.5;
   if(c.overflow==='visible'&&Math.min(rad(bs[0],'TopLeft'),rad(bs[0],'BottomLeft'),rad(z,'TopRight'),rad(z,'BottomRight'))<need)bad.push(id+' square end');
   if(bs.some((b,i)=>(i&&rad(b,'TopLeft'))||(b!==z&&rad(b,'TopRight'))))bad.push(id+' round joint');g.scrollIntoView({block:'center'});await w(50);
   for(const b of bs){const r=b.getBoundingClientRect(),q=document.createRange();q.selectNodeContents(b);const k=q.getBoundingClientRect();if(k.left<r.left||k.right>r.right||k.top<r.top||k.bottom>r.bottom||r.width+r.left>innerWidth)bad.push(id+' cut '+b.textContent);
    if(touch&&[-21,21].some(d=>document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2+d)?.closest('[role=radio]')!==b))bad.push(id+' touch area '+b.textContent)}}
  byId('palbox').open=false;SET.close();return [n,touch,bad]})()`)
out.seg = [await seg()]
await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); await sleep(400)
out.seg.push(await seg()); await js(`SET.set('uiLang','de');1`); await sleep(500); out.seg.push(await seg()); await js(`SET.set('uiLang','en');1`)
await cdp('Emulation.setTouchEmulationEnabled', { enabled: false })
await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false })
await js(`(()=>{Object.keys(localStorage).filter(k=>/wordsTip/.test(k)).forEach(k=>localStorage.removeItem(k));location.reload();return 1})()`); await sleep(2000)
out.tip = await js(`(()=>{const b=byId('wtip');if(!b||b.hidden)return null;const r=b.getBoundingClientRect(),x=byId('wtipx');return [Math.round(r.left),Math.round(document.documentElement.clientWidth-r.right),Math.round(r.height)<=56,x.textContent,x.getAttribute('aria-label')]})()`)
await shot('word-hint-390')
await cdp('Emulation.clearDeviceMetricsOverride')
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
  printOne: JSON.stringify(out.printOne) === JSON.stringify([['Include in print'], true]),
  asks: JSON.stringify(out.asks) === JSON.stringify([['Remove the flag?', 'Cancel|Remove Flag'], ['Discard the changes in this paragraph?', 'Cancel|Discard Changes'], ['Remove color palette “Original copy”?', 'Cancel|Remove Palette'], ['Remove “A” from the list?', 'Cancel|Clear List'], 0]),
  folder: Array.isArray(out.folder) && out.folder[0] === 'Where should this page keep its files?' && /questions to the AI, its answers and your notes/.test(out.folder[1]) && out.folder[2] === true,
  pick: Array.isArray(out.pick) && out.pick[1] === true && out.pick[2] === 1 && out.pick[3] === true && out.pick[4] === false && out.pick[5] === true && out.pick[6] === 'In Word Cards',
  list: JSON.stringify(out.list) === JSON.stringify([1, 'Add to Word Cards in Bilingual Reader|Copy for an AI|Clear List…', '1', 0, '0', 1, '1']),
  look: JSON.stringify([out.look, out.seg]) === '[[true,[]],[[3,false,[]],[3,true,[]],[3,true,[]]]]',
  tip: JSON.stringify(out.tip) === JSON.stringify([0, 0, true, '×', 'Close']),
  errors: out.errors.length === 0 }
out.failed = Object.keys(checks).filter((k) => !checks[k]); out.ok = !out.failed.length
console.log(JSON.stringify(out)); process.exit(0)
