// contents_panel_test.mjs - the reading page's Contents (the contents module icindekiler-modulu, CP; ui-template.md 2; headless Edge
// with a throwaway profile, mock engine): one ☰ (no ⌄ peek button) opens the panel in its last state; 📌 Keep Sidebar Open in its head
// switches between Keep Open (beside the text, ⌃ ⌘ S, remembered) and Peek (over the text, C; closes on a chosen text, a click on the
// text, Esc); in a narrow window only Peek; the notices are the page core's (the Notices setting, ▶ drawn as the page's icon); the
// page's stored Keep Open choice ("navKeep") is carried over once. Usage: node contents_panel_test.mjs <repo> [folder for screenshots]
//   -> last line JSON {"ok": bool, "failed": [...]}
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const K = resolve(process.argv[2]), SHOTS = process.argv[3]
const T = mkdtempSync(join(tmpdir(), 'contents-page-'))
const PY = process.env.OKUMA_PYTHON || join(process.env.HOME, 'Agent-Works/00_Ortak/python3')
const env = { ...process.env, OKUMA_CACHE: 'off', OKUMA_SESSIZ: '1', OKUMA_UI_LANG: 'en' }
writeFileSync(join(T, 's.md'), '# Erstes Kapitel\n\n## Erster Text\n\nHeute lernen wir eine neue Sprache.\n\n## Zweiter Text\n\nWir spielen im Garten.\n\n# Zweites Kapitel\n\n## Dritter Text\n\nDie Kinder malen Bilder.\n')
spawnSync(PY, [join(K, 'make_reader.py'), join(T, 's.md'), '--hedef', join(T, 'o'), '--engine', 'mock', '--fallback', 'none'], { env, encoding: 'utf8', timeout: 300000 })
const FILE = join(T, 'o', readdirSync(join(T, 'o')).find((f) => f.endsWith('.html')))
const EDGE = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
const port = () => +readFileSync(join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]   // the browser takes a free port (--remote-debugging-port=0) and writes it into its profile: runs side by side never share one
const prof = mkdtempSync(join(tmpdir(), 'cp-edge-'))
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=0`, `--user-data-dir=${prof}`, '--use-mock-keychain', '--window-size=1280,860', '--no-first-run', '--force-device-scale-factor=1',
  '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', `file://${FILE}`], { stdio: 'ignore', detached: true })
process.on('exit', () => { try { process.kill(-edge.pid, 'SIGKILL') } catch {}; spawnSync('/bin/rm', ['-rf', prof, T]) })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let ws, id = 0; const pend = new Map()
for (let i = 0; i < 60 && !ws; i++) { try { const p = (await (await fetch(`http://127.0.0.1:${port()}/json`)).json()).find((t) => t.type === 'page'); if (p) ws = new WebSocket(p.webSocketDebuggerUrl) } catch {}; await sleep(200) }
if (!ws) { console.log('{"ok": false, "failed": ["no Edge"]}'); process.exit(1) }
if (ws.readyState !== 1) await new Promise((r) => (ws.onopen = r))
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id) } }
const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
const js = async (e) => { const r = await cdp('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); return r.result?.exceptionDetails ? 'EXC ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300) : r.result?.result?.value }
const shot = async (n) => { if (SHOTS) writeFileSync(join(SHOTS, n + '.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')) }
const key = async (k, mods = 0, code) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: k, code: code || (k.length === 1 ? 'Key' + k.toUpperCase() : k), text: type === 'keyDown' && !(mods & 6) && k.length === 1 ? k : undefined, modifiers: mods, windowsVirtualKeyCode: k === 'Escape' ? 27 : k.toUpperCase().charCodeAt(0) }); await sleep(250) }
await sleep(1500)
const st = `[CP.state(),document.querySelector('.cpm-keep')?.getAttribute('aria-pressed'),(b=>!b||b.offsetParent===null)(document.querySelector('.cpm-keep')),SET.get('contentsKeep')]`
const out = {}
out.start = await js(st)
// one ☰: the module fills #navbtn; no ⌄ peek button of the page's own any more
out.oneButton = await js(`[!!document.getElementById('navbtn')?.querySelector('svg'),!document.getElementById('navpeek'),document.querySelectorAll('header button[aria-controls="'+document.querySelector('.cpm-panel').id+'"]').length]`)
out.header = await js(`(()=>{const h=document.querySelector('.cpm-panel .cpm-hd');return [h.querySelector('h2')?.textContent,[...h.querySelectorAll('.cpm-right button')].filter(b=>b.offsetParent).map(b=>b.className.replace('cpm-btn ',''))]})()`)
await shot('contents-kept')
out.pinToPeek = await js(`(()=>{document.querySelector('.cpm-keep').click();return ${st}})()`)
await shot('contents-peek')
out.outside = await js(`(async()=>{const m=document.querySelector('main p');const r=m.getBoundingClientRect();const o={bubbles:true,clientX:r.right-4,clientY:r.top+4,button:0,pointerId:1,isPrimary:true};m.dispatchEvent(new PointerEvent('pointerdown',o));m.dispatchEvent(new PointerEvent('pointerup',o));m.dispatchEvent(new MouseEvent('click',{...o,detail:1}));await new Promise(r=>setTimeout(r,400));return ${st}})()`)
await key('c'); out.cKey = await js(st)
out.link = await js(`(async()=>{document.querySelectorAll('.cpm-panel a.cpm-a')[1].click();await new Promise(r=>setTimeout(r,600));return ${st}})()`)
await key('s', 2 | 4); out.ctrlCmdS = await js(st)
out.close = await js(`(async()=>{document.querySelector('.cpm-panel .cpm-x').click();await new Promise(r=>setTimeout(r,400));return ${st}})()`)
out.button = await js(`(async()=>{document.getElementById('navbtn').click();await new Promise(r=>setTimeout(r,400));return ${st}})()`)
out.esc = await js(`(async()=>{document.querySelector('.cpm-keep').click();await new Promise(r=>setTimeout(r,300));return ${st}})()`)
await key('Escape'); out.esc = [out.esc, await js(st)]
// notices: the page core's (4 s + 0.4 s a word; Settings > General > Notices: Longer twice as long, Until Closed stays)
out.notice = await js(`(()=>{const r=[];r.push(note('one two three').ms);SET.set('notices','longer');r.push(note('one two three').ms);
  SET.set('notices','closed');r.push(String(note('x').ms));SET.set('notices','standard');const n=note('a');r.push(!!n.el.closest('.pc-ns'));n.close();return r})()`)
out.icons = await js(`(()=>{const n=note('Press ▶ again.'),t=n.el.querySelector('.pc-nt');return [t.querySelector('use')?.getAttribute('href'),t.querySelector('.sr')?.textContent,t.textContent.includes('▶')]})()`)
await cdp('Emulation.setDeviceMetricsOverride', { width: 800, height: 860, deviceScaleFactor: 1, mobile: false }); await sleep(600)
out.narrow = await js(`(async()=>{const a=${st};document.getElementById('navbtn').click();await new Promise(r=>setTimeout(r,400));return [a,${st}]})()`)
await shot('contents-narrow-peek')
// the page's own earlier Keep Open choice is carried over once into the module's row
out.migrate = await js(`(async()=>{localStorage.clear();localStorage.setItem('navKeep','0');location.reload();return 1})()`); await sleep(1800)
out.migrate = await js(`[SET.get('contentsKeep'),localStorage.getItem('reading-page.migrated:navKeep')]`)
const checks = {
  icons: JSON.stringify(out.icons) === JSON.stringify(['#i-play', 'Play', false]),
  notice: JSON.stringify(out.notice) === JSON.stringify([5200, 10400, 'Infinity', true]),
  start: JSON.stringify(out.start) === JSON.stringify(['kept', 'true', false, true]),
  oneButton: JSON.stringify(out.oneButton) === JSON.stringify([true, true, 1]),
  header: out.header?.[0] === 'Contents' && JSON.stringify(out.header?.[1]) === JSON.stringify(['cpm-keep', 'cpm-x']),
  pinToPeek: out.pinToPeek?.[0] === 'peek' && out.pinToPeek?.[1] === 'false' && out.pinToPeek?.[3] === false,
  outside: out.outside?.[0] === '',
  cKey: out.cKey?.[0] === 'peek',
  link: out.link?.[0] === '',
  ctrlCmdS: out.ctrlCmdS?.[0] === 'kept' && out.ctrlCmdS?.[3] === true,
  close: out.close?.[0] === '' && out.close?.[3] === true,
  button: out.button?.[0] === 'kept',
  esc: out.esc?.[0]?.[0] === 'peek' && out.esc?.[1]?.[0] === '',
  narrow: out.narrow?.[0]?.[0] === '' && out.narrow?.[1]?.[0] === 'peek' && out.narrow?.[1]?.[2] === true,
  migrate: out.migrate?.[0] === false && out.migrate?.[1] === '1' }
out.failed = Object.keys(checks).filter((k) => !checks[k]); out.ok = !out.failed.length
console.log(JSON.stringify(out)); process.exit(0)
