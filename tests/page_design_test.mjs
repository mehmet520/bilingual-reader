// page_design_test.mjs - the reading page's design decisions (docs/page-review, group b: ÖNERİ-243…273) and the one-shape read-aloud frame, in a headless Edge.
// Usage: node page_design_test.mjs <reading-file.html, two languages, three texts> [folder for screenshots] [width,height]   THEME=light|dark
// Prints one JSON line {name: true|false|value, ...}; "ok" is true when every check passed.
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { inflateSync } from 'node:zlib'

const FILE = resolve(process.argv[2]), SHOTS = process.argv[3]
const EDGE = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
const port = () => +readFileSync(join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]   // the browser takes a free port (--remote-debugging-port=0) and writes it into its profile: runs side by side never share one
const prof = mkdtempSync(join(tmpdir(), 'hl-edge-'))
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=0`, `--user-data-dir=${prof}`, '--use-mock-keychain',
  `--window-size=${process.argv[4]||'1280,900'}`, '--no-first-run', '--force-device-scale-factor=1', `file://${FILE}`], { stdio: 'ignore', detached: true })
const stop = () => { try { process.kill(-edge.pid, 'SIGKILL') } catch {} ; spawnSync('/bin/rm', ['-rf', prof]) }
process.on('exit', stop)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ws, id = 0
const pending = new Map()
for (let i = 0; i < 60 && !ws; i++) {
  try { const p = (await (await fetch(`http://127.0.0.1:${port()}/json`)).json()).find((t) => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); break } } catch {}
  await sleep(200)
}
if (!ws) { console.log('{"error": "no Edge"}'); process.exit(1) }
if (ws.readyState !== 1) await new Promise((r) => (ws.onopen = r))
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id) } }
const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
const js = async (expr) => (await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value
await sleep(1500)

// one pixel of the screen -> [r, g, b] (a 1 × 1 PNG: the row's filter byte, then the pixel)
async function pixel(x, y) {
  const png = Buffer.from((await cdp('Page.captureScreenshot', { format: 'png', clip: { x, y, width: 1, height: 1, scale: 1 } })).result.data, 'base64')
  let o = 8, idat = []; let ct = 6
  while (o < png.length) { const n = png.readUInt32BE(o), t = png.toString('ascii', o + 4, o + 8); if (t === 'IHDR') ct = png[o + 17]; if (t === 'IDAT') idat.push(png.subarray(o + 8, o + 8 + n)); o += 12 + n }
  const raw = inflateSync(Buffer.concat(idat)); return [raw[1], raw[2], raw[3]]
}
async function shot(name) { mkdirSync(SHOTS, { recursive: true }); writeFileSync(join(SHOTS, name + '.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')) }
const out = {}, W = Number((process.argv[4] || '1280').split(',')[0]), TH = process.env.THEME || 'light'
// the animations are checked with motion allowed: a machine set to Reduce Motion (the GitHub macOS runner) plays none of them
await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: process.env.MOTION || 'no-preference' }] })
await js(`document.querySelector('.spm-theme [data-mode="${TH}"]').click(); 1`)
const key = (k, o = {}) => js(`(()=>{const e=new KeyboardEvent('keydown',Object.assign({key:${JSON.stringify(k)},bubbles:true,cancelable:true},${JSON.stringify(o)}));(document.activeElement||document.body).dispatchEvent(e);return 1})()`)
const noteText = () => js(`[...document.querySelectorAll('.pc-n .pc-nt')].map(x=>x.textContent).pop()||''`)   // the page core's newest notice
// 243, 245, ÖNERİ-281…288: ⚙ Settings with four tabs (a fifth, Words, only on a page with word meanings), the commands in ⋯ More (not in
// the tabs), the highlight under the colours; ⚙ opens the Audio tab
// (⚙ Settings is the settings module's panel: General, Appearance, Audio, AI, Languages, and Words on a page with word meanings; the
// page's own controls are mounted in its rows)
out.tabs = await js(`(()=>{SET.open('general');const P=document.querySelector('.spm-panel'),t=[...P.querySelectorAll('.spm-tabs [role=tab]')].map(b=>b.dataset.tab).join();
  const r=t==='general,appearance,audio,ai,languages'&&byId('menubtn').getAttribute('aria-label')==='Settings'&&!!byId('menubtn').querySelector('svg')&&!P.querySelector('#brprint,#mFlags,#resetfile,#keylist')
   &&!!byId('moremenu').querySelector('#mPrint')&&!!byId('moremenu').querySelector('#resetfile')&&!!byId('palbox').querySelector('#pHi')&&!!byId('bs-audio').querySelector('#pVoice')
   &&byId('pSet').getAttribute('aria-label')==='Audio settings'&&byId('pSet').innerHTML.includes('i-gear');SET.close();return r||t})()`)
await js(`setTts(true);byId('pSet').click();1`); await sleep(200)
out.gearAudio = await js(`SET.isOpen()&&!byId('bs-audio').closest('[role=tabpanel]').hidden&&byId('bs-lang').closest('[role=tabpanel]').hidden`)
if (SHOTS) await shot(`b-menu-audio-${W}-${TH}`)
await key('Escape'); out.escCloses = await js(`!SET.isOpen()`)
// 249 Browser Language first; the groups whose choices are saved for this file say so (scope notes); ⓘ in the title bar
out.uiLang = await js(`(()=>{SET.open('languages');const P=document.querySelector('.spm-panel'),s=P.querySelector('.spm-item[data-key="uiLang"] select');SET.open('appearance');
  const r=!!s&&s.options[0].textContent.trim()==='Browser Language'&&P.querySelectorAll('.spm-tp:not([hidden]) .spm-note').length>=2&&!!P.querySelector('.spm-ib');SET.close();return r})()`)
// the Settings ⓘ box (the Audio tab's topics) opens under the tab strip: the tabs stay visible and usable; the focus goes to its
// title, Esc closes it and the focus goes back to ⓘ
out.infoBox = await js(`(async()=>{const w=()=>new Promise(r=>setTimeout(r,250));SET.open('audio');await w();const P=document.querySelector('.spm-panel'),ib=P.querySelector('.spm-ib');ib.click();await w();
  const x=P.querySelector('.spm-ibox'),b=x.getBoundingClientRect(),t=P.querySelector('.spm-tabsw').getBoundingClientRect(),tab=P.querySelector('[role=tab][data-tab="appearance"]'),r=tab.getBoundingClientRect();
  const a=[!x.hidden,b.top>=t.bottom-0.5,x.contains(document.activeElement),document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('[role=tab]')===tab];
  document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));await w();
  const ib2=document.querySelector('.spm-panel .spm-ib');a.push(document.querySelector('.spm-panel .spm-ibox').hidden,document.activeElement===ib2,SET.isOpen());SET.close();return a.every(Boolean)||JSON.stringify(a)})()`)
// 251 search: find bar, "1 / n", Enter next, a badge in the contents, Esc removes the marks
// (the find module, FIND: a row of the top bar, its matches highlights; the Contents count the matches of each text)
await js(`FIND.search('wir');1`); await sleep(300)
out.find = await js(`(()=>{const bar=document.querySelector('.fnd-bar'),h=bar.textContent,n=FIND.hits(),i=FIND.current();FIND.next();return n>=2&&/\\d+ \\/ \\d+/.test(h)&&FIND.current()===(i+1)%n&&bar.textContent.includes((FIND.current()+1)+' / '+n)&&FIND.count(TEXTS[0].id)>0&&!!bar.closest('header')&&document.querySelectorAll('article.hidden').length===0})()`)
if (SHOTS) await shot(`b-find-${W}-${TH}`)
await js(`document.querySelector('.fnd-bar input').focus();1`); await key('Escape')
out.findClose = await js(`!FIND.isOpen()&&FIND.hits()===0`)
// 252 ? opens the key list in General; only keys of this file
await js(`document.activeElement&&document.activeElement.blur();1`); await key('?')
out.keys = await js(`CP.view()==='keys'&&!byId('sv-keys').hidden&&document.querySelector('.cpm-panel h2').textContent==='Keyboard Shortcuts'&&byId('keylist').querySelectorAll('li').length>10&&byId('howlist').querySelectorAll('li').length>=3`)
await js(`sideView('toc');1`)
if (SHOTS) { await sleep(200); await shot(`b-keys-${W}-${TH}`) }
await js(`SET.close();CP.close();1`)
// 253 Space with nothing read scrolls (does not start reading)
await js(`userStop();scrollTo(0,0);document.activeElement&&document.activeElement.blur();1`); await key(' ')
out.spaceIdle = await js(`TS.st==='idle'`)
// 254 letter = main language, ⇧ letter = second; a note says so
await js(`setLang('de');setSide('tr');document.activeElement&&document.activeElement.blur();1`); await key('t')
const n1 = await noteText(), l1 = await js(`root.dataset.lang+'/'+root.dataset.side`)
await key('D', { shiftKey: true }); const l2 = await js(`root.dataset.lang+'/'+root.dataset.side`)
await key('d'); const l3 = await js(`root.dataset.lang+'/'+root.dataset.side`)
out.langKeys = l1 === 'tr/de' && l2 === 'tr/de' && l3 === 'de/tr' && /Main language/.test(n1) && await js(`document.querySelectorAll('article>.tabs .tall').length>0`)
out.langKeysV = [l1, l2, l3, n1]
// 255 under each paragraph: the first second-language block of a text says its language; H-16 ⇄ shows there too
await js(`setLay('p');1`); await sleep(200)
out.ilcLabel = await js(`(document.querySelector('article .v.on .ilc[data-lab]')||{}).dataset?.lab==='TR'`)
out.h16 = await js(`(()=>{document.body.classList.add('player');ui();return !byId('pOther').hidden&&getComputedStyle(byId('pOther')).display!=='none'||document.body.classList.contains('pmini')})()`)
// 256 position under the file name
out.hpos = await js(`/^(\\d+ \\/ \\d+( · \\d+ %)?|\\d+ %)$/.test(byId('hpos').textContent)&&byId('prog').getAttribute('role')==='progressbar'`)
// 261 one column: 68 characters at most
out.measure = await js(`(()=>{const v=document.querySelector('article .v.on'),cs=getComputedStyle(v);return parseFloat(cs.maxWidth)>0&&parseFloat(cs.maxWidth)<=parseFloat(cs.fontSize)*0.62*68+40})()`)
// 262 serif
out.serif = await js(`(()=>{byId('fontseg').querySelector('[data-f=serif]').click();const a=document.body.classList.contains('serif')&&/serif/i.test(getComputedStyle(document.querySelector('.v.on p')).fontFamily);byId('fontseg').querySelector('[data-f=sans]').click();return a&&!document.body.classList.contains('serif')})()`)
// 268 one row until reading starts; 257 the counter while reading
out.mini = await js(`(()=>{userStop();ui();return document.body.classList.contains('pmini')&&getComputedStyle(byId('pPrev')).display==='none'&&byId('pPlay').offsetParent!==null})()`)
await js(`(()=>{const e=document.querySelector('.v.on p[data-p] span.s');startAt(e,true,true);return 1})()`); await sleep(500)
out.count = await js(`(()=>{const t=byId('pCount').textContent;return /^\\d+ \\/ \\d+/.test(t)&&!document.body.classList.contains('pmini')})()`)
// 258 voice list in groups
out.voices = await js(`byId('pVoice').querySelectorAll('optgroup').length>=1||byId('pVoice').disabled`)
// 259 sleep timer: End of Text pauses when reading goes on into the next text
out.sleep = await js(`(()=>{byId('pSleep').querySelector('[data-m=end]').click();const ok=byId('pSleep').querySelector('[data-m=end]').getAttribute('aria-checked')==='true';byId('pSleep').querySelector('[data-m="0"]').click();return ok})()`)
await js(`userStop();setLay('sbs');1`)
// 269 Single Page: a swipe changes the text
out.swipe = await js(`(()=>{setView('single');showText(TEXTS[0],true,false);const m=document.querySelector('main'),T0=SP.cur,t=(x,y)=>new Touch({identifier:1,target:m,clientX:x,clientY:y});
  m.dispatchEvent(new TouchEvent('touchstart',{touches:[t(300,300)],changedTouches:[t(300,300)],bubbles:true}));m.dispatchEvent(new TouchEvent('touchend',{touches:[],changedTouches:[t(180,310)],bubbles:true}));
  const ok=SP.cur!==T0;setView('seamless');return ok})()`)
// 273 colours on/off: 3 and 7 off are skipped; two stay on; Original has them all on
out.colOff = await js(`(()=>{window.__set=o=>{if(!Object.keys(o).length){palSelect('original');return;}let t=PALS.find(p=>p.id==='t');if(!t){t={id:'t',name:'Test'};PALS.push(t);}Object.assign(t,pvals(CF),o);palWrite();palSelect('t');};setCol('p');__set({off:[2,6]});const cs=[...document.querySelectorAll('.v.on p[data-p]')].map(p=>+p.dataset.c);const skip=!cs.includes(2)&&!cs.includes(6);
  __set({off:[0,1,2,3,4,5,6,7,8]});palShow();const sw=byId('sws').children[9].querySelector('.swon');sw.click();const nine=eff().off.length===10;byId('sws').children[10].querySelector('.swon').click();const stays=eff().off.length===10;
  palSelect('original');return skip&&nine&&stays&&(eff().off||[]).length===0})()`)
if (SHOTS) { await js(`(()=>{__set({off:[2,6]});SET.open('appearance');byId('palbox').open=true;palShow();byId('palbox').scrollIntoView({block:'start'});return 1})()`); await sleep(300); await shot(`b-colours-off-${W}-${TH}`); await js(`palSelect('original');SET.close();1`) }
// one frame around a sentence over several lines, not on the text of the lines above and below (1, 2, 4 px), in both layouts
out.frame = {}
for (const lay of ['sbs', 'p']) for (const w of [1, 2, 4]) {
  const r = await js(`(async()=>{setLay('${lay}');setCol('s');__set({width:${w},style:'solid',frame:'#d01060'});await new Promise(r=>setTimeout(r,150));
   const e=[...document.querySelectorAll('.v.on p[data-p] span.s')].find(x=>x.getClientRects().length>=2);if(!e)return {missing:true};e.scrollIntoView({block:'center'});ttsHi({el:e});
   await new Promise(r=>setTimeout(r,300));const fr=hlBox.filter(b=>b.classList.contains('hlf'));const out={frames:fr.length,shapes:fr.map(b=>(b.querySelector('.hfr').getAttribute('d').match(/M/g)||[]).length)};
   // the frame's band (each edge of the path, w wide) against the letters of the other sentences (must not touch) and of its own (overlap)
   const host=e.closest('[data-p]'),hs=fr.find(b=>!b.classList.contains('hlf2')),H=hs.getBoundingClientRect(),pts=hs.querySelector('.hfr').getAttribute('d').split(/[MLZ]/).filter(Boolean).map(q=>q.trim().split(' ').map(Number));
   const band=[];for(let i=0;i<pts.length;i++){const [x1,y1]=pts[i],[x2,y2]=pts[(i+1)%pts.length];band.push({l:H.left+Math.min(x1,x2)-${w}/2,r:H.left+Math.max(x1,x2)+${w}/2,t:H.top+Math.min(y1,y2)-${w}/2,b:H.top+Math.max(y1,y2)+${w}/2});}
   const ink=o=>{const R=[];const w=document.createTreeWalker(o,NodeFilter.SHOW_TEXT);let t;while(t=w.nextNode()){if(t.parentElement.closest('.ilc')&&!o.classList.contains('ilc'))continue;const v=t.nodeValue;for(let i=0;i<v.length;i++){if(/\\s/.test(v[i]))continue;const rg=document.createRange();rg.setStart(t,i);rg.setEnd(t,i+1);R.push(...rg.getClientRects());}}return R;};
   const hit=(q,r)=>Math.max(0,Math.min(Math.min(q.bottom,r.b)-Math.max(q.top,r.t),Math.min(q.right,r.r)-Math.max(q.left,r.l)));
   let worst=0;for(const o of [...host.querySelectorAll('span.s')].filter(x=>x!==e&&!x.classList.contains('ilc')))for(const q of ink(o))for(const r of band)worst=Math.max(worst,hit(q,r));
   out.neighbourOverlap=Math.round(worst*10)/10;let own=0;for(const q of ink(e))for(const r of band)own=Math.max(own,hit(q,r));out.ownOverlap=Math.round(own*10)/10;
   // counterpart (right column or the line under the paragraph): one shape too
   out.mates=hlBox.filter(b=>b.classList.contains('hlf2')).map(b=>(b.querySelector('.hfr').getAttribute('d').match(/M/g)||[]).length);return out;})()`)
  out.frame[lay + w] = r
  if (SHOTS && w === 4) await shot(`b-frame-${lay}-4px-${W}-${TH}`)
}
// only the sentence being read fades in; its counterpart in the other language gets its frame at once
out.animOne = await js(`(()=>{setLay('sbs');setCol('s');__set({});const e=document.querySelector('.v.on p.sm span.s');ttsHi({el:e});const a=hlBox.find(b=>b.classList.contains('hlf')&&!b.classList.contains('hlf2')),b=hlBox.find(b=>b.classList.contains('hlf2'));
  return !!a&&!!b&&getComputedStyle(a).animationName==='hlIn'&&getComputedStyle(b).animationName==='none'})()`)
await js(`ttsHi(null);__set({});setLay('sbs');1`)
out.frameOk = Object.values(out.frame).every((r) => r.missing || (r.frames >= 1 && r.shapes.every((n) => n === 1) && r.neighbourOverlap === 0 && r.mates.every((n) => n === 1)))
// 267 the matching sentence: 1.5 px, one shape
out.match = await js(`(()=>{setTts(false);setCol('s');const e=document.querySelector('.v.on p[data-p] span.s');e.click();const m=[...document.querySelectorAll('svg.mtf .hfr')];return m.length>0&&m.every(p=>p.getAttribute('stroke-width')==='1.5')})()`)
out.ok = Object.entries(out).every(([k, v]) => k === 'frame' || k === 'langKeysV' || v === true)
console.log(JSON.stringify(out))
process.exit(0)
