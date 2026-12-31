// edge.mjs - the hidden browser of the page tests, the same for all of them (headless Edge with a throwaway profile, over the Chrome
// DevTools Protocol). What a test finds does not depend on the machine:
//  - the size of the page is set in the page before it loads (Emulation.setDeviceMetricsOverride), never through the window: the window
//    is kept inside the screen (small on a CI runner) and is at least 500 px wide, so --window-size=390 gave a page of 492 px;
//  - loaded() waits for the page itself (the scripts have run, the contents module has started, fonts, two frames), not for a fixed time;
//  - sleep(ms) runs in the page: a timer of the page that was due earlier has fired and two frames are drawn when it returns, on a slow
//    machine too; until(expression) waits for a state;
//  - animations run, whatever the machine's Reduce Motion says (on a GitHub runner it is on); a test of Reduce Motion asks for it itself.
// EDGE_MOTION=reduce: every test with Reduce Motion on. EDGE_BIN: another program to start in place of Edge; EDGE_RATE=4: the page's processor four times slower (to try a slow machine here).
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { join } from 'node:path'

const EDGE = process.env.EDGE_BIN || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
export const wait = (ms) => new Promise((r) => setTimeout(r, ms))   // real time, outside the page

// width, height, scale: the page's; args: further switches; clean: folders to remove at the end; onEvent: gets every event of the page
export async function openEdge({ width = 1280, height = 900, scale = 1, args = [], clean = [], onEvent = () => {} } = {}) {
  const prof = mkdtempSync(join(tmpdir(), 'page-edge-'))
  // the browser takes a free port and writes it into its profile: runs side by side never share one; the real home: no keychain prompt
  const edge = spawn(EDGE, ['--headless=new', '--disable-component-update', '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--use-mock-keychain', '--password-store=basic', '--no-first-run',
    '--window-size=800,600', ...args, 'about:blank'], { stdio: 'ignore', detached: true, env: { ...process.env, HOME: userInfo().homedir } })
  process.on('exit', () => { try { process.kill(-edge.pid, 'SIGKILL') } catch {} ; spawnSync('/bin/rm', ['-rf', prof, ...clean]) })
  let ws, id = 0; const pending = new Map()
  for (let i = 0; i < 300 && !ws; i++) {
    try { const port = +readFileSync(join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]
      const p = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); if (p) ws = new WebSocket(p.webSocketDebuggerUrl) } catch {}
    if (!ws) await wait(100)
  }
  if (!ws) { console.log('{"ok": false, "failed": ["the browser did not start in 30 s"]}'); process.exit(1) }
  if (ws.readyState !== 1) await new Promise((r) => (ws.onopen = r))
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id) } else if (d.method) onEvent(d) }
  const send = (method, params = {}, sessionId) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params, sessionId })) })
  // each Emulation.setEmulatedMedia replaces the one before it whole: the motion setting is put into every one that names none
  const motion = { name: 'prefers-reduced-motion', value: process.env.EDGE_MOTION || 'no-preference' }
  const cdp = (method, params = {}, sessionId) => send(method, method !== 'Emulation.setEmulatedMedia' ? params
    : { ...params, features: [...((params.features || []).some((f) => f.name === motion.name) ? [] : [motion]), ...(params.features || [])] }, sessionId)
  const js = async (expression, session) => { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, session)
    const x = r.result?.exceptionDetails   // the error's own text first ("TypeError: … at <anonymous>:3:177"), then the expression's beginning: which check it was
    return x ? ('EXC ' + (x.exception?.description || x.exception?.value || x.text)).replace(/\s+/g, ' ').slice(0, 300) + ' in: ' + expression.slice(0, 80) : r.result?.result?.value }
  // the page's size; without arguments the test's own again
  const view = (w = width, h = height, mobile = false, dpr = scale) => cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile })
  const FRAMES = `new Promise(r=>{setTimeout(r,1000);requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(r)))})`   // a hidden page draws none: 1 s
  const sleep = async (ms) => { const r = await js(`new Promise(r=>setTimeout(r,${ms})).then(()=>${FRAMES}).then(()=>1)`); if (r !== 1) await wait(ms) }
  // waits until the expression is true in the page (its value comes back); after the time limit the last value, and the check that follows fails
  const until = async (expr, ms = 20000, session) => { const end = Date.now() + ms; let v
    do { v = await js(expr, session); if (v && !String(v).startsWith('EXC ')) return v; await wait(50) } while (Date.now() < end)
    console.error('until: still not true after ' + ms + ' ms: ' + expr.slice(0, 160)); return v }
  // waits for a new document (after go(), a reload or a link) and until its page has started
  let doc = 0
  const loaded = async () => {
    await until(`performance.timeOrigin!==${doc}&&location.protocol==='file:'&&document.readyState==='complete'&&typeof SET!=='undefined'&&typeof PC!=='undefined'&&(typeof CP==='undefined'||!CP||!!document.querySelector('.cpm-panel'))`, 60000)
    await js(`document.fonts.ready.then(()=>${FRAMES}).then(()=>1)`); doc = await js('performance.timeOrigin') }
  const go = async (file) => { await cdp('Page.navigate', { url: file.startsWith('file:') ? file : 'file://' + file }); await loaded() }
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Emulation.setEmulatedMedia'); await view()
  if (process.env.EDGE_RATE) await cdp('Emulation.setCPUThrottlingRate', { rate: +process.env.EDGE_RATE })
  return { cdp, js, view, sleep, until, loaded, go, edge, ws }
}

// the result line of a test, the failed checks first with what they found: a message cut short (an annotation on GitHub) still names them
export function report(out, failed) {
  const first = Object.fromEntries(failed.map((k) => [k, out[k] ?? null]))
  console.log(JSON.stringify({ ok: !failed.length, failed, ...first, ...out, ok: !failed.length, failed })); process.exit(0)
}
