// sentence_groups_test.mjs - colours by sentence in a reading page with several texts (headless Edge, CDP): every text gets its
// sentence groups, light and dark. Usage: node sentence_groups_test.mjs <reading-file.html> [folder for screenshots]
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
  '--window-size=1100,900', '--no-first-run', '--force-device-scale-factor=1', `file://${FILE}`], { stdio: 'ignore', detached: true })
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
const out = {}
for (const mode of ['light', 'dark']) {
  await js(`document.querySelector('.spm-theme [data-mode="${mode}"]').click(); setCol('s'); 1`)
  await sleep(600)
  out[mode] = await js(`[...document.querySelectorAll('article')].map(a=>[a.querySelectorAll('.v.on p.has-s').length,a.querySelectorAll('.v.on .sm').length,
    a.querySelectorAll('.v.on span.s[data-g]').length])`)
  if (SHOTS) await shot(`colours-by-sentence-${mode}`)
  // the sentence read and its counterpart in the other column: both framed
  out[mode + 'Frame'] = await js(`(()=>{const e=document.querySelector('article .v.on p.sm span.s[data-g="1"]');e.scrollIntoView({block:'center'});ttsHi({el:e});
    const f=hlBox.filter(b=>b.classList.contains('hlf')),m=f.filter(b=>b.classList.contains('hlf2'));return [f.length-m.length,m.length,m[0]&&m[0].querySelector('.hfr')&&!m[0].querySelector('.hfr').getAttribute('stroke-dasharray')?'solid':'']})()`)
  await sleep(400)
  if (SHOTS) await shot(`highlight-both-columns-${mode}`)
  await js('ttsHi(null)')
}
out.ok = ['light', 'dark'].every((m) => out[m].length > 1 && out[m].every(([w, g, s]) => w === 0 || (g === w && s > 0)) && out[m + 'Frame'][0] > 0 && out[m + 'Frame'][1] > 0 && out[m + 'Frame'][2] === 'solid')
console.log(JSON.stringify(out))
process.exit(0)
