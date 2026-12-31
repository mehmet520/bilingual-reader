// names_layout_test.mjs - the reading page round of 11.12.2026 in a headless Edge: standard names, switch rows (name left, switch
// right, one line), compact desktop controls (pointer: fine) and touch sizes (touch emulation), the rarely used commands exist once (their place is
// on hold), the highlight animation is a choice, a colour's On/Off keeps Settings open, and the display language changes in place (no reload: a moved file
// showed "File not found" after a reload) with the same texts as a fresh page in that language.
// Usage: node names_layout_test.mjs <reading-file.html, two languages> [folder for screenshots] [width,height]   THEME=light|dark TOUCH=1
// Prints one JSON line; "ok" is true when every check passed.
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const FILE = resolve(process.argv[2]), SHOTS = process.argv[3], WH = process.argv[4] || '1280,900', TOUCH = process.env.TOUCH === '1'
const EDGE = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
const port = () => +readFileSync(join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]   // the browser takes a free port (--remote-debugging-port=0) and writes it into its profile: runs side by side never share one
const prof = mkdtempSync(join(tmpdir(), 'nl-edge-'))
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=0`, `--user-data-dir=${prof}`, '--use-mock-keychain', '--lang=en-US',
  `--window-size=${WH}`, '--no-first-run', '--force-device-scale-factor=2', 'about:blank'], { stdio: 'ignore', detached: true })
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
const js = async (expr) => { const r = (await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result; return r?.exceptionDetails ? 'EXC ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) : r?.result?.value }
const W = Number(WH.split(',')[0]), TH = process.env.THEME || 'light'
if (TOUCH) await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: TH }] })
await cdp('Page.enable')
const open = async () => { await cdp('Page.navigate', { url: 'file://' + FILE }); await sleep(1600) }
await open()
async function shot(name) { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); writeFileSync(join(SHOTS, name + '.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')) }
// a real mouse click at the middle of an element (the document's click handlers see it like a user's)
async function click(sel) {
  const r = await js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'nearest'});const b=e.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()`)
  if (!r) return false
  for (const t of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type: t, x: r[0], y: r[1], button: 'left', clickCount: 1 })
  await sleep(150); return true
}
const out = {}
// ⚙ Settings is the settings module's panel (tabs general, appearance, audio, ai, languages; the page's own controls in its rows)
const TABS = { gen: 'general', look: 'appearance', audio: 'audio', lang: 'languages' }
const openTab = async (t) => { if (!(await js(`SET.isOpen()`))) await click('#menubtn'); await click(`.spm-tabs [role=tab][data-tab="${TABS[t] || t}"]`); await sleep(150) }

// 1 names: the General tab and the commands, in English
await openTab('gen')
out.names = await js(`(()=>{const t=s=>document.querySelector(s)?.textContent.trim();return t('label[for=pin]')==='Always show toolbar'&&t('label[for=marks]')==='Differentiate without color'
  &&t('.spm-item[data-key="uiLang"] .spm-l')==='Display language'&&document.querySelector('.spm-item[data-key="uiLang"] select').options[0].textContent==='Browser Language'&&t('#resetfile')==="Clear This File's Browser Data…"&&t('#pSleep [data-m=end]')==='End of Text'&&t('#mFlags span span')==='Translation Issues'&&t('.spm-reset')==='Reset All Settings…'&&t('#palL')==='Color Palettes'&&t('#palDup')==='Duplicate Palette'&&t('#palRen')==='Rename…'
  &&t('#mPrint')==='Print…'&&t('#mScratch')==='Scratchpad'&&t('.spm-item[data-key="keys"] .spm-hint').length>20})()`)
// 2 switch rows: name on one line on the left, switch at the right edge of the row
await openTab('look')
out.swrow = await js(`[...document.querySelectorAll('.spm-panel .spm-row:has(#pin,#marks)')].filter(l=>l.offsetParent).every(l=>{const s=l.querySelector('label'),i=l.querySelector('input'),L=l.getBoundingClientRect(),S=s.getBoundingClientRect(),I=i.getBoundingClientRect();
  const lh=parseFloat(getComputedStyle(s).lineHeight)||parseFloat(getComputedStyle(s).fontSize)*1.4;return S.height<=lh*1.5&&S.left<I.left&&Math.abs(I.right-(L.right-parseFloat(getComputedStyle(l).paddingRight)))<=2})`)
await shot(`n-general-${W}-${TH}${TOUCH ? '-touch' : ''}`)
// 3 sizes: compact like the app on a desktop, touch sizes on a touch screen
const H = async (s) => js(`(()=>{const e=document.querySelector(${JSON.stringify(s)});if(!e)return 0;const r=e.getBoundingClientRect();return Math.round(r.height)})()`)
// (the page's own controls; the settings and contents modules' controls are sized by those modules and tested there)
out.sizes = { menubtn: await H('#menubtn'), select: await H('#lay'), button: await H('#palAdd'), play: await H('#pPlay') }
out.fontPx = await js(`parseFloat(getComputedStyle(byId('lay')).fontSize)`)
out.page = await js(`(()=>{const fs=parseFloat(getComputedStyle(document.querySelector('main p')).fontSize),f=s=>{const e=document.querySelector(s);return e?Math.round(parseFloat(getComputedStyle(e).fontSize)/fs*100)/100:0},h=s=>{const e=document.querySelector(s);return e?Math.round(e.getBoundingClientRect().height):0};
  return {h1:f('main :is(h1,h2.modh)'),h3:f('article h3'),h1h:h('main :is(h1,h2.modh)'),chip:h('article>.tabs button'),chipFont:parseFloat(getComputedStyle(document.querySelector('article>.tabs button')).fontSize),title:parseFloat(getComputedStyle(document.querySelector('header strong')).fontSize)}})()`)
// hit area: 21 px above, below, left and right of the centre still hit the control (a point off the screen, e.g. above the
// toolbar at the top edge, counts as hit); the controls in Settings with the panel open, the others with it closed
const hitOf = (list) => js(`(()=>{const r={};for(const s of ${JSON.stringify(list)}){const e=document.querySelector(s);if(!e||!e.getClientRects().length){r[s]='-';continue;}
  e.scrollIntoView({block:'center',inline:'nearest'});const b=e.getBoundingClientRect(),cx=b.left+b.width/2,cy=b.top+b.height/2,own=p=>{if(p[1]<0||p[1]>=innerHeight||p[0]<0||p[0]>=innerWidth)return true;const x=document.elementFromPoint(p[0],p[1]);return !!x&&(x===e||e.contains(x)||!!x.closest("label")?.contains(e));};
  r[s]=[Math.round(b.height),[[cx,cy-21],[cx,cy+21],[cx-21,cy],[cx+21,cy]].every(own)];}return r;})()`)
out.hit = await hitOf(['#palAdd'])   // J-27: the page's own controls in the Settings panel keep their own area
await js(`SET.close();setTts(true);1`); await sleep(150)
Object.assign(out.hit, await hitOf(['#menubtn','#morebtn','#navbtn','#findbtn','#pPlay','#pSet','article>.tabs button','.readbtn']))
await openTab('gen')
// (on a touch screen the page's controls in the Settings panel are 44 px high, as the module's rows: only the hit areas are checked)
out.sizeOk = TOUCH ? Object.values(out.hit).every(v => v === '-' || v[1])
  : out.page.h1 <= 1.32 && out.page.h3 <= 1.16 && out.page.chip <= 28 && out.page.chipFont === 13 && out.page.title === 13 && out.sizes.select <= 28 && out.sizes.button <= 28 && out.sizes.menubtn <= 32 && out.fontPx === 13
// 5 (on hold, the user decides where they go): the rarely used commands exist once
out.cmds = await js(`[...byId('moremenu').querySelectorAll('[role=menuitem]')].map(b=>b.id).join()==='mPrint,mApp,mNoAud,mFlags,mCards,mScratch,mAsk,mSend,mCopyAi,mAnswers,mTimer,empty,mKeys,mHow,resetfile'&&byId('mNoAud').hidden&&!byId('mApp').hidden&&/needs the app on this Mac/.test(byId('mApp').title)&&!document.querySelector('.rdef')`)
// ÖNERİ-283, 288: ⋯ More opens the menu; Translation Issues opens in the side panel; Save as PDF… is its own dialog
await js(`SET.close();1`); await sleep(100)   // J-20: with Settings modal on a phone the bar behind it is inert
await click('#morebtn'); out.more = await js(`!byId('moremenu').hidden&&byId('morebtn').getAttribute('aria-expanded')==='true'`)
await shot(`n-more-${W}-${TH}${TOUCH ? '-touch' : ''}`)
await click('#mFlags'); out.sideFlags = await js(`byId('moremenu').hidden&&CP.view()==='flags'&&!byId('sv-flags').hidden&&document.querySelector('.cpm-panel h2').textContent==='Translation Issues'&&CP.state()!==''`)
await shot(`n-issues-${W}-${TH}${TOUCH ? '-touch' : ''}`)
await click('.cpm-panel .cpm-back'); out.sideBack = await js(`CP.view()==='toc'&&!document.querySelector('.cpm-panel #sv-flags')`)
// Print… (the print module's window): the page's orientation, paper size and range are its block; not in Settings
await js('CP.close();1'); await click('#morebtn'); await click('#mPrint'); out.pdfDlg = await js(`PRN.isOpen()&&!!document.querySelector('dialog[open] #brprint')&&!document.querySelector('.spm-panel #brprint')`)
await shot(`n-pdf-${W}-${TH}${TOUCH ? '-touch' : ''}`); await js('PRN.close();1')
// ÖNERİ-280: Reset All Settings… and Clear Website Data… in place (no reload): the values are the defaults again, the page stays
// (Reset All Settings… and Clear This File's Browser Data… are the settings module's: its dialog, then Reset All Settings / Clear Data)
await js(`window.__same=7;SET.set('textSize',24);setCol('s');SET.set('bothLanguages',true);markRead(TEXTS[0].id,true);SET.open('general');document.querySelector('.spm-reset').click();1`); await sleep(300)
await js(`document.querySelector('dialog[open] .pc-danger').click();1`); await sleep(300)
out.resetAll = await js(`window.__same===7&&byId('fsin').value==='17'&&col==='p'&&!byId('pBoth').checked&&SET.get('textSize')===17&&!localStorage.getItem('reading-page.textSize')&&read.has(TEXTS[0].id)`)
await js(`SET.close();byId('resetfile').click();1`); await sleep(300); await js(`document.querySelector('dialog[open] .pc-danger').click();1`); await sleep(300)
out.clearData = await js(`window.__same===7&&read.size===0&&!Object.keys(localStorage).some(k=>k.startsWith(FK('readMarks')))`)
// ÖNERİ-290: palettes instead of Set as Default / Reset to Default / Restore Original; Original (locked) selected, − off
out.levels = await js(`!byId('palfac')&&!byId('palsave')&&!byId('hiMine')&&palSel()==='original'&&byId('palList').querySelector('[aria-checked=true]').dataset.id==='original'&&byId('palDel').disabled`)
// highlight animation: a choice of six, Fade In by default
out.anim = await js(`byId('hiAn').tagName==='SELECT'&&[...byId('hiAn').options].map(o=>o.value).join()==='fade,pulse,sweep,wipe,glow,none'&&byId('hiAn').value==='fade'&&document.body.classList.contains('hla-fade')`)
// 7 Appearance: Edit Colors… opens and closes, a colour's On/Off is drawn again on click: Settings stays open
await openTab('look'); await click('#palbox summary')
out.palOpen = await js(`byId('palbox').open&&SET.isOpen()`)
await shot(`n-appearance-${W}-${TH}${TOUCH ? '-touch' : ''}`)
await click('#palbox .swon'); out.swonKeepsOpen = await js(`SET.isOpen()`)
await click('#palbox .swon'); await click('#palmode [data-k="dark"]'); await sleep(300); await click('#palbox summary')   // the panel settles first (redrawn swatches)
out.palCloseKeepsOpen = await js(`!byId('palbox').open&&SET.isOpen()`)
await js(`SET.close();1`)

// 6 display language in place: no navigation, the texts equal a fresh page in that language; Browser Default goes back
const texts = `(()=>{const r=[];const sel='header,.spm-panel .brset,#player,article>.tabs,article>.tabs2,.readbtn';document.querySelectorAll(sel).forEach(root=>{
  const w=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){if(n.nodeType===3){const v=n.nodeValue.trim();if(v&&!n.parentElement.closest('#brprint,.fnd-bar,.pc-ns,.ptm-chip,.pcount,#hpos,#pSleepT,#keylist,#howlist,script,style'))r.push(v);}
  else if(!n.closest('#brprint'))for(const a of ['title','aria-label','placeholder'])if(n.getAttribute(a))r.push(a+'='+n.getAttribute(a));}});return r;})()`
await js(`window.__same=1;1`)
await js(`SET.set('uiLang','de');1`); await sleep(500)   // Settings > Languages > Display language (the settings module's row)
out.noReload = await js(`window.__same===1&&location.protocol==='file:'`)
const live = await js(texts)
// the print block (in the print window once it was opened, else in the top bar) is in the new language too
out.printDe = await js(`byId('pdfsize').closest('label').textContent.includes('Papiergröße')`)
out.liveTab = await js(`(()=>{SET.open('general');const t=document.querySelector('.spm-tabs [role=tab][data-tab="general"]').textContent;SET.close();return t})()`)
await shot(`n-display-language-de-${W}-${TH}${TOUCH ? '-touch' : ''}`)
await open()   // a fresh page; uiLang=de is stored
const fresh = await js(texts)
const diff = (a, b) => { const m = new Map(); a.forEach((x) => m.set(x, (m.get(x) || 0) + 1)); b.forEach((x) => m.set(x, (m.get(x) || 0) - 1)); return [...m].filter(([, n]) => n !== 0).map(([x, n]) => (n > 0 ? 'live+ ' : 'fresh+ ') + x.slice(0, 90)) }
out.deDiff = diff(live, fresh)
await js(`CP.show('keys')`); await sleep(200)
out.keysDe = await js(`byId('keylist').textContent.includes('Tastaturkurzbefehle')||byId('keylist').textContent.length>50`)
await js(`window.__same=2;SET.set('uiLang','auto');1`); await sleep(500)
const liveEn = await js(texts)
out.backToBrowser = await js(`(()=>{SET.open('general');const t=document.querySelector('.spm-tabs [role=tab][data-tab="general"]').textContent;SET.close();return window.__same===2&&localStorage.getItem('reading-page.uiLang')===null&&t==='General'&&UIL==='en'})()`)
await open()
out.enDiff = diff(liveEn, await js(texts))
out.langOk = out.noReload && out.backToBrowser && out.deDiff.length === 0 && out.enDiff.length === 0 && out.liveTab === 'Allgemein' && out.printDe === true
out.ok = out.names === true && out.swrow === true && out.sizeOk && out.cmds === true && out.anim === true && out.more && out.sideFlags && out.sideBack && out.pdfDlg && out.resetAll && out.clearData && out.levels
  && out.palOpen === true && out.swonKeepsOpen === true && out.palCloseKeepsOpen === true && out.langOk
console.log(JSON.stringify(out))
process.exit(0)
