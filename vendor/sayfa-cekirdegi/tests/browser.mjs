// browser.mjs - the browser of the modules' tests (and of any other page test): a headless Edge or Chrome (CHROME=<path> for another) with its own profile, no
// network, a port it chooses itself, ended with the test.
//   const B = await browser(), a = await B.tab('file://…'), b = await B.tab('file://…')      several open copies of a page: one profile, one storage
//   await a.js('expression'); await a.until('expression'); await a.tick(450); await a.reload(); a.cdp(method, params); await a.shot(file); a.errors
//
// The page's time. Inside the tab Date, performance.now, setTimeout and setInterval stand still and move only when the test says so: tick(450) lets 450 ms pass
// on the page - every timer due in them runs in its order, each at its own time, CSS animations and transitions move on with them - and takes about 20 ms. So a
// test that "waits" costs nothing, is the same on a fast and on a slow computer, and "after 450 ms nothing has opened" is exact, not a matter of luck.
//   tick(ms)       time passes, in every open tab of this browser; up to 100 ms (the pause after a key or a click) it is put together with what follows
//   await tick(ms) inside an expression of js(): the same in this tab. A promise that waits for a timer of the page comes too, but later: time goes on
//   js(e)          an error in the page ends the test, with the expression: a check never takes it for a value. fails(e): an error is what is asked for; gives its text back
//   until(e, ms)   for what no page timer brings (another tab's storage event, a native scroll, a file): asks until e is true and gives its value back; page time goes
//                  on meanwhile. After ms (20000) it writes the expression and the last value to stderr and gives that value back; the test then fails at its end, whatever its checks say.
//                  Expressions for it: SHOWN(selector), OPEN(selector), CLOSED(selector), STILL (no animation runs), STORED(part of a key, part of its value)
//   Of several browsers in one test all share the time. B.now() is that time outside the page; __clock.wait(promise) inside it holds the time until the test has answered
//   realNow()      inside js(): the real performance.now, to measure how fast something is or to keep the page busy (a loop that waits for Date.now() never ends)
//   sleep(ms)      real time that the page's clock goes along with: only where the browser itself needs it
//   browser({clock: false}) keeps the real clock: tick(ms) then really waits. browser({local: true}): pages the test itself serves (http://127.0.0.1) are reached.
// ENGINE=webkit: the same test in the engine of Safari, without Safari (webkit.mjs, macOS); what it cannot do there stands in that file (LIMITS, can()); WEBKIT here, for a check that differs
// EDGE_RATE=6: the page's processor six times slower; EDGE_MOTION=reduce: Reduce Motion on (off otherwise, whatever the machine says); EDGE_LIMIT: seconds a test may
// take (600). The browser and the folders go with the test, however it ends (an error, the limit, Ctrl C, SIGTERM, SIGKILL): keeper().
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
const OWN = join(homedir(), 'Agent-Works/00_Ortak/python3')
export const PYTHON = process.env.PYTHON || process.env.OKUMA_PYTHON || (existsSync(OWN) ? OWN : 'python3')
export const RATE = +(process.env.EDGE_RATE || 1)   // a limit for how long something may really take (realNow) is multiplied by it
export const WEBKIT = process.env.ENGINE === 'webkit'
// Safari's Tab goes to a link only with ⌥ (or with its setting “Press Tab to highlight each item on a webpage”): the modifier for a Tab that a link is to get
export const LINKS = WEBKIT ? 1 : 0
// can(limit, what) -> true, or false where this browser cannot do it (LIMITS of webkit.mjs): the check `what` is left out and named in the last line of report()
const LIMITS = WEBKIT ? (await import('./webkit.mjs')).LIMITS : {}, left = []
export { left as leftOut }   // for a test with a last line of its own
export const can = (limit, what) => { if (WEBKIT && !LIMITS[limit]) throw new Error('no such limit in webkit.mjs: ' + limit); if (WEBKIT) left.push(`${what} (${LIMITS[limit]})`); return !WEBKIT }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
// the time of every page whose clock stands still; owed: what is still to pass; others: the tab that has had it already
const tabs = new Set(); let time = Date.now(), owed = 0, others = null
const pass = async () => {
  const ms = owed, had = others; owed = 0; others = null
  if (ms) time = Math.max(time + ms, ...await Promise.all([...tabs].filter((t) => t !== had).map((t) => t.pass(ms, time + ms))))
}
export const sleep = async (ms) => { await wait(ms); owed += ms; await pass() }
// what an expression got in the page instead of a value
class Fault { constructor (text) { this.text = text } toJSON () { return 'error: ' + this.text } }
// a test that stops says so in its last line too (the error itself stands on stderr)
process.on('uncaughtExceptionMonitor', (e) => console.log(JSON.stringify({ ok: false, failed: ['the test stopped: ' + String(e?.message || e).slice(0, 400)] })))
// waits that came to nothing: a check after one of them may still hold by chance, or look at something else
const missed = []
process.on('exit', (code) => { if (!code && missed.length) { console.log(JSON.stringify({ ok: false, failed: missed.map((e) => 'waited in vain: ' + e) })); process.exitCode = 1 } })
export const SHOWN = (sel) => `(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e||!e.checkVisibility({visibilityProperty:true,opacityProperty:true}))return false;const b=e.getBoundingClientRect();return b.width>0&&b.height>0&&b.bottom>0&&b.right>0&&b.top<innerHeight&&b.left<innerWidth&&!document.getAnimations().some(a=>a.playState==='running'&&a.effect.target&&a.effect.target.contains(e))})()`
export const OPEN = (sel) => `(()=>{const e=document.querySelector(${JSON.stringify(sel)});return !!e&&(e.matches('dialog')?e.open:e.matches('[popover]')?e.matches(':popover-open'):e.checkVisibility())})()`
// how the names in `sel` stand in `box` -> what is wrong: [word, letters before the break] where a word is broken that is not broken so in `good` ('Wie-der-ho-lung Auf-ga-ben …'), [name, 'past the edge']
export const BROKEN = (sel, box, good) => `(()=>{const ok={},bad=[],R=document.createRange();for(const w of ${JSON.stringify(good)}.split(' ')){let n=0;ok[w.replace(/-/g,'')]=w.split('-').slice(0,-1).map(p=>n+=p.length)}
  for(const e of document.querySelectorAll(${JSON.stringify(sel)})){if(!e.getClientRects().length)continue;const t=document.createTreeWalker(e,4);let n;
    while((n=t.nextNode()))for(const w of n.data.matchAll(/\\p{L}{2,}/gu)){let y=null;for(let i=0;i<w[0].length;i++){R.setStart(n,w.index+i);R.setEnd(n,w.index+i+1);const r=[...R.getClientRects()].pop();if(!r)continue;if(y!==null&&r.top>y+3&&!(ok[w[0]]||[]).includes(i))bad.push([w[0],i]);y=r.top}}
    const p=e.closest(${JSON.stringify(box)}),a=e.getBoundingClientRect(),b=p.getBoundingClientRect();if(a.right>b.right+0.5||a.left<b.left-0.5||p.scrollWidth>p.clientWidth+1||e.scrollWidth>e.clientWidth+1)bad.push([e.textContent,'past the edge'])}return bad})()`
export const CLOSED = (sel) => `!${OPEN(sel)}`
export const STILL = `!document.getAnimations().some(a=>a.playState==='running'&&isFinite(a.effect.getComputedTiming().endTime))`
export const STORED = (key, part = '') => `Object.keys(localStorage).some(k=>k.includes(${JSON.stringify(key)})&&localStorage.getItem(k).includes(${JSON.stringify(part)}))`
// The page's clock: put into every new document before its own scripts (as source text, so it uses nothing from outside). It replaces Date, performance.now, setTimeout
// and setInterval; requestAnimationFrame stays the browser's. __clock(ms, floor) lets ms pass, at least up to the time `floor`, and answers the time then.
function pageClock (start) {
  if (window.__clock || window !== window.top) return   // a frame inside the page (an answer in a sandbox) keeps the browser's time: nobody would let time pass in it
  const RealDate = Date, frameOf = window.requestAnimationFrame.bind(window), realTimeout = window.setTimeout.bind(window)
  const visibility = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState').get   // a test may put its own over it
  let now = start, lastId = 0
  function FakeDate (...a) { return new.target ? (a.length ? new RealDate(...a) : new RealDate(now)) : new RealDate(now).toString() }
  Object.setPrototypeOf(FakeDate, RealDate); FakeDate.prototype = RealDate.prototype; FakeDate.prototype.constructor = FakeDate
  FakeDate.now = () => Math.floor(now); window.Date = FakeDate
  window.realNow = performance.now.bind(performance); performance.now = () => now - start

  const timers = new Map()
  const add = (f, ms, repeat, args) => {
    const id = ++lastId, wait = Math.max(1, +ms || 0)
    timers.set(id, { id, run: () => (typeof f === 'function' ? f.apply(window, args) : (0, eval)(f)), at: now + wait, every: repeat ? wait : 0 })
    return id
  }
  window.setTimeout = (f, ms, ...args) => add(f, ms, false, args)
  window.setInterval = (f, ms, ...args) => add(f, ms, true, args)
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(+id) }
  const nextUntil = (end) => { let t = null; for (const x of timers.values()) if (x.at <= end && (!t || x.at < t.at || (x.at === t.at && x.id < t.id))) t = x; return t }

  // what the browser itself is asked for (a file's text, the clipboard, IndexedDB, a lock) comes in its own time: page time waits for it
  let asked = 0, locks = 0
  const waited = (p) => { asked++; p.then(() => asked--, () => asked--); return p }
  const counted = (o, k) => { const real = o[k]; if (real) o[k] = function (...a) { return waited(real.apply(this, a)) } }
  for (const k of ['text', 'arrayBuffer']) counted(Blob.prototype, k)
  if (window.Clipboard) for (const k of ['writeText', 'readText']) counted(Clipboard.prototype, k)
  const countedDb = (o, k, ends) => {
    const real = o[k]
    o[k] = function (...a) { const q = real.apply(this, a); let open = true; asked++; for (const e of ends) q.addEventListener(e, () => { if (open) { open = false; asked-- } }); return q }
  }
  if (window.IDBFactory) { countedDb(IDBFactory.prototype, 'open', ['success', 'error', 'blocked']); countedDb(IDBDatabase.prototype, 'transaction', ['complete', 'abort']) }
  if (window.LockManager) {
    const real = LockManager.prototype.request
    LockManager.prototype.request = function (...a) {
      const f = a.pop(); let open = true; const got = () => { if (open) { open = false; locks-- } }
      locks++; const p = real.call(this, ...a, (lock) => { got(); return f(lock) }); p.then(got, got); return p
    }
  }

  // a task of its own: what a timer's function throws reaches the console as it does without this clock
  const channel = new MessageChannel(); let work = null
  channel.port1.onmessage = () => { const w = work; work = null; w() }
  const task = (f) => new Promise((resolve) => { work = () => { try { if (f) f() } finally { resolve() } }; channel.port2.postMessage(0) })
  const answered = async () => {
    await task(); const end = RealDate.now() + 10000
    while (asked && RealDate.now() < end) await task()
    for (let i = 0; locks && i < 3; i++) { await navigator.locks.query(); await task() }   // a lock another tab holds does not come: its turn is over
  }
  // one frame drawn: scroll and resize events, observers, the ends of animations. A hidden page draws none
  let drawn = now
  const frame = async () => { drawn = now; if (visibility.call(document) !== 'hidden') await new Promise((resolve) => { frameOf(() => resolve()); realTimeout(resolve, 1000) }); await answered() }
  // a smooth scroll goes by the browser's own clock: time that passes takes it to its end (scrollend, or 6 frames in which nothing moved)
  let scrolling = 0
  addEventListener('scroll', () => { scrolling = 6 }, true); addEventListener('scrollend', () => { scrolling = 0 }, true)
  for (const o of [Element.prototype, window]) for (const k of ['scrollTo', 'scrollBy', 'scroll', 'scrollIntoView']) {
    const real = o[k]; if (real) o[k] = function (...a) { if (a[0] && a[0].behavior === 'smooth') scrolling = 6; return real.apply(this, a) }
  }
  const scrolled = async () => { for (let i = 0; scrolling && i < 200; i++) { scrolling--; await frame() } }

  // enough(): asked after every timer that fired; true ends the time there, so that a state that lasts only a moment is not run over
  const pass = async (ms, floor, enough) => {
    const end = Math.max(now + ms, floor || 0); let fired = false, moved = false
    await frame(); await scrolled()
    for (;;) {
      const next = nextUntil(end), to = next ? Math.max(next.at, now) : end
      if (to > now) for (const a of document.getAnimations()) if (a.playState === 'running' && a.currentTime !== null) { a.currentTime += (to - now) * a.playbackRate; moved = true }
      now = to
      if (!next) break
      for (let t = next; t; t = nextUntil(now)) { if (t.every) t.at += t.every; else timers.delete(t.id); await task(t.run); if (enough && enough()) return now }
      fired = true
      if (now - drawn >= 16) { await frame(); fired = moved = false } else await answered()   // as on a screen: at most a frame in 16 ms
    }
    if (fired || moved) await frame()
    await scrolled(); return now
  }
  let queue = Promise.resolve(), running = 0
  window.__clock = (ms, floor, enough) => (queue = queue.then(async () => { running++; try { return await pass(ms, floor, enough) } finally { running-- } }))
  window.__clock.until = (expression, ms) => window.__clock(ms, 0, () => { try { const v = (0, eval)(expression); return !!v && typeof v.then !== 'function' } catch { return false } })
  window.__clock.busy = () => running > 0
  window.__clock.wait = waited
  window.tick = (ms) => window.__clock(ms)
}
// A small shell in a session of its own that waits for the end of its input. The system closes that input when this process is gone, also after a SIGKILL, which no
// handler here could see; then it ends the browser (its process group) and removes the folders. What it ends stands in its environment, not on its command line: a
// search for the profile's path finds only browsers.
function keeper (pid, folders) {
  const script = `read -r _; kill -KILL -- "-$KEEP_PID"; for i in 1 2 3 4 5; do printf '%s\\n' "$KEEP_FOLDERS" | while IFS= read -r d; do
    [ -n "$d" ] && /bin/rm -rf -- "$d"; done; sleep 0.5; printf '%s\\n' "$KEEP_FOLDERS" | while IFS= read -r d; do [ ! -e "$d" ] || exit 1; done && break; done`
  const sh = spawn('/bin/sh', ['-c', script], { detached: true, stdio: ['pipe', 'ignore', 'ignore'], env: { PATH: '/usr/bin:/bin', KEEP_PID: String(pid), KEEP_FOLDERS: folders.join('\n') } })
  sh.unref(); sh.stdin.unref()
}
// a tab that is not in front runs as fast as the one in front: without these its page took 8 to 33 s to load on a busy Mac instead of one
const AWAKE = ['--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']
const LIMIT = +(process.env.EDGE_LIMIT || 600)
// size: the page's own, set in the page before it loads (a window is as large as the screen and the browser's bars let it be); clock: see above; args: more switches;
// named: see webkit.mjs; env: more environment variables; dirs: the test's own temporary folders, removed at the end
export async function browser ({ size = '1100,770', clock = true, local = false, named = false, args = [], env = {}, dirs = [] } = {}) {
  const exe = [process.env.CHROME, '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => p && existsSync(p))
  const stop = (why) => { console.log(JSON.stringify({ ok: false, failed: [why] })); process.exit(1) }
  const prof = mkdtempSync(join(tmpdir(), 'pc-tabs-')); let br = null
  process.on('exit', () => { try { process.kill(-br.pid, 'SIGKILL') } catch {}; spawnSync('/bin/rm', ['-rf', prof, ...dirs]) })
  const kit = WEBKIT ? await (await import('./webkit.mjs')).start({ local, env, named, dark: args.includes('--force-dark-mode') }).catch((e) => stop(e.message)) : null
  if (!exe && !kit) stop('no Edge or Chrome')
  br = kit || spawn(exe, ['--headless=new', '--disable-component-update', '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--use-mock-keychain', '--no-first-run', '--window-size=800,600', ...AWAKE, '--host-resolver-rules=MAP * ~NOTFOUND' + (local ? ' , EXCLUDE 127.0.0.1' : ''), ...args, 'about:blank'], { stdio: 'ignore', detached: true, env: { ...process.env, ...env } })
  keeper(br.pid, [prof, ...dirs])
  setTimeout(() => stop(`the test did not end in ${LIMIT} s`), LIMIT * 1000).unref()
  let port = kit ? -1 : 0
  for (let i = 0; i < 600 && !port; i++) { try { port = +readFileSync(join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]; await fetch(`http://127.0.0.1:${port}/json`) } catch { port = 0; await wait(50) } }
  if (!port) stop('the browser did not start')
  const [width, height] = size.split(',').map(Number), VIEW = ['Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }]
  const tick = async (ms) => { if (!clock) return wait(ms); owed += ms; if (ms > 100) await pass() }
  const tab = async (url, { init = '', onEvent } = {}) => {   // init: a script of the test's, put into every new document before the page's own; onEvent: gets every event of the page (later too: on(function))
    const ws = kit ? await kit.connect() : new WebSocket((await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()).webSocketDebuggerUrl), pend = new Map(), errors = [], heard = onEvent ? [onEvent] : []; let id = 0, script = null
    if (!kit) await new Promise((r) => (ws.onopen = r))
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { pend.get(d.id)?.(d); pend.delete(d.id) } else for (const f of heard) f(d)
      if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text) }
    ws.onclose = () => stop('the browser ended before the test')
    // each Emulation.setEmulatedMedia replaces the one before it whole: the motion setting is put into every one that names none
    const motion = { name: 'prefers-reduced-motion', value: process.env.EDGE_MOTION || 'no-preference' }
    const media = (m, p) => m !== 'Emulation.setEmulatedMedia' || (p.features || []).some((f) => f.name === motion.name) ? p : { ...p, features: [motion, ...(p.features || [])] }
    const send = (method, params = {}) => new Promise((r) => { pend.set(++id, r); ws.send(JSON.stringify({ id, method, params: media(method, params) })) })
    const value = (r) => r.result?.exceptionDetails ? new Fault((r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text).slice(0, 400)) : r.result?.result?.value
    const run = (e) => send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }).then(value)
    const me = { pass: async (ms, floor) => +await run(`window.__clock?__clock(${ms},${floor}):0`) || floor }
    // the next document's clock goes on where this one stands
    const wind = async () => { time = Math.max(time, +await run('window.__clock?Date.now():0') || 0); if (script) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script }); script = (await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${pageClock})(${time})` })).result?.identifier }
    const cdp = async (method, params) => { await pass(); if (clock && /^Page\.(reload|navigate)$/.test(method)) await wind(); return method === 'Emulation.clearDeviceMetricsOverride' ? send(...VIEW) : send(method, params) }
    // an expression that waits for a promise of the page's: page time goes on until it is there (a timer of the page may have to fire for it). Whether it waits shows the
    // answer to a second question sent right behind it: an expression that is only slow has answered before, and no time passes for it
    const ask = async (e) => {
      await pass(); let r, done = false; const q = run(e).then((v) => { done = true; r = v }), end = Date.now() + 120000
      await Promise.race([q, clock ? run('1').then(() => wait(0)) : wait(120000)])   // wait(0): both answers may come in one piece
      while (!done && Date.now() < end) { await run('window.__clock&&!__clock.busy()?__clock(50):0'); await Promise.race([q, wait(5)]) }
      return done ? r : new Fault('no answer in 120 s') }
    const js = async (e) => { const r = await ask(e); if (r instanceof Fault) throw new Error(`in the page: ${r.text}\n  in: ${String(e).slice(0, 300)}`); return r }
    const fails = async (e) => { const r = await ask(e); if (r instanceof Fault) return r.text; throw new Error(`no error in the page, although this is there for one: ${String(e).slice(0, 300)}`) }
    // a new document: not the one that stood here (marked), its scripts have run and its load event is over
    const load = async (f, ms) => {
      await run('window.__old=1'); await f(); const end = Date.now() + 60000
      while (await run(`!window.__old&&document.readyState==='complete'`) !== true) { if (Date.now() > end) stop('the page did not load in 60 s: ' + await run('location.href')); await wait(10) }
      await tick(ms) }
    await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setEmulatedMedia'); await send(...VIEW)
    if (init) await send('Page.addScriptToEvaluateOnNewDocument', { source: init })
    if (RATE > 1) await send('Emulation.setCPUThrottlingRate', { rate: RATE })
    const until = async (e, ms = 20000) => {
      const end = Date.now() + ms; let v
      for (let left = ms; ; left -= 50) { v = await ask(e); if (v && !(v instanceof Fault)) return v; if (Date.now() >= end) break; if (clock && left > 0) { const t = +await run(`window.__clock?__clock.until(${JSON.stringify(e)},50):0`); owed += Math.max(0, t - time); others = me; await pass() } await wait(5) }
      missed.push(e.slice(0, 160)); console.error(`until: not true after ${ms} ms: ${e.slice(0, 160)} (last value: ${String(JSON.stringify(v)).slice(0, 300)})`); return v instanceof Fault ? undefined : v }
    const shot = async (file, o = {}) => { if (file) writeFileSync(file, Buffer.from((await cdp('Page.captureScreenshot', { format: 'png', ...o })).result.data, 'base64')) }
    const T = { on: (f) => heard.push(f), js, fails, cdp, errors, until, tick, shot, reload: (ms = 150) => load(() => cdp('Page.reload'), ms), go: (u, ms = 150) => load(() => cdp('Page.navigate', { url: u }), ms),
      close: () => { tabs.delete(me); return new Promise((r) => { ws.onclose = r; send('Page.close').then(r) }) } }   // the tab may be gone before its answer comes
    if (clock) tabs.add(me)
    if (url) await T.go(url)
    return T
  }
  return { tab, tick, port, missed, now: () => clock ? time : Date.now() }
}
// fills this browser's storage to the last byte (under a key of its own, ~full): the next longer value cannot be kept
export const FULL = `(()=>{localStorage.removeItem('~full');const P=[];for(let n=1<<22;n>=1;)try{const k='~p'+P.length;localStorage.setItem(k,'x'.repeat(n));P.push(k.length+n)}catch(e){n=Math.floor(n/2)}
  P.forEach((_,i)=>localStorage.removeItem('~p'+i));let s='x'.repeat(P.reduce((a,b)=>a+b,0)-5);localStorage.setItem('~full',s);try{for(;;)localStorage.setItem('~full',s+='x')}catch(e){}})()`
// touch targets measured on the page (web-uygulama-standartlari.md §2), an expression for js(): of every shown control under `root` (a selector) → the faulty ones [name, drawn w × h, why].
// area: a finger reaches it over less than 44 px in height or in width (its area may lie to one side); covered: another control's area lies over its drawn box; large: drawn higher than o.max (36 px).
// Nothing measured is a fault too: no such root, or no shown control in it (a window that did not open). How many were measured: window.TOUCHED after it.
// A click on its label counts. o.skip: a selector left out; o.only: the controls (default: buttons, links, fields, roles). Touch must be emulated before the page loads:
// Emulation.setTouchEmulationEnabled {enabled: true, maxTouchPoints: 5}
export const TOUCH = (root = 'body', o = {}) => `(()=>{let measured=0;const out=[],only=${JSON.stringify(o.only || 'button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=radio],[role=tab],[role=switch],[role=checkbox]')},skip=${JSON.stringify(o.skip || '')};
  for(const r of document.querySelectorAll(${JSON.stringify(root)}))for(const e of r.querySelectorAll(only)){if(e.disabled||(skip&&e.matches(skip))||!e.checkVisibility({visibilityProperty:true})||e.closest('[inert]'))continue;let b=e.getBoundingClientRect();if(b.width<2||b.height<2)continue;measured++;
    e.scrollIntoView({block:'center',inline:'nearest'});b=e.getBoundingClientRect();const x=b.left+b.width/2,y=b.top+b.height/2,why=[],at=(px,py)=>px<1||py<1||px>innerWidth-1||py>innerHeight-1?e:document.elementFromPoint(px,py),mine=t=>{if(!t)return false;if(t===e||e.contains(t))return true;const l=t.closest('label');return !!l&&l.control===e&&!t.closest('button,a')};
    const far=(dx,dy)=>{let n=0;while(n<44&&mine(at(x+dx*(n+1),y+dy*(n+1))))n++;return n},v=far(0,-1)+far(0,1)+1,h=far(-1,0)+far(1,0)+1;if(v<43||h<43)why.push('area '+h+'x'+v);
    const ix=Math.min(3,b.width/4),iy=Math.min(3,b.height/4);if([[x,y],[b.left+ix,y],[b.right-ix,y],[x,b.top+iy],[x,b.bottom-iy]].some(p=>!mine(at(p[0],p[1]))))why.push('covered');const z=getComputedStyle(e),clear=/, 0[)]$|^transparent$/;if(b.height-(clear.test(z.borderTopColor)?parseFloat(z.borderTopWidth)+parseFloat(z.borderBottomWidth):0)>${o.max || 36}&&!/^(TEXTAREA|A)$/.test(e.tagName)&&e.type!=='range'&&(parseFloat(z.borderTopWidth)>0||!clear.test(z.backgroundColor)))why.push('large');
    if(why.length)out.push([((e.getAttribute('aria-label')||e.textContent||e.id||e.name||e.className||e.tagName)+'').trim().slice(0,30),Math.round(b.width)+'x'+Math.round(b.height),why.join(', ')])}
  window.TOUCHED=measured;if(!measured)out.push(['nothing measured',${JSON.stringify(root)},document.querySelector(${JSON.stringify(root)})?'no control shown in it':'not on the page']);return out})()`
export function report (checks) {
  const failed = checks.filter((c) => !c[0]).map((c) => c[1]); checks.forEach(([c, w]) => console.log((c ? 'ok   ' : 'FAIL ') + w)); left.forEach((w) => console.log('left out: ' + w))
  console.log(JSON.stringify({ ok: !failed.length, checks: checks.length, ...(left.length ? { leftOut: left } : {}), failed })); process.exit(failed.length ? 1 : 0)
}
