// webkit.mjs - the tests' browser with the engine of Safari: ENGINE=webkit node tests/… runs a test of browser.mjs in the WebKit of this Mac. webkit_view.swift is a small
// program with a WKWebView for each tab in a window outside every screen: no window to see, no focus taken, nothing of the user's Safari, no permission asked. It is
// built once (swiftc, about 3 s) and kept in ~/Library/Caches/page-tests. This file answers the calls browser.mjs and the tests make (the DevTools protocol) through it.
// Real there: the engine, real mouse and key events, localStorage, IndexedDB and locks shared by the tabs of one run (in memory), dark mode, the printed page, downloads
//   (an event WebKit.download {name, text}), no window to choose a folder (showDirectoryPicker), as in Safari.
// Not there: touch events (a Mac has none: with touch on, only what (pointer: coarse) changes in the style applies), another Reduce Motion than the Mac's own, a slower
//   processor (EDGE_RATE), voices, two browsers that are two programs, the accessibility tree; the wheel's event is made in the page, the scrolling is real. And nothing of an iPhone: its keyboard, its lock screen, its sound, its way of printing.
//   LIMITS below names what a test may leave out because of it: can('motion', what) of browser.mjs; report() lists it by name. A key that goes to links: LINKS there.
// Errors: Safari tells a file:// page only "Script error.", and says the same when a ResizeObserver needs a second round, which is none: such a one is not counted. With
//   browser({named: true}) or WEBKIT_ERRORS=1 errors come with their text; then the pages have one origin, file://, which Safari does not give them: storage events and
//   BroadcastChannel work there that fail in Safari.
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

// what this browser cannot do although Safari can -> why; a test asks can(name, what) of browser.mjs before a check that needs it
export const LIMITS = {
  touch: 'a Mac has no touch events',
  undo: '⌘ Z is a command of the browser’s Edit menu, and this program has no menu',
  motion: 'Reduce Motion is the Mac’s own setting',
  rate: 'the processor cannot be made slower',
  voices: 'there are no voices',
  forced: 'Safari has no forced colours',
  access: 'there is no accessibility tree'
}

const SOURCE = new URL('./webkit_view.swift', import.meta.url)
function program () {
  const dir = join(homedir(), 'Library/Caches/page-tests'), made = join(dir, 'webkit_view-' + createHash('sha256').update(readFileSync(SOURCE)).digest('hex').slice(0, 16))
  if (existsSync(made)) return made
  mkdirSync(dir, { recursive: true }); const part = `${made}.${process.pid}`
  const r = spawnSync('/usr/bin/swiftc', ['-O', '-swift-version', '5', SOURCE.pathname, '-o', part], { encoding: 'utf8' })
  if (r.status) throw new Error('webkit_view.swift was not built: ' + (r.stderr || r.error))
  renameSync(part, made); return made
}
// with touch on: the rules for a coarse pointer apply, and the page is told so. window.__coarse(false): all of it is taken back, in the page that is open
// (and no scroll bar: a phone's takes no press, a Mac's lies 15 px wide over the edge of a box that scrolls)
const COARSE = `(()=>{if(window.__coarse)return void __coarse(true);let on=true,bars;const was=new Map(),m=window.matchMedia.bind(window);
  const bar=()=>{if(!bars&&document.documentElement){bars=document.createElement('style');bars.textContent='*::-webkit-scrollbar{display:none}';document.documentElement.append(bars)}};
  window.matchMedia=q=>m(on?q.replace(/\\((any-)?pointer: ?coarse\\)/g,'all').replace(/\\((any-)?(hover: ?hover|pointer: ?fine)\\)/g,'not all'):q);
  const fix=L=>{for(const r of L){if(r.media&&/pointer|hover/.test(r.media.mediaText)){if(!was.has(r))was.set(r,r.media.mediaText);r.media.mediaText=r.media.mediaText.replace(/\\((any-)?pointer: ?coarse\\)/g,'(min-width: 0px)').replace(/\\((any-)?(hover: ?hover|pointer: ?fine)\\)/g,'(max-width: 0px)')}if(r.cssRules)fix(r.cssRules)}};
  const all=()=>{if(on){bar();for(const s of document.styleSheets)try{fix(s.cssRules)}catch(e){}}};
  window.__coarse=(v)=>{on=v;if(v)return all();for(const [r,t] of was)r.media.mediaText=t;was.clear();if(bars){bars.remove();bars=null}};
  document.addEventListener('DOMContentLoaded',all,true);addEventListener('load',all,true);new MutationObserver(all).observe(document,{childList:true,subtree:true});all()})()`

// dark: the device is dark (the switch --force-dark-mode); named: errors with their text, as WEBKIT_ERRORS=1
export async function start ({ local = false, env = {}, dark = false, named = false } = {}) {
  // the scroll bars lie over the page, as on a phone and beside a trackpad: with a mouse plugged in they would take 15 px of every page
  const p = spawn(program(), ['-AppleShowScrollBars', 'WhenScrolling', ...(local ? ['local'] : []), ...(named || process.env.WEBKIT_ERRORS ? ['errors'] : [])], { stdio: ['pipe', 'pipe', 'ignore'], detached: true, env: { ...process.env, ...env } })
  const waiting = new Map(), sockets = new Map(); let n = 0, rest = '', ready
  const up = new Promise((r) => { ready = r })
  p.on('exit', () => { for (const s of sockets.values()) s.onclose?.() }); p.unref(); p.stdin.on('error', () => {})
  p.stdout.setEncoding('utf8').on('data', (d) => {
    rest += d
    for (let i; (i = rest.indexOf('\n')) >= 0;) {
      const o = JSON.parse(rest.slice(0, i)); rest = rest.slice(i + 1)
      if (o.id) { waiting.get(o.id)?.(o); waiting.delete(o.id) } else if (o.event === 'ready') ready(); else told(o)
    }
  })
  const ask = (op, o = {}) => new Promise((r) => { waiting.set(++n, r); p.stdin.write(JSON.stringify({ ...o, id: n, op }) + '\n') })
  function told (o) {
    const s = sockets.get(o.tab); if (!s) return
    const emit = (method, params) => s.onmessage?.({ data: JSON.stringify({ method, params }) })
    if (o.event === 'error' && !/^(ResizeObserver loop|Script error\.$)/.test(o.text)) emit('Runtime.exceptionThrown', { exceptionDetails: { text: o.text } })
    else if (o.event === 'console') emit('Runtime.consoleAPICalled', { type: 'error', args: [{ value: o.text }] })
    else if (o.event === 'bound') emit('Runtime.bindingCalled', { name: o.name, payload: o.text })
    else if (o.event === 'gone') s.onclose?.()
    else if (o.event !== 'error') emit('WebKit.' + o.event, { name: o.name, text: o.text })
  }
  const CODE = { ' ': 'Space', '/': 'Slash', '?': 'Slash', '+': 'Equal', '=': 'Equal', ',': 'Comma', '.': 'Period', '-': 'Minus', '[': 'BracketLeft', ']': 'BracketRight', '<': 'Comma', '>': 'Period' }
  // one call of the DevTools protocol -> its result; what this engine cannot do is an error the test sees
  async function call (tab, s, method, q) {
    const go = (op, o) => ask(op, { tab, ...o })
    const blank = async () => { await go('navigate', { url: 'about:blank' }); for (let i = 0; i < 100 && JSON.parse((await go('eval', { code: 'location.href' })).json || '{}').v !== 'about:blank'; i++) await new Promise((r) => setTimeout(r, 10)) }
    switch (method) {
      case 'Runtime.enable': case 'Page.enable': case 'Emulation.setCPUThrottlingRate': case 'Page.stopLoading': return {}
      case 'Runtime.evaluate': {
        const a = await go('eval', { code: q.expression })
        if (a.fault) return { exceptionDetails: { text: a.fault } }
        const v = JSON.parse(a.json); return v.x !== undefined ? { exceptionDetails: { text: v.x } } : { result: { value: v.u ? undefined : v.v } }
      }
      case 'Page.addScriptToEvaluateOnNewDocument': return { identifier: (await go('script', { source: q.source })).n }
      case 'Page.removeScriptToEvaluateOnNewDocument': return go('unscript', { n: q.identifier })
      case 'Page.navigate': {   // an address that differs only behind its #: the whole page again, as the DevTools protocol does it
        const bare = (u) => u.split('#')[0], at = JSON.parse((await go('eval', { code: 'location.href' })).json || '{}').v || ''
        if (q.url.includes('#') && bare(at) === bare(q.url)) await blank()
        // an address with a % that is no code ("100%%20Physik.html") is none for the program; a page goes there by a link, as in Safari
        if (/%(?![0-9a-f]{2})/i.test(q.url) && at.startsWith('file:')) { await go('eval', { code: `location.href=${JSON.stringify(q.url)};1` }); return {} }
        const a = await go('navigate', { url: q.url }); if (a.fault) throw new Error(a.fault); return a
      }
      case 'Page.reload': return go('reload')
      case 'Page.bringToFront': return go('front')
      case 'Page.close':   // the page is left first: closed with it, it lived on for a moment and wrote into the storage the next tab was reading
        await blank(); await go('close'); sockets.delete(tab); setTimeout(() => s.onclose?.(), 0); return {}
      case 'Runtime.addBinding': return go('bind', { name: q.name })
      case 'Emulation.setDeviceMetricsOverride': return go('size', { width: q.width, height: q.height, scale: q.deviceScaleFactor || 1 })
      case 'Emulation.setEmulatedMedia': {
        if (q.media !== undefined || !q.features?.some((f) => f.name === 'prefers-color-scheme')) await go('media', { type: q.media || '' })
        const c = q.features?.find((f) => f.name === 'prefers-color-scheme'); return go('dark', { on: c ? c.value === 'dark' : dark })
      }
      case 'Emulation.setTouchEmulationEnabled': {
        if (q.enabled && !s.coarse) { s.coarse = (await go('script', { source: COARSE })).n; await go('eval', { code: COARSE }) } else if (!q.enabled && s.coarse) { await go('unscript', { n: s.coarse }); s.coarse = 0; await go('eval', { code: 'window.__coarse&&__coarse(false)' }) }
        return {}
      }
      case 'Input.dispatchMouseEvent':
        // the page scrolls, but hears nothing of a wheel that is not in front: the event is told to it first
        if (q.type === 'mouseWheel' && JSON.parse((await go('eval', { code: `!(document.elementFromPoint(${q.x},${q.y})||document.body).dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,composed:true,clientX:${q.x},clientY:${q.y},deltaX:${q.deltaX || 0},deltaY:${q.deltaY || 0}}))` })).json || '{}').v) return {}
        return go('mouse', { type: q.type, x: q.x, y: q.y, button: q.button || 'left', clicks: q.clickCount || 0, buttons: q.buttons || 0, mods: q.modifiers || 0, dx: q.deltaX || 0, dy: q.deltaY || 0 })
      case 'Input.dispatchKeyEvent': return go('key', { type: q.type, key: q.key, code: CODE[q.key] || q.code || '', mods: q.modifiers || 0 })
      case 'Input.insertText': return go('insert', { text: q.text })
      case 'Page.captureScreenshot': {
        // a part: its place is the page's, as the DevTools protocol has it, here the window's. Two frames first: an animation that the page's clock has ended is still
        // on the screen half way
        const c = q.clip, [x, y] = JSON.parse(JSON.parse((await go('eval', { code: 'new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(JSON.stringify([scrollX,scrollY])))))' })).json).v)
        const part = c ? { x: c.x - x, y: c.y - y, w: c.width, h: c.height } : {}
        let a   // now and then a busy Mac gives no picture: asked again
        for (let i = 0; i < 10; i++) { a = await go('shot', part); if (!a.fault) return { data: a.data }; await new Promise((r) => setTimeout(r, 100)) }
        throw new Error(a.fault)
      }
      case 'Page.printToPDF': {
        const dir = mkdtempSync(join(tmpdir(), 'wk-pdf-')), f = join(dir, 'page.pdf')
        try { await go('pdf', { path: f }); return { data: readFileSync(f).toString('base64') } } finally { rmSync(dir, { recursive: true }) }
      }
      default: throw new Error('not in WebKit on a Mac: ' + method)
    }
  }
  await up
  return {
    pid: p.pid,
    // what browser.mjs takes for the socket of a tab
    async connect () {
      const { tab } = await ask('open'), s = { onmessage: null, onclose: null, coarse: 0 }
      sockets.set(tab, s)
      s.send = (text) => {
        const { id, method, params } = JSON.parse(text)
        call(tab, s, method, params).then((result) => ({ id, result }), (e) => ({ id, error: { message: e.message } })).then((a) => s.onmessage?.({ data: JSON.stringify(a) }))
      }
      return s
    }
  }
}
