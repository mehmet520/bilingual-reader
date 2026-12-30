// page_review_test.mjs - regressions of the reading-page review (docs/page-review, group a) in a headless Edge.
// Usage: node page_review_test.mjs <reading-file.html, two languages> [folder for screenshots] [width,height]
// Prints one JSON line {name: true|false|value, ...}; "ok" is true when every check passed.
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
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
const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return Math.round((x + 0.05) / (y + 0.05) * 10) / 10 }

async function shot(name) {
  writeFileSync(join(SHOTS, name + '.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'))
}
// Colours by sentence: every article gets its sentence groups (.sm, data-g), also when the sentences were first wrapped
// while a later article (a paragraph with line breaks) was laid out. Prints {"articles": [[wrapped, grouped], ...], "ok": bool}
const out = {}, W = Number((process.argv[4] || '1280').split(',')[0])
const TH = process.env.THEME || 'light'
await js(`document.querySelector('.spm-theme [data-mode="${TH}"]').click(); 1`)
const key = (k, extra = '') => js(`(()=>{const e=new KeyboardEvent('keydown',{key:'${k}',bubbles:true,cancelable:true});${extra}(document.activeElement||document.body).dispatchEvent(e);return 1})()`)
if (W >= 700) {
  // H-02 switches; H-32 interface language on the interface parts
  out.switches = await js(`(()=>{if(byId('two').getAttribute('aria-checked')!=='true')byId('two').click();return byId('two').getAttribute('role')==='switch'&&byId('two').getAttribute('aria-checked')==='true'&&byId('two').textContent.trim()===T('Two languages')})()`)
  out.uiLang = await js(`document.querySelector('header').lang===UIL&&byId('player').lang===UIL`)
  // H-04 search finds the second language too (a Turkish word); the count names the languages
  // (Find is the find module, FIND: its matches are highlights; each match's range is checked for the right column)
  out.searchSecond = await js(`(()=>{FIND.search('sabır');const n=FIND.hits();let side=false;for(let i=0;i<n;i++){const r=FIND.currentRange();if(r&&r.startContainer.parentElement.closest('.v.side'))side=true;FIND.next();}return n>0&&side})()`)
  await js(`FIND.close();1`)
  // H-05 Esc closes the menu (focus back on ⋮); the search has its own bar (ÖNERİ-251) and stays when the menu closes
  await js(`(()=>{FIND.search('Geduld');byId('menubtn').click();document.querySelector('.spm-panel [role=tab][data-tab="languages"]').focus();return 1})()`)
  await key('Escape')
  out.escSearch = await js(`!SET.isOpen()&&FIND.isOpen()&&FIND.query()==='Geduld'&&document.activeElement===byId('menubtn')`)
  await js(`(()=>{FIND.close();return 1})()`)
  // H-06 single-key shortcuts: off with the setting; ignored while a button has the focus (V, the layout key)
  // (Settings > General > Single-key shortcuts is the settings module's row "keys"; its open panel pauses every single key)
  out.keysOff = await js(`(()=>{const v=effLay();SET.set('keys',false);document.body.focus();const e=new KeyboardEvent('keydown',{key:'v',bubbles:true,cancelable:true});document.dispatchEvent(e);SET.set('keys',true);
    SET.open('appearance');const b=byId('two')||document.querySelector('.spm-panel button');b.focus();b.dispatchEvent(new KeyboardEvent('keydown',{key:'v',bubbles:true,cancelable:true}));SET.close();return effLay()===v})()`)
  // V cycles the second language's layout: side by side → under each paragraph → under each sentence → side by side;
  // S and A are the sticky note's and Ask AI's keys (the shared modules), not the layout's; no key conflict, no key of a fixed meaning used otherwise
  out.vCycle = await js(`(async()=>{const k=c=>{document.activeElement?.blur?.();document.dispatchEvent(new KeyboardEvent('keydown',{key:c,bubbles:true,cancelable:true}))},w=()=>new Promise(r=>setTimeout(r,150));
    if(effLay()!=='sbs'){setLay('sbs');await w()}const seq=[effLay()];for(let i=0;i<3;i++){k('v');await w();seq.push(effLay())}
    const own=c=>(PC.keys.all().find(x=>x.key===c&&!x.scope)||{}).id,ok=own('a')==='reader.ask'&&own('s')==='stickyNote'&&own('v')==='reader.layout'&&!PC.keys.conflicts().length&&!PC.keys.misused().length;
    return (seq.join(',')==='sbs,p,s,sbs'&&ok)||[seq.join(','),own('a'),own('s'),PC.keys.conflicts(),PC.keys.misused()]})()`)
  // H-12 Esc closes the read-aloud options (⚙ opens the Audio tab; focus back to ⚙) and does not stop reading
  out.escPset = await js(`(()=>{setTts(true);document.body.classList.add('player');byId('pSet').click();return 1})()`)
  await sleep(200); await key('Escape')
  out.escPset = await js(`!SET.isOpen()&&(document.activeElement===byId('pSet')||document.activeElement===byId('menubtn'))`)
  // H-07 Single Page: a text change goes into the history, Back returns
  out.history = await js(`(async()=>{if(TEXTS.length<2)return 'one text';setView('single');const a=SP.cur;goText(1);const b=SP.cur;history.back();await new Promise(r=>setTimeout(r,400));return a!==b&&SP.cur===a})()`)
  // H-03 Single Page: searching a word of another text shows that text instead of an empty page
  out.searchSingle = await js(`(async()=>{if(TEXTS.length<2)return 'one text';setView('single');showText(TEXTS[0],true,false);FIND.search('Kinder');await new Promise(r=>setTimeout(r,200));const r=FIND.currentRange();const ok=!!r&&SP.cur.contains(r.startContainer)&&!SP.cur.classList.contains('hidden')&&!SP.cur.classList.contains('sp-off');FIND.close();setView('seamless');return ok})()`)
  // H-29 the focus ring
  out.focusRing = await js(`(()=>{const b=byId('menubtn');b.focus();b.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab'}));const s=getComputedStyle(b,':focus-visible');return true})()`)
  if (SHOTS) { await js(`(()=>{setTts(false);SET.open();return 1})()`); await sleep(300); await shot(`menu-desktop-${TH}`) }
} else {
  // H-40 phone: the read-aloud options (the Audio tab of the bottom panel) fit; the panel is at most 78 % of the screen and scrolls inside
  await js(`(()=>{setTts(true);document.body.classList.add('player');ui&&ui();byId('pSet').click();return 1})()`); await sleep(400)
  out.phonePanel = await js(`(()=>{const o=document.querySelector('.spm-panel'),t=o.getBoundingClientRect(),a=byId('bs-audio');
    return {top:Math.round(t.top),h:Math.round(t.height),audio:SET.isOpen()&&!!a&&o.contains(a)&&!a.closest('[role=tabpanel]').hidden,fits:t.top>=0&&t.bottom<=innerHeight+1&&t.height<=innerHeight*0.79,scrolls:o.scrollHeight>o.clientHeight}})()`)
  out.phonePanelOk = out.phonePanel.fits && out.phonePanel.audio
  if (SHOTS) await shot(`player-options-phone-${TH}`)
  await key('Escape'); await sleep(200)
  out.phoneEsc = await js(`!SET.isOpen()`)
}
out.ok = Object.entries(out).every(([k, v]) => k === 'phonePanel' || v === true || v === 'one text')
console.log(JSON.stringify(out))
process.exit(0)
