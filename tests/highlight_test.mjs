// highlight_test.mjs - the read-aloud highlight on each of the 12 sentence colours, light and dark (headless Edge, CDP).
// For every colour one sentence is highlighted as the player does (ttsHi), one pixel of the highlight is read from a
// screenshot and the text's contrast on it is computed. Prints one JSON line: {"light": [...12], "dark": [...12]} with
// {c, rgb, contrast} per colour, then "editor": the page's own colour settings (change, order, kept after a reload, Reset).
// Usage: node highlight_test.mjs <reading-file.html> [folder for screenshots]
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { inflateSync } from 'node:zlib'

const FILE = resolve(process.argv[2]), SHOTS = process.argv[3]
const EDGE = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
const PORT = 9800 + Math.floor(Math.random() * 150)
const prof = mkdtempSync(join(tmpdir(), 'hl-edge-'))
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, '--use-mock-keychain',
  '--window-size=1100,900', '--no-first-run', '--force-device-scale-factor=1', `file://${FILE}`], { stdio: 'ignore', detached: true })
const stop = () => { try { process.kill(-edge.pid, 'SIGKILL') } catch {} ; spawnSync('/bin/rm', ['-rf', prof]) }
process.on('exit', stop)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ws, id = 0
const pending = new Map()
for (let i = 0; i < 60 && !ws; i++) {
  try { const p = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); break } } catch {}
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
const out = {}
for (const mode of ['light', 'dark']) {
  await js(`document.querySelector('#themebox [data-mode="${mode}"]').click(); setCol('s'); 1`)
  await sleep(300)
  const res = []
  for (let c = 0; c < 12; c++) {
    // a sentence of this colour inside a paragraph of several sentences (drawn as boxes) in the main language
    const ok = await js(`(()=>{const e=[...document.querySelectorAll('.v.on span.s[data-c="${c}"]')].find(x=>x.parentElement.querySelectorAll('span.s').length>1);
      if(!e)return false;e.scrollIntoView({block:'center'});ttsHi({el:e});window.__e=e;return true;})()`)
    await sleep(400)
    const r = ok && await js(`(()=>{const b=hlBox[0];if(!b)return null;const q=b.getBoundingClientRect(),w=parseFloat(getComputedStyle(root).getPropertyValue('--spw'))||2;
      const m=getComputedStyle(window.__e).color.match(/[0-9.]+/g).map(Number);return {x:q.left+q.width/2+scrollX,y:q.top+w+1+scrollY,fg:m.slice(0,3),bg:getComputedStyle(window.__e.closest('[data-p]')).backgroundColor,own:'${c}'};})()`)
    if (!r) { res.push({ c, missing: true }); continue }
    const px = await pixel(Math.round(r.x), Math.round(r.y))
    if (SHOTS && c === 3) await shot(`highlight-pink-${mode}`)
    res.push({ c, rgb: '#' + px.map((v) => v.toString(16).padStart(2, '0')).join(''), contrast: contrast(px, r.fg) })
  }
  out[mode] = res
}
await js('ttsHi(null)')
// The page's own colour settings: a colour, its order, the highlight; kept for this file after a reload; Reset
await js(`document.querySelector('#themebox [data-mode="light"]').click(); 1`)
const v = (k) => js(`getComputedStyle(root).getPropertyValue('${k}').trim()`)
const d0 = await v('--c0')
await js(`(()=>{byId('palbox').open=true;palShow();const i=byId('sws').children[0].lastChild;i.value='#123456';i.dispatchEvent(new Event('input'));palMove('light',0,11);
  byId('hiFill').value='#ff0000';byId('hiOp').value=100;byId('hiFill').dispatchEvent(new Event('input'));byId('hiS').value='dashed';byId('hiS').dispatchEvent(new Event('change'));return 1})()`)
const a1 = [await v('--c11'), await v('--spf'), await js(`getComputedStyle(document.querySelector('.hlb')||document.body).outlineStyle`)]
await cdp('Page.reload'); await sleep(1500)
const a2 = [await v('--c11'), await v('--spf')]
if (SHOTS) {
  await js(`(()=>{setCol('s');byId('menubtn').click();byId('palbox').open=true;palShow();byId('palbox').scrollIntoView({block:'center'});return 1})()`); await sleep(400); await shot('page-edit-colours')
  await js(`(()=>{byId('menubtn').click();document.body.classList.add('player');byId('pset').hidden=false;const e=[...document.querySelectorAll('.v.on span.s[data-c="3"]')][1];e.scrollIntoView({block:'center'});ttsHi({el:e});return 1})()`)
  await sleep(500); await shot('page-highlight-settings')
}
await js(`(()=>{byId('palreset').click();byId('hiReset').click();return 1})()`)
const a3 = [await v('--c0'), await v('--spf'), await js(`localStorage.getItem(FK('colors'))`)]
out.editor = { ok: a1[0] === '#123456' && a1[1] === '#ff0000ff' && a2[0] === '#123456' && a2[1] === '#ff0000ff' && a3[0] === d0 && a3[2] === null, a1, a2, a3, d0 }
console.log(JSON.stringify(out))
process.exit(0)
