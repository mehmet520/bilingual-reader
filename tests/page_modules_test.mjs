// page_modules_test.mjs - the reading page on the shared page modules (headless Edge with a throwaway profile, network blocked, mock
// engine, word meanings): one ☰; a Find match in a closed word list is reached and the list opens; Print… from ⋯ More and ⌘ P, the
// choice applied on beforeprint (a word list left out is hidden in print); S a sticky note, ⇧ S the Scratchpad; no key conflict and
// no key of a fixed meaning used otherwise; the timer's + inside its panel leaves the text size; the reader's earlier settings
// (Single-key shortcuts, Notices, Display language) carried over once; the Work review's items (one print list, dialogs, folder window,
// the opened occurrence's card, the Word Cards list, the word hint strip). Usage: node page_modules_test.mjs <repo> [folder for screenshots]
//   -> last line JSON {"ok": bool, "failed": [...]}
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readdirSync, readFileSync, copyFileSync } from 'node:fs'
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
await js(`(()=>{WC.add({w:'LED',lang:'de',s:'x'});markRead(document.querySelector('main article').id,true);byId('resetfile').click();return 1})()`); await sleep(200)
out.clearNames = await js(`[...document.querySelectorAll('dialog[open] .pc-list li')].map(x=>x.textContent)`)
await js(`(()=>{document.querySelector('dialog[open] .pc-danger').click();return 1})()`); await sleep(300)
out.cards = await js(`(()=>{const a=[CARDS.length,localStorage.getItem(FK('cards'))];WC.add({w:'GPS',lang:'de',s:'y'});return a.concat([JSON.parse(localStorage.getItem(FK('cards'))||'[]').map(x=>x.w)])})()`)
out.twoTip = await js(`document.querySelector('.spm-row:has(#two)').title`)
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
  palDup();await w(100);palRemove();r.push(await dl());WC.add({w:'A',lang:'de',s:'a'});WC.open();await w(300);document.querySelector('.cpm-panel .wcl-clear').click();r.push(await dl());WC.clear();
  r.push(CONF);return r})()`)
out.folder = await js(`(async()=>{AI.chooseFolder();await new Promise(r=>setTimeout(r,300));const d=document.querySelector('dialog.fc');if(!d)return null;const a=[d.querySelector('.fc-h').textContent,d.querySelector('.fc-d').textContent,d.querySelector('.fc-f').hidden];d.querySelector('.fc-c').click();return a})()`)
// a marked word written once more in the last paragraph (a sentence added for the test): opened there, its card carries that sentence
out.pick = await js(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));CP.close();WC.clear();setLookup(true);const ps=[...document.querySelectorAll('main .v[data-v="de"] [data-p]')],p=ps[ps.length-1];p.scrollIntoView({block:'center'});
  const m0=document.querySelector('main .v[data-v="de"] .wm'),word=m0.textContent,e=WM.entry(word,m0),keepM=WM.entry;WM.entry=(x,h)=>x===word?e:keepM(x,h);
  const last=p.querySelector('.s[data-s]:last-of-type')||p;last.append(' '+word+' hilft.');
  const t=[...p.querySelectorAll('*')].concat([p]).flatMap(x=>[...x.childNodes]).find(n=>n.nodeType===3&&n.nodeValue.includes(word));if(!t){WM.entry=keepM;return 'no second '+word;}
  const i=t.nodeValue.indexOf(word),r=document.createRange();r.setStart(t,i+1);r.setEnd(t,i+2);const b=r.getBoundingClientRect();
  WM.open(b.left+1,b.top+b.height/2,t.parentElement,false,null);await w(300);const a=[word,!byId('wadd').hidden];byId('wadd').click();await w(200);
  a.push(WC.items.length,/hilft/.test((WC.items[0]||{}).s||'')&&!/Heute/.test((WC.items[0]||{}).s||''),WM.isOpen());
  WM.open(b.left+1,b.top+b.height/2,t.parentElement,false,null);await w(300);a.push(byId('wadd').disabled,byId('wadd').textContent);WM.close();WM.entry=keepM;setLookup(false);return a})()`)
out.list = await js(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));WC.clear();WC.add({w:'Garten',lang:'de',s:'Wir spielen gemeinsam im Garten.'});WC.open();await w(300);const box=document.querySelector('.cpm-body');
  const a=[box.querySelectorAll('.wcl-l>li').length,[...box.querySelectorAll('.wcl-b button')].map(b=>b.textContent).join('|'),byId('mCards').textContent.replace(/\\D/g,'')];
  box.querySelector('.wcl-x').click();await w(200);a.push(WC.items.length,byId('mCards').textContent.replace(/\\D/g,''));const n=[...document.querySelectorAll('.pc-n')].pop();const u=n&&[...n.querySelectorAll('button')].find(b=>/Undo/.test(b.textContent));
  if(u)u.click();await w(200);a.push(WC.items.length,byId('mCards').textContent.replace(/\\D/g,''));WC.clear();CP.close();return a})()`)
// the page's own controls in the settings panel: none in the browser's default button look, no cut text (A− / A+, a long voice name)
out.look = await js(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),bad=[];let n=0;SET.open();for(const t of document.querySelectorAll('.spm-tabs [role=tab]')){t.click();await w(120);
  for(const e of document.querySelectorAll('.spm-panel .brset :is(button,select)')){if(!e.offsetWidth)continue;n++;const c=getComputedStyle(e),b=e.getBoundingClientRect(),r=document.createRange();r.selectNodeContents(e);const x=r.getBoundingClientRect();
   if(/outset|inset/.test(c.borderTopStyle))bad.push((e.id||e.className)+' default look');if(e.matches('.ctl button')&&(x.left<b.left+1||x.right>b.right-1))bad.push(e.id+' cut')}
  const v=byId('pVoice');if(v&&v.offsetWidth){const o=v.options[0],k=o.textContent;o.textContent='Automatic (a voice with a long name · high quality)';v.selectedIndex=0;await w(100);if(v.scrollHeight>v.clientHeight+1)bad.push('pVoice cut');o.textContent=k}}
  SET.close();return [n>3,bad]})()`)
// the page's own segmented controls (Font, the palette's appearance), with the mouse and on a 390 px touch screen, English
// and German: the two ends as round as their frame, the joints square, no text cut; on touch each part answers a tap 21 px above and below its middle (44 px)
const seg = () => js(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),bad=[],touch=matchMedia('(pointer:coarse)').matches;let n=0;SET.open('appearance');byId('palbox').open=true;await w(200);
  for(const g of document.querySelectorAll('.spm-panel .brset [role=radiogroup]:not(#palList)')){const c=getComputedStyle(g),bs=[...g.querySelectorAll('[role=radio]')],z=bs[bs.length-1];if(!g.offsetWidth||!(parseFloat(c.borderTopWidth)>0)||bs.length<2)continue;
   const id=g.id||g.getAttribute('aria-label');n++;const rad=(b,k)=>parseFloat(getComputedStyle(b)['border'+k+'Radius']),need=parseFloat(c.borderTopLeftRadius)-parseFloat(c.borderTopWidth)-.5;
   if(c.overflow==='visible'&&Math.min(rad(bs[0],'TopLeft'),rad(bs[0],'BottomLeft'),rad(z,'TopRight'),rad(z,'BottomRight'))<need)bad.push(id+' square end');
   if(bs.some((b,i)=>(i&&rad(b,'TopLeft'))||(b!==z&&rad(b,'TopRight'))))bad.push(id+' round joint');g.scrollIntoView({block:'center'});await w(50);
   for(const e of document.querySelectorAll('.spm-panel .brset *')){const s=getComputedStyle(e);if(e.offsetWidth&&parseFloat(s.borderTopWidth)>0&&!(parseFloat(s.borderLeftWidth)>0)&&parseFloat(s.borderTopLeftRadius)>0)bad.push('separator with round ends '+(e.id||e.className||e.textContent.slice(0,20)))}
   for(const b of bs){const r=b.getBoundingClientRect(),q=document.createRange();q.selectNodeContents(b);const k=q.getBoundingClientRect();if(k.left<r.left||k.right>r.right||k.top<r.top||k.bottom>r.bottom||r.width+r.left>innerWidth)bad.push(id+' cut '+b.textContent);
    if(touch&&[-21,21].some(d=>document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2+d)?.closest('[role=radio]')!==b))bad.push(id+' touch area '+b.textContent)}}
  byId('palbox').open=false;SET.close();return [n,touch,bad]})()`)
out.seg = [await seg()]
await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); await sleep(400)
out.seg.push(await seg()); await js(`SET.set('uiLang','de');1`); await sleep(500); out.seg.push(await seg()); await js(`SET.set('uiLang','en');1`)
await cdp('Emulation.setTouchEmulationEnabled', { enabled: false })
await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false })
await js(`(()=>{Object.keys(localStorage).filter(k=>/wordsTip/.test(k)).forEach(k=>localStorage.removeItem(k));location.reload();return 1})()`); await sleep(2000)
out.tip = await js(`(()=>{const b=document.querySelector('.wm-tip');if(!b)return null;const r=b.getBoundingClientRect(),x=b.querySelector('button');return [Math.round(r.left),Math.round(document.documentElement.clientWidth-r.right),Math.round(r.height)<=56,x.textContent,x.getAttribute('aria-label')]})()`)
await shot('word-hint-390')
await cdp('Emulation.clearDeviceMetricsOverride')
// ⌥ with text marked (Note Preview and Show meaning on "Hover with ⌥"): over a sticky note only its preview, over a word with a meaning only its box,
// over the marked text and anywhere else only Ask AI; a short press too
await js(`(()=>{localStorage.clear();store.set('wordShow','alt');SET.set('notePreviewOpen','alt');location.reload();return 1})()`); await sleep(2000)
await js(`(async()=>{NOTES.notes().slice().forEach(n=>NOTES.remove(n.id));const ps=document.querySelectorAll('main .v[data-v="de"] [data-p]');NOTES.addAt(ps[1]);await new Promise(r=>setTimeout(r,200));document.querySelector('dialog.pnt-dlg textarea').value='Notiz';document.querySelector('dialog.pnt-dlg textarea').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.pnt-done').click();await new Promise(r=>setTimeout(r,500))})()`)
const opt = async (sel, hold, dx = 0) => {   // the pointer to an element, then ⌥; what is open after
  const p = await js(`(()=>{const ps=[...document.querySelectorAll('main .v[data-v="de"] [data-p]')],q=ps[ps.length-1],r=document.createRange();r.selectNodeContents(q);getSelection().removeAllRanges();getSelection().addRange(r);document.activeElement.blur();const b=(${sel}).getBoundingClientRect();return [b.left+Math.min(b.width/2,30)+${dx},b.top+b.height/2]})()`)
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 3, y: 400 }); await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p[0], y: p[1] }); await sleep(500)
  const k = (type, m) => cdp('Input.dispatchKeyEvent', { type, key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18, modifiers: m }); await k('rawKeyDown', 1); await sleep(hold); await k('keyUp', 0); await sleep(400)
  const o = await js(`[...document.querySelectorAll('[popover]:popover-open')].map(e=>/wpop/.test(e.className)?'word':/pnt-peek/.test(e.className)?'note':'?').concat([...document.querySelectorAll('dialog[open]')].map(e=>/aib/.test(e.className)?'ai':'?')).join('+')`)
  await js(`(()=>{PC.popover.close('host');document.querySelectorAll('dialog[open]').forEach(d=>d.close())})()`); await sleep(150); return o }
const MARK = `document.querySelector('.pnt-mark')`, WORD = `document.querySelector('main .v[data-v="de"] .wm')`, LAST = `[...document.querySelectorAll('main .v[data-v="de"] [data-p]')].pop()`, HEAD = `document.querySelector('main h2,main h1')`
out.option = []; for (const [s, h] of [[MARK, 300], [MARK, 25], [WORD, 300], [WORD, 25], [LAST, 300], [HEAD, 300]]) out.option.push(await opt(s, h))
// a word without a meaning, in each Show meaning mode: the resting pointer and ⌥ open nothing, a double-click its box; the word stays marked, and nothing of Ask AI
// shows on it (no buttons, no window with ⌥); with a paragraph marked ⌥ over such a word is Ask AI
const PLAIN = `(()=>{const p=document.querySelector('main .v[data-v="de"] [data-p]'),w=document.createTreeWalker(p,NodeFilter.SHOW_TEXT);let t;while((t=w.nextNode())){const i=t.nodeValue.indexOf('lernen');if(i>=0){const r=document.createRange();r.setStart(t,i);r.setEnd(t,i+6);const b=r.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]}}})()`
const OPENED = `[...document.querySelectorAll('[popover]:popover-open')].map(e=>/wpop/.test(e.className)?'word':'note').concat([...document.querySelectorAll('dialog[open]')].map(()=>'ai'),[...document.querySelectorAll('.aib-bar')].filter(b=>!b.hidden).map(()=>'bar')).join('+')`
const altAt = async () => { const k = (type, m) => cdp('Input.dispatchKeyEvent', { type, key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18, modifiers: m }); await k('rawKeyDown', 1); await sleep(150); await k('keyUp', 0); await sleep(350); const o = await js(OPENED); await js(`PC.popover.close('host');document.querySelectorAll('dialog[open]').forEach(d=>d.close())`); return o }
out.plain = []
for (const m of ['hover', 'alt', 'dblclick']) { await js(`store.set('wordShow','${m}');getSelection().removeAllRanges();document.activeElement.blur();1`); const p = await js(PLAIN), mv = async () => { await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 3, y: 500 }); await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p[0], y: p[1] }) }
  await mv(); await sleep(700); const o = [await js(OPENED), await altAt()]; await mv(); for (const n of [1, 2]) for (const t of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type: t, x: p[0], y: p[1], button: 'left', clickCount: n }); await sleep(900)
  o.push(await js(OPENED), await js(`String(getSelection())`)); await js(`PC.popover.close('esc')`); await sleep(1200); o.push(await js(OPENED), await altAt()); await js(`getSelection().removeAllRanges()`)
  const d = await js(`(()=>{const ps=[...document.querySelectorAll('main .v[data-v="de"] [data-p]')],r=document.createRange();r.selectNodeContents(ps[ps.length-1]);const b=r.getClientRects()[0];return [b.left+2,b.top+b.height/2,b.right-4]})()`), ms = (type, x, b) => cdp('Input.dispatchMouseEvent', { type, x, y: d[1], button: 'left', buttons: b, clickCount: 1 })
  await ms('mousePressed', d[0], 1); await ms('mouseMoved', d[2], 1); await ms('mouseReleased', d[2], 0); await sleep(500); await mv(); await sleep(100); o.push(await altAt()); out.plain.push(o) }
await js(`store.set('wordShow','');getSelection().removeAllRanges();1`)
// one language, one text: Settings > Appearance has no Layout row (nothing to lay out) and no line above its first row; the reader's theme of an earlier version is
// carried over once and is not back after a change
await js(`(()=>{localStorage.clear();localStorage.setItem('rmode','dark');localStorage.setItem('rlight','fresh');localStorage.setItem('rdark','dark');location.reload();return 1})()`); await sleep(2000)
out.theme = await js(`(()=>{const R=document.documentElement,o=[R.dataset.theme,JSON.stringify(SET.get('theme'))];document.querySelector('.spm-theme [data-mode=light]').click();o.push(R.dataset.theme,document.querySelectorAll('.spm-theme .spm-tile').length);return o})()`)
await js(`location.reload()`); await sleep(1800); out.theme.push(await js(`document.documentElement.dataset.theme`))
out.rows = await js(`(async()=>{const f=()=>[...document.querySelectorAll('.spm-item')].filter(e=>/^(view|layout|toolbar)$/.test(e.dataset.key)&&e.offsetHeight).map(e=>e.dataset.key);SET.open('appearance');await new Promise(r=>setTimeout(r,250));const o=[f()];setSide('');await new Promise(r=>setTimeout(r,250));o.push(f(),!!document.querySelector('#lay').offsetHeight);setSide('tr');SET.close();return o})()`)
// print from a dark theme the reader edited: the reader's light theme with its own edit, nothing of the dark one, and the dark one back after; first use (the
// word hint still open), a notice, a sentence picked for editing, the player: no fixed element and no button of the page in print
await js(`(()=>{Object.keys(localStorage).filter(k=>/wordsTip/.test(k)).forEach(k=>localStorage.removeItem(k));localStorage.setItem('reading-page.theme',JSON.stringify({mode:'dark',light:'sepia',dark:'night'}));
  localStorage.setItem('reading-page.themes',JSON.stringify({night:{t:{paper:'#101418',ink:'#f0e0d0','g-de':'#99e6a7'}},sepia:{t:{paper:'#fff6e0'}}}));location.reload();return 1})()`); await sleep(2000)
const TH = `(()=>{const r=document.documentElement,c=getComputedStyle(r);return [r.dataset.theme,c.getPropertyValue('--paper').trim(),r.style.getPropertyValue('--ink'),r.style.getPropertyValue('--g-de'),r.style.length]})()`
out.printDark = [await js(TH)]
await js(`(()=>{WM.firstNote();PC.notify('x',{stay:true});byId('edsel').hidden=false;TMR.start({mode:'down',min:5});dispatchEvent(new Event('beforeprint'))})()`); await cdp('Emulation.setEmulatedMedia', { media: 'print' }); await sleep(300)
out.printDark.push(await js(TH)); out.printOrder = await js(`(()=>{const a=document.querySelector('.rows'),b=document.querySelector('#wm-lists');return !!a&&!!b&&a.getBoundingClientRect().bottom<=b.getBoundingClientRect().top+1})()`); await shot('print-from-night')
out.printFixed = await js(`[...document.querySelectorAll('body *')].filter(e=>{if(!e.getClientRects().length)return false;const c=getComputedStyle(e);return c.visibility!=='hidden'&&(c.position==='fixed'||c.position==='sticky'||(e.localName==='button'&&!e.closest('.wm')))}).map(e=>e.id||e.className||e.localName)`)
await cdp('Emulation.setEmulatedMedia', { media: '' }); await js(`dispatchEvent(new Event('afterprint'))`); await sleep(200); out.printDark.push(await js(TH)); out.printFixed.push(await js(`!!document.querySelector('.wm-tip')`))
// the page's settings are the settings module's rows: the choices of an earlier version carried over once; a row works the page and a key the row; a language
// chosen twice swaps the two; what has no effect is hidden; Reset All Settings… applies every default at once
await js(`(()=>{localStorage.clear();const o={lay:'p',fs:'21',ls:'1.3',col:'s',font:'serif',marks:'0',pin:'1',tts:'0',ttsCont:'0',ttsGapOn:'1',ttsGap:'2.5',ttsRep:'1',ttsRepX:'3',ttsRepAll:'1',lookup:'0'};for(const k in o)localStorage.setItem(k,o[k]);localStorage.setItem(FK('lang'),'tr');localStorage.setItem(FK('side'),'de');location.reload();return 1})()`); await sleep(2000)
out.carried = await js(`(()=>{const b=document.body.classList,v=SET.values(),R=document.documentElement;return [effLay(),getComputedStyle(R).getPropertyValue('--fs').trim(),R.style.getPropertyValue('--ls'),b.contains('col-s'),b.contains('serif'),b.contains('marks'),pinned,ttsOn,contOn(),gapS(),repN(),v.repeatWhat,LOOKUP,R.dataset.lang,R.dataset.side].join(' ')})()`)
await js(`SET.reset();1`); await sleep(500)
out.reset = await js(`(()=>{const b=document.body.classList,R=document.documentElement;return [effLay(),getComputedStyle(R).getPropertyValue('--fs').trim(),R.style.getPropertyValue('--ls'),b.contains('col-p'),b.contains('serif'),b.contains('marks'),pinned,ttsOn,contOn(),gapS(),repN(),LOOKUP,R.dataset.lang,R.dataset.side].join(' ')})()`)
out.bound = await js(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),R=document.documentElement,o=[],pick=(id,v)=>{const s=byId(id);s.selectedIndex=LANGS.indexOf(v);s.dispatchEvent(new Event('change',{bubbles:true}))},vis=k=>!!document.querySelector('.spm-item[data-key="'+k+'"]').offsetHeight;
  SET.open('languages');await w(200);pick('side','de');await w(150);o.push(R.dataset.lang+R.dataset.side,byId('lang').selectedOptions[0].textContent+'/'+byId('side').selectedOptions[0].textContent);byId('two').click();await w(150);o.push(R.dataset.side||'-',vis('side'));byId('two').click();await w(150);o.push(R.dataset.lang+R.dataset.side);
  SET.open('audio');await w(200);o.push(vis('pauseLength'));byId('pGapOn').click();await w(100);o.push(vis('pauseLength'));SET.close();await w(100);cycleLay();o.push(SET.get('layout'));fontStep(2);o.push(SET.get('textSize'),byId('fsin').value);SET.reset();await w(300);return o})()`)
// Settings, the panel's views and the timer through their modules: Keyboard Shortcuts drawn by the settings module, Word Cards the module's view, four kinds of timer; Print… offers the
// AI's answers and the sticky notes only when there are any
out.views = await js(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),o=[],b=()=>document.querySelector('.cpm-body');SET.showShortcuts();await w(200);o.push(CP.view(),b().querySelectorAll('.pc-keys').length>=4&&/Main language/.test(b().textContent)&&/⌘ P/.test(b().textContent));CP.show('how');await w(100);o.push(b().querySelectorAll('li').length>=3);
  WC.clear();WC.add({w:'Garten',lang:'de',s:'x'});byId('mCards').click();await w(200);o.push(!!b().querySelector('.wcl-l'),byId('mCards').textContent);WC.clear();CP.close();TMR.open();await w(200);o.push(document.querySelectorAll('.ptm-panel [role=radiogroup] [role=radio]').length);TMR.close();
  const parts=()=>PRN.parts().filter(p=>p.offered&&/notes|ai-answers/.test(p.id)).map(p=>p.id).join();o.push(parts());NOTES.addAt(document.querySelector('main .v.on [data-p]'));await w(200);const t=document.querySelector('dialog.pnt-dlg textarea');t.value='Merken';t.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.pnt-done').click();await w(600);o.push(parts());
  PRN.prepare();const s=document.querySelector('.pnt-print');o.push(!!s&&/Merken/.test(s.textContent)&&getComputedStyle(s).display==='none');PRN.restore();NOTES.notes().slice().forEach(n=>NOTES.remove(n.id));document.querySelectorAll('.pc-n').forEach(n=>n.remove());return o})()`)
// the mark that shows where a language change or a link has led (.flash): the text at 7.2:1 the whole time it fades, in the dark themes too
await js(`localStorage.clear()`)
out.flash = []
for (const t of ['ivory', 'sepia', 'night', 'slate', 'calm', 'forest']) { const dk = !/ivory|sepia/.test(t)
  await js(`(()=>{localStorage.setItem('reading-page.theme',JSON.stringify({mode:'${dk ? 'dark' : 'light'}',light:'${dk ? 'ivory' : t}',dark:'${dk ? t : 'night'}'}));location.reload();return 1})()`); await sleep(1300)
  out.flash.push(await js(`(()=>{const v=document.createElement('canvas').getContext('2d',{willReadFrequently:true}),rgb=c=>{v.clearRect(0,0,1,1);v.fillStyle=c;v.fillRect(0,0,1,1);const d=v.getImageData(0,0,1,1).data;return [d[0],d[1],d[2],d[3]/255]},L=a=>{const f=x=>{x/=255;return x<=.03928?x/12.92:Math.pow((x+.055)/1.055,2.4)};return .2126*f(a[0])+.7152*f(a[1])+.0722*f(a[2])};
   const cr=(a,b)=>{const x=L(a),y=L(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)},under=e=>{let o=[255,255,255];const st=[];for(let x=e;x;x=x.parentElement)st.unshift(rgb(getComputedStyle(x).backgroundColor));st.forEach(c=>{o=o.map((p,i)=>c[i]*c[3]+p*(1-c[3]))});return o};
   let m=99;document.querySelectorAll('.v.on [data-p="1"],.v.side [data-p="1"]').forEach(e=>{e.classList.add('flash');const s=e.querySelector('.s')||e,a=e.getAnimations()[0];a.pause();for(let i=0;i<1600;i+=100){a.currentTime=i;m=Math.min(m,cr(rgb(getComputedStyle(s).color),under(s)))}e.classList.remove('flash')});return m.toFixed(1)>=7.2?0:'${t} '+m.toFixed(2)})()`)) }
// the contents beside the text only while the text has room: side by side at 1100 px they open over it, one column or 1280 px beside it
out.side = []; await js(`(()=>{localStorage.clear();location.reload();return 1})()`)
for (const w of [1280, 1100]) { await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: 860, deviceScaleFactor: 1, mobile: false }); await sleep(1200); out.side.push(await js(`CP.state()`)) }
out.side.push(await js(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));setLay('p');await w(200);const a=[CP.state()];setLay('sbs');await w(200);a.push(CP.state());byId('navbtn').click();await w(200);a.push(CP.state());CP.close();return a.join()})()`))
await cdp('Emulation.clearDeviceMetricsOverride')
// a file name with a % that is no code: the page starts, its files and links have the real name
{ const F2 = join(T, 'o', '100% Physik.html'); copyFileSync(FILE, F2); const n0 = errors.length; await cdp('Page.navigate', { url: 'file://' + join(T, 'o') + '/100%%20Physik.html' }); await sleep(1500)
  out.percent = await js(`[location.pathname.endsWith('/100%%20Physik.html'),!!CP&&!!AI&&!!NOTES&&!!TMR,noAudioName(),PC.pagePath().endsWith('/100% Physik.html')]`); out.percent.push(errors.length - n0) }
out.errors = errors.slice(0, 3)
const checks = {
  clearNames: Array.isArray(out.clearNames) && out.clearNames.includes('1 für Wortkarten ausgewähltes Wort') && out.clearNames.includes('1 als gelesen markierter Text'),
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
  look: JSON.stringify([out.look, out.seg]) === '[[true,[]],[[1,false,[]],[1,true,[]],[1,true,[]]]]',
  tip: JSON.stringify(out.tip) === JSON.stringify([0, 0, true, '×', 'Close']),
  printDark: Array.isArray(out.printDark) && JSON.stringify(out.printDark[0]) === JSON.stringify(out.printDark[2]) && out.printDark[0][0] === 'night' && out.printDark[0][1] === '#101418'
    && JSON.stringify(out.printDark[1].slice(0, 4)) === JSON.stringify(['sepia', '#fff6e0', '', '']),
  option: JSON.stringify(out.option) === JSON.stringify(['note', 'note', 'word', 'word', 'ai', 'ai']),
  plain: JSON.stringify(out.plain) === JSON.stringify([0, 1, 2].map(() => ['', '', 'word', 'lernen', '', '', 'ai'])),
  theme: JSON.stringify(out.theme) === JSON.stringify(['slate', '{"mode":"dark","light":"fresh","dark":"slate"}', 'fresh', 8, 'fresh']),
  rows: JSON.stringify(out.rows) === '[["layout","toolbar"],["toolbar"],false]',
  printOrder: out.printOrder === true,   // side by side: the text, then the word lists
  printFixed: JSON.stringify(out.printFixed) === '[true]',
  carried: out.carried === 'p 21px 1.3 true true false true false false 2.5 4 whole false tr de',
  reset: out.reset === 'sbs   true false true false true true 0 1 true de tr',
  bound: JSON.stringify(out.bound) === JSON.stringify(['trde', 'Türkçe/Deutsch', '-', false, 'trde', false, true, 'p', 19, '19']),
  views: JSON.stringify(out.views) === JSON.stringify(['keys', true, true, true, 'Word Cards (1)', 4, '', 'notes', true]),
  flash: JSON.stringify(out.flash) === '[0,0,0,0,0,0]',
  side: JSON.stringify(out.side) === '["kept","","kept,,peek"]',
  percent: JSON.stringify(out.percent) === '[true,true,"100% Physik-no-audio.html",true,0]',
  errors: out.errors.length === 0 }
out.failed = Object.keys(checks).filter((k) => !checks[k]); out.ok = !out.failed.length
console.log(JSON.stringify(out)); process.exit(0)
