// contents_panel_test.mjs - the reading page's contents panel (ui-template.md 2; headless Edge with a throwaway profile, mock
// engine): Keep open (Contents button, ⌃ ⌘ S; beside the text, remembered) and Peek (⌄ or C; over the text; closes on a chosen
// text, a click on the text, Esc); the header with Collapse All on the left and 📌 Keep Sidebar Open (aria-pressed) on the right;
// in a narrow window only Peek (no 📌). Usage: node contents_panel_test.mjs <repo> [folder for screenshots]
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
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=0`, `--user-data-dir=${prof}`, '--use-mock-keychain', '--window-size=1280,860', '--no-first-run', '--force-device-scale-factor=1', `file://${FILE}`], { stdio: 'ignore', detached: true })
process.on('exit', () => { try { process.kill(-edge.pid, 'SIGKILL') } catch {}; spawnSync('/bin/rm', ['-rf', prof, T]) })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let ws, id = 0; const pend = new Map()
for (let i = 0; i < 60 && !ws; i++) { try { const p = (await (await fetch(`http://127.0.0.1:${port()}/json`)).json()).find((t) => t.type === 'page'); if (p) ws = new WebSocket(p.webSocketDebuggerUrl) } catch {}; await sleep(200) }
if (!ws) { console.log('{"ok": false, "failed": ["no Edge"]}'); process.exit(1) }
if (ws.readyState !== 1) await new Promise((r) => (ws.onopen = r))
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id) } }
const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
const js = async (e) => { const r = await cdp('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); return r.result?.exceptionDetails ? 'EXC ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300) : r.result?.result?.value }
const shot = async (n) => { if (SHOTS) writeFileSync(join(SHOTS, n + '.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')) }
await sleep(1500)
const st = `[document.body.classList.contains('nonav')?'closed':document.body.classList.contains('navover')?'peek':'kept',byId('navkeep').getAttribute('aria-pressed'),byId('navkeep').hidden,store.get('navKeep')]`
const out = {}
out.start = await js(st)
out.header = await js(`(()=>{const h=document.querySelector('nav .phd');return [h.children[0].id||h.children[0].tagName,h.children[1].id,[...h.querySelector('.phb').children].filter(b=>!b.hidden).map(b=>b.id),byId('foldall').hidden===(document.querySelectorAll('nav .mod').length<2),byId('foldall').textContent,document.querySelectorAll('nav .mod').length]})()`)
await shot('contents-kept')
out.pinToPeek = await js(`(()=>{byId('navkeep').click();return ${st}})()`)
await shot('contents-peek')
out.scrim = await js(`(()=>{byId('scrim').click();return ${st}})()`)
out.cKey = await js(`(()=>{document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'c',bubbles:true}));return ${st}})()`)
out.link = await js(`(async()=>{document.querySelectorAll('nav a[href^="#a"]')[1].click();await new Promise(r=>setTimeout(r,300));return ${st}})()`)
out.ctrlCmdS = await js(`(()=>{document.dispatchEvent(new KeyboardEvent('keydown',{key:'s',ctrlKey:true,metaKey:true,bubbles:true}));return ${st}})()`)
out.close = await js(`(()=>{byId('navx').click();return ${st}})()`)
out.button = await js(`(()=>{byId('navbtn').click();return ${st}})()`)
out.esc = await js(`(()=>{byId('navpeek').click();const a=${st};document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return [a,${st}]})()`)
// notices (ui-template.md 10.10): 4 s + 0.4 s a word, Longer twice, Until Closed stays; the time stops under the pointer, at least 3 s after
out.notice = await js(`(()=>{const n=byId('note'),r=[];note('one two three');r.push(NT.left);store.set('notices','longer');note('one two three');r.push(NT.left);
  store.set('notices','closed');note('x');r.push(String(NT.left));store.set('notices','standard');note('a');n.dispatchEvent(new MouseEvent('mouseenter'));r.push(NT.paused);
  NT.left=500;n.dispatchEvent(new MouseEvent('mouseleave'));r.push(NT.left);byId('notex').click();r.push(n.classList.contains('on'),!!byId('notices'));return r})()`)
out.icons = await js(`(()=>{note('Press ▶ again.');const t=byId('notet');return [t.querySelector('use')?.getAttribute('href'),t.querySelector('.sr')?.textContent,t.textContent.includes('▶')]})()`)
await cdp('Emulation.setDeviceMetricsOverride', { width: 800, height: 860, deviceScaleFactor: 1, mobile: false }); await sleep(500)
out.narrow = await js(`(()=>{const a=${st};byId('navbtn').click();return [a,${st}]})()`)
await shot('contents-narrow-peek')
const checks = {
  icons: JSON.stringify(out.icons) === JSON.stringify(['#i-play', 'Play', false]),
  notice: JSON.stringify(out.notice) === JSON.stringify([5200, 10400, 'Infinity', true, 3000, false, true]),
  start: JSON.stringify(out.start) === JSON.stringify(['kept', 'true', false, null]),
  header: JSON.stringify(out.header?.slice(0, 5)) === JSON.stringify(['navT', 'foldall', ['navkeep', 'navx'], true, 'Collapse All']),
  pinToPeek: JSON.stringify(out.pinToPeek) === JSON.stringify(['peek', 'false', false, '0']),
  scrim: out.scrim?.[0] === 'closed',
  cKey: out.cKey?.[0] === 'peek',
  link: out.link?.[0] === 'closed',
  ctrlCmdS: JSON.stringify(out.ctrlCmdS) === JSON.stringify(['kept', 'true', false, '1']),
  close: JSON.stringify(out.close) === JSON.stringify(['closed', 'false', false, '0']),
  button: JSON.stringify(out.button) === JSON.stringify(['kept', 'true', false, '1']),
  esc: out.esc?.[0]?.[0] === 'kept' && out.esc?.[1]?.[0] === 'kept',
  narrow: out.narrow?.[0]?.[0] === 'closed' && out.narrow?.[0]?.[2] === true && out.narrow?.[1]?.[0] === 'peek' }
out.failed = Object.keys(checks).filter((k) => !checks[k]); out.ok = !out.failed.length
console.log(JSON.stringify(out)); process.exit(0)
