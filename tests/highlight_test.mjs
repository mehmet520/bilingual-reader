// highlight_test.mjs - the read-aloud highlight on each of the 12 sentence colours, light and dark (headless Edge, CDP).
// For every colour one sentence is highlighted as the player does (ttsHi), one pixel of the highlight is read from a
// screenshot and the text's contrast on it is computed. Prints one JSON line: {"light": [...12], "dark": [...12]} with
// {c, rgb, contrast} per colour, then "editor": the page's own colour settings (change, order, kept after a reload, Reset).
// Usage: node highlight_test.mjs <reading-file.html> [folder for screenshots]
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
const out = {}
// the Contents panel closed: at 1100 px the text has the whole width, as in the measurements this test was made with
await js('CP.close();1'); await sleep(300)
const SETP = `window.__set=o=>{if(!Object.keys(o).length){palSelect('original');return;}let t=PALS.find(p=>p.id==='t');if(!t){t={id:'t',name:'Test'};PALS.push(t);}Object.assign(t,pvals(CF),o);palWrite();palSelect('t');};`
const setCU = (o) => js(`(()=>{${SETP}__set(${JSON.stringify(o)});return 1})()`)
// one sentence of colour c (several sentences in its paragraph: drawn as boxes) highlighted; its box, text and the pixels
async function measure(c) {
  const ok = await js(`(()=>{const e=[...document.querySelectorAll('.v.on span.s[data-c="${c}"]')].find(x=>x.parentElement.querySelectorAll('span.s').length>1);
    if(!e)return false;e.scrollIntoView({block:'center'});ttsHi({el:e});window.__e=e;return true;})()`)
  await sleep(350)
  // the frame (one SVG path around the sentence's lines): its top edge lies inside the sentence's first line box, never above it
  const r = ok && await js(`(()=>{const e=window.__e,L=e.getClientRects()[0],b=hlBox.find(x=>x.classList.contains('hlb')),f=hlBox.find(x=>x.classList.contains('hlf')),t=e.getClientRects()[0];
    const pb=b.querySelector('.hfl').getBoundingClientRect(),fr=f&&f.querySelector('.hfr'),q=fr?fr.getBoundingClientRect():pb,w=fr?+fr.getAttribute('stroke-width'):0,da=fr?fr.getAttribute('stroke-dasharray'):null;
    const st=!fr?'none':!da?'solid':da.split(' ')[0]===da.split(' ')[1]?'dotted':'dashed';
    return {x:Math.max(pb.left,L.left)+(Math.min(pb.right,L.right)-Math.max(pb.left,L.left))/2+scrollX,top:pb.top+scrollY,lineTop:L.top+scrollY,ftop:q.top+scrollY,left:q.left+scrollX,mid:pb.top+Math.min(pb.height,L.height)/2+scrollY,ow:w,os:st,text:[t.left+scrollX,t.top+scrollY],
      fg:getComputedStyle(e).color.match(/[0-9.]+/g).slice(0,3).map(Number)};})()`)
  if (!r) return { c, missing: true }
  const fill = await pixel(Math.round(r.x), Math.round(r.top + (r.ow || 0) + 1.5)), outside = r.ow ? await pixel(Math.round(r.x), Math.floor(r.ftop)) : null
  // the fill is read in the sentence's first line (a sentence that wraps has a box wider than that line); the left side of the
  // frame (where the neighbouring sentence's colour hid it before) on the pixel the stroke's centre line covers most (a 1 px stroke on a fractional x is anti-aliased on both sides)
  const side = r.ow ? await pixel(Math.round(r.left - 0.5), Math.round(r.mid)) : null
  const hex = (p) => p && '#' + p.map((v) => v.toString(16).padStart(2, '0')).join('')
  return { c, rgb: hex(fill), contrast: contrast(fill, r.fg), outline: r.os + ' ' + r.ow, outside: hex(outside), side: hex(side), text: r.text.map(Math.round).join(','), inside: r.ftop >= r.lineTop - 0.6 }
}
const near = (a, b) => a && b && [1, 3, 5].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= 24)
for (const mode of ['light', 'dark']) {
  await js(`document.querySelector('.spm-theme [data-mode="${mode}"]').click(); setCol('s'); 1`)
  await sleep(300); await setCU({})
  const res = []
  for (let c = 0; c < 12; c++) { res.push(await measure(c)); if (SHOTS && c === 3) await shot(`highlight-pink-${mode}`) }
  // the frame on the pink sentence: widths 1, 2, 4 and every style, Dashed first (Solid after Dashed did not come back);
  // its top edge lies inside the sentence's line box (not on the line above), the text does not move
  const frames = []
  for (const style of ['dashed', 'dotted', 'solid', 'none']) for (const width of [1, 2, 4]) {
    await setCU({ style, width, frame: '#d01060' })
    const m = await measure(3)
    frames.push({ style, width, outline: m.outline, outside: m.outside, text: m.text, side: m.side, inside: m.inside, ok: (style === 'none' ? m.outline.startsWith('none') : m.outline === style + ' ' + width && m.inside) && (style !== 'solid' || (near(m.outside, '#d01060') && near(m.side, '#d01060'))) })
    if (SHOTS && width === 4 && style !== 'none') await shot(`frame-${style}-4px-${mode}`)
  }
  // a light fill in the dark theme and a dark fill in the light theme: Auto text stays readable (>= 7:1) on all 12 colours
  await setCU({ fill: mode === 'dark' ? '#fff3b0ff' : '#203040ff' })
  const opposite = []
  for (let c = 0; c < 12; c++) opposite.push(await measure(c))
  if (SHOTS) await shot(`highlight-opposite-fill-${mode}`)
  await setCU({})
  out[mode] = { colours: res, frames, textMoved: new Set(frames.map((f) => f.text)).size > 1, opposite }
}
await js('ttsHi(null)')
// The page's own colour settings: a colour, its order (the dark colours edited from the light theme), the highlight; Original
// stays: the change goes into "Original copy", this file's palette after a reload; back to Original and to the copy; the marks switch
await js(`document.querySelector('.spm-theme [data-mode="light"]').click(); 1`)
const v = (k) => js(`getComputedStyle(root).getPropertyValue('${k}').trim()`)
const d0 = await v('--c0')
await js(`(()=>{palSelect('original');byId('palbox').open=true;palK='light';palShow();const i=byId('sws').children[0].querySelector('input');i.value='#123456';i.dispatchEvent(new Event('input'));palMove('light',0,11);
  byId('palmode').querySelector('[data-k="dark"]').click();const j=byId('sws').children[1].querySelector('input');j.value='#222244';j.dispatchEvent(new Event('input'));
  byId('hiFill').value='#ff0000';byId('hiOp').value=100;byId('hiFill').dispatchEvent(new Event('input'));byId('hiS').value='dashed';byId('hiS').dispatchEvent(new Event('change'));return 1})()`)
const a1 = [await v('--c11'), await v('--spf'), await js(`eff().dark[1]`), await js(`palById(palSel()).name==='Original copy'&&palById('original').light[0]===CF.light[0]&&palById('original').fill==='auto'`)]
await cdp('Page.reload'); await sleep(1500)
const a2 = [await v('--c11'), await v('--spf')]
const copyId = await js(`palSel()`)
await js(`(()=>{palSelect('original');return 1})()`)
const a3 = [await v('--c0'), await js(`eff().fill`), await js(`byId('palDel').disabled`)]
await js(`(()=>{palSelect(${JSON.stringify(copyId)});return 1})()`)
const a4 = [await v('--c11'), await js(`eff().fill`)]
if (SHOTS) {
  await js(`(()=>{setCol('s');byId('menubtn').click();byId('palbox').open=true;palK='dark';palShow();byId('palbox').scrollIntoView({block:'center'});return 1})()`); await sleep(400); await shot('page-edit-colours')
  await js(`(()=>{document.body.classList.add('player');const e=[...document.querySelectorAll('.v.on span.s[data-c="3"]')][1];e.scrollIntoView({block:'center'});ttsHi({el:e});byId('pHi').scrollIntoView({block:'center'});return 1})()`)
  await sleep(500); await shot('page-highlight-settings')
}
// animation: Fade In by default; None stops it (saved in the palette as false), a named one is saved by name
out.anim = await js(`(()=>{const h=byId('hiAn'),set=v=>{h.value=v;h.dispatchEvent(new Event('change'));};const a=[document.body.classList.contains('hla-fade'),h.value];
  set('none');const b=[document.body.classList.contains('hla-none'),JSON.parse(localStorage.getItem('palettes')).find(p=>p.id===palSel()).anim];set('wipe');const c=JSON.parse(localStorage.getItem('palettes')).find(p=>p.id===palSel()).anim;
  set('fade');return a.concat(b,[c,h.options.length])})()`)
out.anim = { ok: JSON.stringify(out.anim) === JSON.stringify([true, 'fade', true, false, 'wipe', 6]), v: out.anim }
// marks: on by default; a click on a coloured sentence frames its counterpart; off: no frame
const m1 = await js(`(()=>{ttsHi(null);if(byId('two').getAttribute('aria-checked')!=='true')byId('two').click();setCol('s');const e=document.querySelector('.v.on p[data-p] span.s');e.click();return [document.body.classList.contains('marks'),document.querySelectorAll('.match').length,mates(e).length,e.parentElement.className,e.dataset.g,document.querySelectorAll('.v.side').length,document.body.className]})()`)
if (SHOTS) { await js(`(()=>{document.body.classList.remove('player');SET.close();const m=document.querySelector('.match');if(m)m.scrollIntoView({block:'center'});return 1})()`); await sleep(300); await shot('page-matching-sentence') }
const m2 = await js(`(()=>{byId('marks').click();const e=document.querySelector('.v.on p[data-p] span.s');e.click();return [document.body.classList.contains('marks'),document.querySelectorAll('.match').length]})()`)
await js(`(()=>{byId('marks').click();localStorage.removeItem('myColors');return 1})()`)
out.editor = { ok: a1[0] === '#123456' && a1[1] === '#ff0000ff' && a1[2] === '#222244' && a1[3] === true && a2[0] === '#123456' && a2[1] === '#ff0000ff'
  && a3[0] === d0 && a3[1] === 'auto' && a3[2] === true && a4[0] === '#123456' && a4[1] === '#ff0000ff', a1, a2, a3, a4, d0 }
out.marks = { ok: m1[0] === true && m1[1] > 0 && m2[0] === false && m2[1] === 0, m1, m2 }
// text on the 12 sentence colours in every theme (the sentence's own text colour against --c0..--c11)
out.palette = await js(`(()=>{palSelect('original');const r={},keep=root.dataset.theme,e=document.querySelector('.v.on p[data-p] span.s[data-c]');
  for(const th of ['ivory','original','paper','sepia','parchment','green','fresh','blue','night','quiet','gray','slate','calm','focus','ocean','forest']){if(th==='ivory')delete root.dataset.theme;else root.dataset.theme=th;
   const fg=cssRgb(getComputedStyle(e).color),all=[...Array(12).keys()].map(i=>Math.round(ctr(fg,cssRgb(cv('--c'+i)))*100)/100);r[th]=Math.min(...all);if(th==='night')r.nightAll=all.concat([hex2(fg)]);}
  if(keep)root.dataset.theme=keep;else delete root.dataset.theme;return r;})()`)
console.log(JSON.stringify(out))
process.exit(0)
