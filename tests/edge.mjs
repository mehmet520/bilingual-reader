// edge.mjs - the hidden browser of the page tests, the same for all of them (headless Edge with a throwaway profile, over the Chrome
// DevTools Protocol). What a test finds does not depend on the machine:
//  - the size of the page is set in the page before it loads (Emulation.setDeviceMetricsOverride), never through the window: the window
//    is kept inside the screen (small on a CI runner) and is at least 500 px wide, so --window-size=390 gave a page of 492 px;
//  - loaded() waits for the page itself (the scripts have run, the contents module has started, fonts, two frames), not for a fixed time;
//  - until(expression) waits for a state: the way to wait after an action. frames() waits until what was due has run and is drawn. sleep(ms) is real
//    time in the page, only where time itself is measured or where nothing may have happened after it;
//  - animations run, whatever the machine's Reduce Motion says (on a GitHub runner it is on); a test of Reduce Motion asks for it itself.
// The browser and its profile go with the test, however it ends (done, failed, an error, the time limit, Ctrl C, SIGTERM, SIGKILL): keeper().
// EDGE_MOTION=reduce: every test with Reduce Motion on. EDGE_BIN: another program to start in place of Edge; EDGE_RATE=4: the page's processor
// four times slower (to try a slow machine here); EDGE_LIMIT: seconds a test may take (600).
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { join } from 'node:path'

const EDGE = process.env.EDGE_BIN || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
const LIMIT = +(process.env.EDGE_LIMIT || 600)
export const wait = (ms) => new Promise((r) => setTimeout(r, ms)) // real time, outside the page
const stopTest = (why) => {
  console.log(JSON.stringify({ ok: false, failed: [why] }))
  process.exit(1)
}

// A small shell in a session of its own that waits for the end of its input. The system closes that input when this process is gone, also after a
// SIGKILL, which no handler here could see; then it ends the browser (its process group) and removes the folders. What it ends stands in its
// environment, not on its command line: a search for the profile's path finds only browsers.
function keeper(pid, folders) {
  const script = `read -r _; kill -KILL -- "-$KEEP_PID"; for i in 1 2 3 4 5; do printf '%s\\n' "$KEEP_FOLDERS" | while IFS= read -r d; do
    [ -n "$d" ] && /bin/rm -rf -- "$d"; done; sleep 0.5; printf '%s\\n' "$KEEP_FOLDERS" | while IFS= read -r d; do [ ! -e "$d" ] || exit 1; done && break; done`
  const sh = spawn('/bin/sh', ['-c', script], {
    detached: true,
    stdio: ['pipe', 'ignore', 'ignore'],
    env: { PATH: '/usr/bin:/bin', KEEP_PID: String(pid), KEEP_FOLDERS: folders.join('\n') }
  })
  sh.unref()
  sh.stdin.unref()
}

// width, height, scale: the page's; args: further switches; clean: folders to remove at the end; onEvent: gets every event of the page
export async function openEdge({ width = 1280, height = 900, scale = 1, args = [], clean = [], onEvent = () => {} } = {}) {
  const prof = mkdtempSync(join(tmpdir(), 'page-edge-'))
  // the browser takes a free port and writes it into its profile: runs side by side never share one; the real home: no keychain prompt
  const switches = ['--headless=new', '--disable-component-update', '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--use-mock-keychain']
  switches.push('--password-store=basic', '--no-first-run', '--window-size=800,600', ...args, 'about:blank')
  const edge = spawn(EDGE, switches, { stdio: 'ignore', detached: true, env: { ...process.env, HOME: userInfo().homedir } })
  keeper(edge.pid, [prof, ...clean])
  process.on('exit', () => {
    try {
      process.kill(-edge.pid, 'SIGKILL')
    } catch {}
    spawnSync('/bin/rm', ['-rf', prof, ...clean])
  })
  setTimeout(() => stopTest(`the test did not end in ${LIMIT} s`), LIMIT * 1000).unref()
  let ws
  for (let i = 0; i < 300 && !ws; i++) {
    try {
      const port = +readFileSync(join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]
      const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page')
      if (page) ws = new WebSocket(page.webSocketDebuggerUrl)
    } catch {}
    if (!ws) await wait(100)
  }
  if (!ws) stopTest('the browser did not start in 30 s')
  if (ws.readyState !== 1) await new Promise((r) => (ws.onopen = r))
  ws.onclose = () => stopTest('the browser ended before the test')
  const pending = new Map()
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data)
    if (d.id && pending.has(d.id)) {
      pending.get(d.id)(d)
      pending.delete(d.id)
    } else if (d.method) onEvent(d)
  }
  let id = 0
  const send = (method, params = {}, sessionId) =>
    new Promise((r) => {
      const i = ++id
      pending.set(i, r)
      ws.send(JSON.stringify({ id: i, method, params, sessionId }))
    })
  // each Emulation.setEmulatedMedia replaces the one before it whole: the motion setting is put into every one that names none
  const motion = { name: 'prefers-reduced-motion', value: process.env.EDGE_MOTION || 'no-preference' }
  const withMotion = ({ features = [], ...media }) => ({ ...media, features: [...(features.some((f) => f.name === motion.name) ? [] : [motion]), ...features] })
  const cdp = (method, params = {}, sessionId) => send(method, method === 'Emulation.setEmulatedMedia' ? withMotion(params) : params, sessionId)
  const js = async (expression, session) => {
    const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, session)
    const x = r.result?.exceptionDetails // the error's own text first ("TypeError: … at <anonymous>:3:177"), then the expression's beginning: which check it was
    const said = x && String(x.exception?.description || x.exception?.value || x.text)
    return x ? `EXC ${said}`.replace(/\s+/g, ' ').slice(0, 300) + ' in: ' + expression.slice(0, 80) : r.result?.result?.value
  }
  // the page's size; without arguments the test's own again
  const view = (w = width, h = height, mobile = false, dpr = scale) =>
    cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile })
  // a hidden page draws no frames: 1 s
  const FRAMES = `new Promise(r=>{setTimeout(r,1000);requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(r)))})`
  const frames = (session) => js(FRAMES, session)
  // a timer of the page that was due earlier has fired and two frames are drawn when it returns, on a slow machine too
  const sleep = async (ms) => {
    const r = await js(`new Promise(r=>setTimeout(r,${ms})).then(()=>${FRAMES}).then(()=>1)`)
    if (r !== 1) await wait(ms)
  }
  // waits until the expression is true in the page (its value comes back); after the time limit it says the last value and gives it back: the check
  // that follows fails
  const until = async (expr, ms = 20000, session) => {
    const end = Date.now() + ms
    let v
    do {
      v = await js(expr, session)
      if (v && !String(v).startsWith('EXC ')) return v
      await wait(20)
    } while (Date.now() < end)
    console.error(`until: not true after ${ms} ms: ${expr.slice(0, 160)} (last value: ${String(JSON.stringify(v)).slice(0, 300)})`)
    return v
  }
  // waits for a new document (after go(), a reload or a link) and until its page has started
  let doc = 0
  const STARTED = `location.protocol!=='about:'&&document.readyState==='complete'&&typeof SET!=='undefined'&&typeof PC!=='undefined'
    &&(typeof CP==='undefined'||!CP||!!document.querySelector('.cpm-panel'))`
  const loaded = async () => {
    await until(`performance.timeOrigin!==${doc}&&${STARTED}`, 60000)
    await js(`document.fonts.ready.then(()=>${FRAMES}).then(()=>1)`)
    doc = await js('performance.timeOrigin')
  }
  const go = async (file) => {
    await cdp('Page.navigate', { url: /^(file|http):/.test(file) ? file : 'file://' + file })
    await loaded()
  }
  await cdp('Runtime.enable')
  await cdp('Page.enable')
  await cdp('Emulation.setEmulatedMedia')
  await view()
  if (process.env.EDGE_RATE) await cdp('Emulation.setCPUThrottlingRate', { rate: +process.env.EDGE_RATE })
  return { cdp, js, view, sleep, frames, until, loaded, go, edge, ws }
}

// the result line of a test, the failed checks first with what they found: a message cut short (an annotation on GitHub) still names them
export function report(out, failed) {
  const first = Object.fromEntries(failed.map((k) => [k, out[k] ?? null]))
  console.log(JSON.stringify({ ok: !failed.length, failed, ...first, ...out, ok: !failed.length, failed }))
  process.exit(0)
}
