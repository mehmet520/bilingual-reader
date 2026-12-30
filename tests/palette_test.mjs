// palette_test.mjs - the colour palettes of the reading page (ÖNERİ-290) in a headless Edge: File Colors and Original locked,
// this browser's palettes (localStorage, shared by every file), the app's embedded palettes taken once, each file's own choice,
// a new file with the palette chosen last, a change to a locked palette goes into a copy, + − ⋯ (Duplicate Palette, Rename…),
// rename in place, older data (Set as Default, a file's own change) become palettes, Reset All Settings keeps the palettes;
// the settings module's theme tiles.
// Usage: node palette_test.mjs <file without colours of its own> <file made in the app with a palette> [folder for screenshots]
//        [width,height]   THEME=light|dark TOUCH=1
// Prints one JSON line; "ok" is true when every check passed.
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const PLAIN = resolve(process.argv[2]), APP = resolve(process.argv[3]), SHOTS = process.argv[4], WH = process.argv[5] || '1280,900', TOUCH = process.env.TOUCH === '1'
const EDGE = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
const port = () => +readFileSync(join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]   // the browser takes a free port (--remote-debugging-port=0) and writes it into its profile: runs side by side never share one
const prof = mkdtempSync(join(tmpdir(), 'pal-edge-'))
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
const open = async (f) => { await cdp('Page.navigate', { url: 'file://' + f }); await sleep(1500); await js(`window.confirm=()=>true;1`) }
async function shot(name) { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); writeFileSync(join(SHOTS, name + '.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')) }
// a real mouse click (or a tap) at the middle of an element
// centred: at 'nearest' a row could stop under the panel's sticky tab bar (phone size, six palettes) and the tap hit the tab
async function click(sel) {
  const r = await js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()`)
  if (!r) return false
  if (TOUCH) { for (const t of ['touchStart', 'touchEnd']) await cdp('Input.dispatchTouchEvent', { type: t, touchPoints: t === 'touchEnd' ? [] : [{ x: r[0], y: r[1] }] }) }
  else for (const t of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type: t, x: r[0], y: r[1], button: 'left', clickCount: 1 })
  await sleep(200); return true
}
const key = async (k, code) => { for (const t of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type: t, key: k, code: code || k, windowsVirtualKeyCode: { Enter: 13, Escape: 27, ArrowDown: 40 }[k] || 0, text: t === 'keyDown' && k.length === 1 ? k : undefined }); await sleep(60) }
const type = async (s) => { await cdp('Input.insertText', { text: s }); await sleep(60) }
// ⚙ Settings is the settings module's panel; the palettes are the page's own rows in its Appearance tab
const openLook = async () => { if (!(await js(`SET.isOpen()`))) await click('#menubtn'); await click('.spm-tabs [role=tab][data-tab="appearance"]'); await sleep(150) }
const v = (k) => js(`getComputedStyle(root).getPropertyValue('${k}').trim()`)
const names = () => js(`palAll().map(p=>p.name).join('|')`)
const out = {}

// 1 the app's file: File Colors (its source palette's name under it), Original, the embedded palettes taken by this browser once
await open(APP)
out.appList = await names()
out.appStart = await js(`palSel()==='file'&&OWN&&localStorage.getItem('palettesIn')==='1'&&JSON.parse(localStorage.getItem('palettes')).length===PALS.length&&PALS.length>=2
  &&byId('palList').querySelector('[data-id=file] .psub')?.textContent===palSrc()&&palSrc()!==''&&byId('palDel').disabled&&byId('palRen').disabled`)
const K = await js(`isDark()?'dark':'light'`)
out.appColor = (await v('--c0')) === (await js(`CD[${JSON.stringify(K)}][0]`))
await openLook(); await shot(`palettes-app-${W}-${TH}${TOUCH ? '-touch' : ''}`)
// the settings module's theme tiles: at least 44 px high (a touch target), "Aa" 13 px, the name 12 px
out.tile = await js(`(()=>{const t=[...document.querySelectorAll('.spm-tile')].find(x=>x.offsetParent);const b=t.getBoundingClientRect();return {h:Math.round(b.height),aa:parseFloat(getComputedStyle((t.querySelector('.aa')||t.querySelector('.te-sw-c'))).fontSize),tn:parseFloat(getComputedStyle(t.querySelector('.spm-tn')).fontSize)}})()`)
// a click on a palette row selects it: its colours at once, this file remembers it, it becomes the browser's last palette
const other = await js(`PALS[1].id`)
await click(`#palList [data-id="${other}"]`)
out.select = await js(`palSel()===${JSON.stringify(other)}&&localStorage.getItem(FK('palette'))===${JSON.stringify(other)}&&localStorage.getItem('lastPalette')===${JSON.stringify(other)}`)
  && (await v('--c0')) === (await js(`PALS[1][${JSON.stringify(K)}][0]`))
// keyboard: ↓ selects the next row, the focus stays in the list
await js(`byId('palList').querySelector('[aria-checked=true]').focus();1`); await key('ArrowDown')
out.keys = await js(`(()=>{const a=palAll().map(p=>p.id),i=a.indexOf(${JSON.stringify(other)});return palSel()===a[(i+1)%a.length]&&byId('palList').contains(document.activeElement)&&document.activeElement.getAttribute('aria-checked')==='true'})()`)
await click(`#palList [data-id="${other}"]`)

// 2 a file without colours of its own opens with the palette chosen last; no File Colors; nothing imported again
await open(PLAIN)
out.plainStart = await js(`!OWN&&palSel()===${JSON.stringify(other)}&&!palById('file')&&palAll()[0].id==='original'&&localStorage.getItem(FK('palette'))===null`)
// a change to Original goes into "Original copy" (selected, this file's palette); Original stays
await openLook(); await click('#palList [data-id=original]')
await js(`(()=>{byId('palbox').open=true;palK=${JSON.stringify(K)};palShow();const i=byId('sws').children[0].querySelector('input');i.value='#123456';i.dispatchEvent(new Event('input'));return 1})()`)
out.copy = await js(`palById(palSel()).name==='Original copy'&&palById('original')[${JSON.stringify(K)}][0]===CF[${JSON.stringify(K)}][0]&&eff()[${JSON.stringify(K)}][0]==='#123456'&&localStorage.getItem(FK('palette'))===palSel()&&byId('note').textContent.includes('Original copy')`)
  && (await v('--c0')) === '#123456'
// + : a copy of the selected palette right after it, its name ready to change in place; Return keeps the typed name
await click('#palAdd')
out.addName = await js(`palById(palSel()).name`)
out.addRename = await js(`document.activeElement?.classList.contains('pren')&&document.activeElement.value==='Original copy 2'`)
await js(`document.activeElement.select();1`); await type('Mine'); await key('Enter')
out.renamed = await js(`palById(palSel()).name==='Mine'&&JSON.parse(localStorage.getItem('palettes')).some(p=>p.name==='Mine')&&document.activeElement?.getAttribute('aria-checked')==='true'`)
// ⋯ > Rename… with a name another palette has: refused, the field stays; Esc goes back
await click('#palMore'); out.menu = await js(`!byId('palMenu').hidden&&byId('palMore').getAttribute('aria-expanded')==='true'`)
if (SHOTS) await shot(`palettes-menu-${W}-${TH}${TOUCH ? '-touch' : ''}`)
await click('#palRen')
await js(`document.activeElement.select();1`); await type('Original'); await key('Enter')
out.taken = await js(`document.activeElement?.classList.contains('pren')&&[...document.querySelectorAll('.pc-n .pc-nt')].some(x=>x.textContent==='A color palette with that name already exists.')`)   // the page core's notice
await key('Escape')
out.escKeeps = await js(`palById(palSel()).name==='Mine'&&!byId('palList').querySelector('.pren')&&SET.isOpen()`)
// − asks, removes, selects the next palette; Original can't be removed or renamed
const before = await js(`palAll().map(p=>p.id)`)
await click('#palDel'); await sleep(200)
// it asks in the page core's dialog: the palette's name in the question, Remove Palette on the button (ui-template §10.11)
out.asked = await js(`(()=>{const d=document.querySelector('dialog.pc-dlg[open]');if(!d)return null;const a=[d.querySelector('h2').textContent,[...d.querySelectorAll('button')].map(b=>b.textContent).join('|')];d.querySelector('.pc-danger').click();return a})()`); await sleep(200)
const mineAt = before.indexOf(await js(`palSel()`))
out.removed = await js(`!palAll().some(p=>p.name==='Mine')&&palAll().length===${before.length - 1}&&palSel()===palAll()[Math.min(${mineAt},palAll().length-1)].id`)
await click('#palList [data-id=original]'); out.locked = await js(`byId('palDel').disabled&&byId('palRen').disabled&&byId('palList').querySelector('[data-id=original] .plk')!==null`)
await shot(`palettes-plain-${W}-${TH}${TOUCH ? '-touch' : ''}`)
// a touch screen: each row at least 44 px high (ÖNERİ-289)
out.rowHeight = await js(`Math.round(byId('palList').querySelector('.prow').getBoundingClientRect().height)`)
// contrast in this theme: the selected row's text and the radio mark on the row, the ring of the other rows on the page
out.contrast = await js(`(()=>{const r=byId('palList').querySelector('[aria-checked=true]'),o=byId('palList').querySelector('[aria-checked=false]'),bg=cssRgb(getComputedStyle(r).backgroundColor);
  return {text:Math.round(ctr(cssRgb(getComputedStyle(r).color),bg)*100)/100,mark:Math.round(ctr(cssRgb(getComputedStyle(r.querySelector('.prd')).borderTopColor),bg)*100)/100,
   ring:Math.round(ctr(cssRgb(getComputedStyle(o.querySelector('.prd')).borderTopColor),cssRgb(getComputedStyle(o).backgroundColor==='rgba(0, 0, 0, 0)'?getComputedStyle(byId('palList')).backgroundColor:getComputedStyle(o).backgroundColor))*100)/100}})()`)
// the choice stays with this file after a reload
const chosen = await js(`palSel()`)
await open(PLAIN); out.kept = (await js(`palSel()`)) === chosen

// 3 older data become palettes once: the browser's Set as Default (myColors) and this file's own change (FK colors)
await js(`(()=>{localStorage.setItem('myColors',JSON.stringify({light:['#abcdef']}));localStorage.setItem(FK('colors'),JSON.stringify({style:'dotted'}));localStorage.removeItem(FK('palette'));return 1})()`)
await open(PLAIN)
out.migrate = await js(`palAll().some(p=>p.name==='My Default Colors'&&p.light[0]==='#abcdef')&&palById(palSel()).name.startsWith('Colors of “')&&eff().style==='dotted'
  &&localStorage.getItem('myColors')===null&&localStorage.getItem(FK('colors'))===null`)

// 4 Reset All Settings: the palettes stay, the choices go (this file: Original again)
const n4 = await js(`PALS.length`)
await js(`SET.open('general');document.querySelector('.spm-reset').click();1`); await sleep(300); await js(`document.querySelector('dialog[open] .pc-danger').click();1`); await sleep(300)   // Reset All Settings… (the settings module's dialog)
out.reset = await js(`PALS.length===${n4}&&JSON.parse(localStorage.getItem('palettes')).length===${n4}&&localStorage.getItem('lastPalette')===null&&localStorage.getItem(FK('palette'))===null&&palSel()===(palById('pastel')?'pastel':'original')`)   // the default: Pastel when the app embedded it

// 5 another tab of this browser changes the palettes: this one follows (storage event)
const t2 = (await cdp('Target.createTarget', { url: 'file://' + APP })).result?.targetId
await sleep(1500)
await js(`(()=>{palSelect(PALS[0].id);return 1})()`)
const firstId = await js(`PALS[0].id`)
const sess = (await cdp('Target.attachToTarget', { targetId: t2, flatten: true })).result?.sessionId
const cdp2 = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params, sessionId: sess })) })
await cdp2('Runtime.evaluate', { expression: `(()=>{const p=PALS.find(x=>x.id===${JSON.stringify(firstId)});p[${JSON.stringify(K)}][0]='#0a0b0c';palWrite();return 1})()` }); await sleep(400)
out.storage = (await v('--c0')) === '#0a0b0c'
await cdp('Target.closeTarget', { targetId: t2 })

const exp = { appStart: true, appColor: true, select: true, keys: true, plainStart: true, copy: true, addRename: true, renamed: true, menu: true, taken: true, escKeeps: true, removed: true, locked: true, kept: true, migrate: true, reset: true, storage: true }
out.ok = Object.entries(exp).every(([k, x]) => out[k] === x) && JSON.stringify(out.asked) === JSON.stringify(['Remove color palette “Mine”?', 'Cancel|Remove Palette']) && out.addName === 'Original copy 2' && (!TOUCH || out.rowHeight >= 44)
  && out.tile.h >= 44 && out.tile.aa >= 13 && out.tile.tn >= 12 && out.contrast.text >= 7 && out.contrast.mark >= 4.5 && out.contrast.ring >= 4.5
console.log(JSON.stringify(out))
process.exit(0)
