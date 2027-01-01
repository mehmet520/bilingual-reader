// page_test.mjs - what the tests of the reading page share: a reading file made by the worker with the mock engine, the page open in the hidden browser
// (browser.mjs of the shared modules, the same for their tests: vendor/sayfa-cekirdegi/tests; no network), real keys and clicks, and the checks.
//   const t = await openPage({ source: 'Ein Satz.', langs: 'tr', words: true })
//   check('scratch', '⇧ S opens the Scratchpad', await t.run(() => SCR.isOpen()), true)
//   done()
// run(f, …values) runs the function f in the page: it sees the page's own names, and only the values passed to it. In the page there are also drawn()
// (what was due has run, two frames are drawn), settled() (then no animation or transition runs any more), waitFor(f) (until f() is true) and readOn(element)
// (its sentence is read and stays the one that is read; no sound).
// The page's time stands still and moves only when the test lets it (browser.mjs): sleep(700) is 700 ms on the page, to the millisecond, and a few here. realNow()
// in the page is the real time, for what measures how fast something is.
// Waiting: for a state when(f), soon(f, want) or checkSoon(…); sleep(ms) only where the time itself counts or nothing may have happened after it.
// PAGE_TEST_SLOW=200: each step that took 200 ms or longer is printed. EDGE_RATE=6: a page six times slower; EDGE_MOTION=reduce: Reduce Motion on.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, writeFileSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { join, resolve } from 'node:path'
import { inflateSync } from 'node:zlib'
import { LINKS, TOUCH as AREAS, WEBKIT, browser, can, leftOut } from '../vendor/sayfa-cekirdegi/tests/browser.mjs'

// ENGINE=webkit: the page in the engine of Safari (webkit.mjs there, macOS). can(limit, what): false where that browser cannot do it; the check is then left out and
// named in the last line. LINKS: the modifier for a Tab that a link is to get
// AREAS(selector): an expression for t.js, the controls in it that a finger reaches over less than 44 px (browser.mjs TOUCH)
export { AREAS, LINKS, WEBKIT, can }

export const REPO = resolve(process.argv[2] || '.')
export const SHOTS = process.argv[3] // a folder for screenshots, else none are taken (only the tests use it)
export const PYTHON = process.env.OKUMA_PYTHON || join(process.env.HOME, 'Agent-Works/00_Ortak/python3')
export const READER = process.env.OKUMA_READER || join(REPO, 'vendor/bilingual-reader/scripts')
export const FOLDER = mkdtempSync(join(tmpdir(), 'page-test-')) // of this test, removed with the browser
process.on('exit', () => rmSync(FOLDER, { recursive: true, force: true }))
export const ENV = {
  ...process.env,
  OKUMA_READER: READER,
  OKUMA_CACHE: 'off',
  OKUMA_SESSIZ: '1',
  OKUMA_UI_LANG: 'en',
  OKUMA_LAYOUT: 'file',
  WORD_LEVELS_DIR: join(FOLDER, 'levels')
}

// what most tests read: three paragraphs, the words of the mock engine in the first two
export const GERMAN =
  'Heute lernen wir eine schwierige Sprache. Das braucht vor allem Geduld.\n\nWir spielen gemeinsam im Garten.\n\nDie Kinder malen Bilder. Sie zeigen sie den Eltern.\n'

// two short paragraphs; the mock engine gives "schwierige" and "gemeinsam" a meaning
export const TWO_WORDS = 'Heute lernen wir eine schwierige Sprache. Das braucht vor allem Geduld.\n\nWir spielen gemeinsam im Garten.\n'

// -- the reading file

const htmlIn = (folder) =>
  readdirSync(folder, { recursive: true })
    .filter((f) => f.endsWith('.html'))
    .map((f) => join(folder, f))[0]
export const python = (...args) => spawnSync(PYTHON, args, { env: ENV, encoding: 'utf8', timeout: 300000 })

// test_all.sh gives a folder (MADE) with pages that several tests open, made once (page_fixture.mjs): a test that asks for the same page gets a copy
export const sharedPage = (options) =>
  process.env.MADE ? join(process.env.MADE, `page-${createHash('sha1').update(JSON.stringify(options)).digest('hex')}.html`) : ''

let made = 0
// source: the text (Markdown, or plain text with name: 'a.txt'); words: with word meanings, as many as the mock engine gives; args: further options of
// make_reader.py; translation: a real text in place of the mock's "[tr] …", {tr: markdown => markdown}. -> the page's path
export function makePage({ source, name = 'a.md', langs = 'tr', words = false, args = [], translation } = {}) {
  const from = join(FOLDER, name)
  const to = join(FOLDER, 'made-' + ++made)
  writeFileSync(from, source)
  const shared = !translation && sharedPage([source, name, langs, words, args])
  if (shared && existsSync(shared)) {
    const copy = join(to, name.replace(/\.\w+$/, '.html'))
    mkdirSync(to)
    copyFileSync(shared, copy)
    return copy
  }
  const options = [
    '--hedef',
    to,
    '--langs',
    langs,
    '--engine',
    'mock',
    '--fallback',
    'none',
    ...(words ? ['--word-meanings', '--word-range', '100-150'] : []),
    ...args
  ]
  if (translation) options.push('--layout', 'folder')
  const r = python(join(REPO, 'make_reader.py'), from, ...options)
  let page
  try {
    page = htmlIn(to)
  } catch {}
  if (!page) stop('the reading file was not made: ' + (r.stdout + r.stderr).slice(-400))
  if (!translation) return page
  const folder = resolve(page, '..')
  for (const [lang, change] of Object.entries(translation)) {
    const md = join(folder, lang + '.md')
    writeFileSync(md, change(readFileSync(md, 'utf8')))
  }
  const built = python(join(READER, 'build_reader.py'), folder, '--out-dir', folder)
  if (built.status) stop('the page was not built again: ' + built.stderr.slice(-400))
  return page
}

// a lesson with three texts and a real Turkish translation (colours by sentence, two columns, search in both languages); a
// subheading in the second, a paragraph with a line break in the third. PAGE=<file>: test_all.sh makes it once for the tests of its group
export const lesson = () =>
  process.env.PAGE ||
  makePage({
    name: 'lesson.md',
    source:
      '# Lesetexte\n\n## Erster Text\n\nHeute lernen wir eine neue Sprache. Das braucht vor allem Geduld. Jeden Tag lesen wir ein wenig.\n\nWir spielen im Garten. Danach essen wir zusammen.\n\n## Zweiter Text\n\nDie Kinder malen Bilder. Sie zeigen sie den Eltern.\n\n### Am Abend\n\nAlle sind müde.\n\n## Dritter Text\n\nErste Zeile des Liedes\\\nzweite Zeile des Liedes\n\nAm Ende singen alle. Dann gehen wir nach Hause.\n',
    translation: {
      tr: () =>
        '# Okuma metinleri\n\n## Birinci metin\n\nBugün yeni bir dil öğreniyoruz. Bunun için her şeyden önce sabır gerekir. Her gün biraz okuyoruz.\n\nBahçede oynuyoruz. Sonra birlikte yemek yiyoruz.\n\n## İkinci metin\n\nÇocuklar resim yapıyor. Resimleri ailelerine gösteriyorlar.\n\n### Akşam\n\nHerkes yorgun.\n\n## Üçüncü metin\n\nŞarkının ilk satırı\\\nşarkının ikinci satırı\n\nSonunda herkes şarkı söylüyor. Sonra eve gidiyoruz.\n'
    }
  })
// a page made in the app with its palettes (--colors, --palettes). PALETTE_PAGE=<file> as PAGE
export const palettePage = () => {
  if (process.env.PALETTE_PAGE) return process.env.PALETTE_PAGE
  const shipped = (...args) => python(join(REPO, 'tests/app_palettes.py'), ...args).stdout.trim()
  const all = shipped('all', join(REPO, 'src/app/PageColors.swift'))
  const source = 'Bugün hava çok güzel. Yarın denize gideceğiz.\n'
  return makePage({ source, name: 'app.txt', langs: 'de', args: ['--colors', shipped('first', all), '--palettes', all] })
}
// how a test of the lesson is run: THEME=light|dark, TOUCH=1, SIZE=390,844
export const THEME = process.env.THEME || 'light'
export const TOUCH = process.env.TOUCH === '1'
export const [WIDTH, HEIGHT] = (process.env.SIZE || '1280,900').split(',').map(Number)

// -- the page

// these are in every page of a test
const IN_PAGE = () => {
  window.drawn = () => tick(FRAME_TIME)
  window.settled = async () => {
    await drawn()
    const left = (a) => (a.playState === 'running' ? (a.effect.getComputedTiming().endTime - a.currentTime) / Math.abs(a.playbackRate) : 0)
    // again until none is left: Safari's engine gives an animation its start only with the next frame, and goes on from there whatever time it was given before
    for (let i = 0; i < 20; i++) {
      const ends = document.getAnimations().map(left).filter((ms) => ms > 0 && Number.isFinite(ms))
      if (!ends.length) break
      await tick(Math.max(...ends) + FRAME_TIME)
    }
  }
  window.waitFor = async (f, ms = 20000) => {
    const end = performance.now() + ms
    while (!f() && performance.now() < end) await tick(20)
    return f()
  }
  // a colour as the browser writes it ("rgb(1, 2, 3)") as #rrggbb, and the contrast of two of them
  window.hexOf = (c) => {
    if (c.startsWith('#')) return c.slice(0, 7)
    const parts = c.match(/[\d.]+/g).slice(0, 3)
    return '#' + parts.map((v) => Math.round(c.startsWith('color(') ? v * 255 : v).toString(16).padStart(2, '0')).join('')
  }
  window.contrastOf = (a, b) => ThemeEditor.contrast(hexOf(a), hexOf(b))
  // the palette "Test" with these values (the rest is Original's) is chosen; without values Original
  window.choosePalette = (values) => {
    PAL.select('original')
    if (!Object.keys(values).length) return
    const { id, name, locked, ...original } = PAL.current()
    const there = PAL.list().find((p) => p.name === 'Test')
    if (there) PAL.select(there.id)
    else PAL.rename(PAL.duplicate(), 'Test')
    PAL.edit((p) => Object.assign(p, original, values))
  }
  // the browser's voice is a stand-in that begins a sentence and never ends it: what is being read stays; readOn(element): reading begins at its sentence
  window.quietVoice = () => {
    speechSynthesis.speak = (u) => void setTimeout(() => u.onstart?.({}))
    speechSynthesis.cancel = () => {}
  }
  window.readOn = (e) => {
    quietVoice()
    return RA.read(e, { on: true })
  }
  // ⋯ More opened -> its command with this id, null when this file has none: more('print').click()
  window.more = (id) => {
    MORE.open()
    return byId('moremenu-' + id)
  }
}

// how a test talks to a page, in a tab of the browser (browser.mjs tab)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const FRAME_TIME = 34 // two frames
const STARTED = `typeof SET!=='undefined'&&typeof PC!=='undefined'&&(typeof CP==='undefined'||!CP||!!document.querySelector('.cpm-panel'))`
const talk = (t) => {
  const call = (f, values) => `(${f})(${values.map((v) => JSON.stringify(v)).join()})`
  const run = (f, ...values) => t.js(call(f, values))
  return {
    run,
    // waits for a state of the page (browser.mjs until): the condition as a function
    when: (f, ...values) => t.until(call(f, values)),
    sleep: (ms) => t.tick(ms),
    // what was due has run and is drawn
    frames: () => t.tick(FRAME_TIME),
    // the page's scripts have run, its contents panel and its fonts are there
    async loaded() {
      await t.until(STARTED, 60000)
      await t.js('document.fonts.ready.then(()=>1)')
      await t.tick(FRAME_TIME)
    },
    // the value of f in the page once it is right (want: a value, or a function that says so), at the latest after 20 s the last one
    async soon(f, want, ...values) {
      const end = Date.now() + 20000
      let got
      do {
        got = await run(f, ...values)
        if (right(got, want)) break
        await t.tick(20)
        await wait(5) // what another tab or the browser itself brings comes in real time
      } while (Date.now() < end)
      return got
    },
    // the value of f once it stands still (a place on the screen after scrolling): the same in two looks one after another
    async still(f, ...values) {
      const end = Date.now() + 20000
      let was, now
      do {
        was = now
        await t.tick(FRAME_TIME)
        now = JSON.stringify(await run(f, ...values))
      } while (now !== was && Date.now() < end)
      return JSON.parse(now)
    }
  }
}
const INIT = `window.FRAME_TIME=${FRAME_TIME};(${IN_PAGE})()` // the test's own functions, in every document of every tab
// another tab of the same browser with this page: run, when, soon, still as above, front, close
export async function openTab(t, file) {
  const other = await t.browser.tab('file://' + encodeURI(file), { init: INIT })
  const tab = { ...other, ...talk(other), front: () => other.cdp('Page.bringToFront') }
  await tab.loaded()
  return tab
}
// switches for a test with two tabs: the one behind is as fast as the one in front
export const TWO_TABS = ['--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows']

// what makePage takes, or file: a page that is there; width, height, scale: the page's; switches: further ones of the browser
export async function openPage({ file, source, name, langs, words, args, translation, width = 1280, height = 860, scale = 1, switches = [] } = {}) {
  file ??= makePage({ source, name, langs, words, args, translation })
  // no network but this Mac's own (a test that serves its page); the real home: with another one Edge asks for a keychain
  const B = await browser({ size: `${width},${height}`, local: true, args: switches, env: { HOME: userInfo().homedir }, dirs: [FOLDER] })
  const onEvent = (d) => {
    const x = d.method === 'Runtime.exceptionThrown' && d.params.exceptionDetails
    if (x) errors.push((x.exception?.description || x.text).slice(0, 200))
  }
  const t = await B.tab('', { init: INIT, onEvent })
  t.browser = B
  if (process.env.PAGE_TEST_SLOW)
    for (const name of ['js', 'until', 'tick', 'go', 'reload', 'cdp']) {
      const f = t[name]
      t[name] = async (...a) => {
        const began = Date.now()
        const v = await f(...a)
        if (Date.now() - began >= +process.env.PAGE_TEST_SLOW)
          console.log(`${Date.now() - began} ms  ${name}  ${String(a[0]).replace(/\s+/g, ' ').slice(0, 140)}`)
        return v
      }
    }
  const open = t.go
  const again = t.reload
  const mouse = (type, x, y, more = {}) => t.cdp('Input.dispatchMouseEvent', { type, x, y, ...more })
  Object.assign(t, {
    file,
    ...talk(t),
    // the page's size; without arguments the test's own again. The size is there at once, its resize event comes with the next frame, and then the page brings the
    // line that was read back to its place: what a test scrolls before that is undone. So the event is waited for
    view: async (w = width, h = height, mobile = false, dpr = scale) => {
      const other = await t.run(
        (w, h) => {
          window.RESIZED = false
          addEventListener('resize', () => void (RESIZED = true), { once: true })
          return location.protocol !== 'about:' && (innerWidth !== w || innerHeight !== h)
        },
        w,
        h
      )
      await t.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile })
      if (other) await t.when(() => RESIZED)
    },
    async go(file) {
      await open(/^(file|http):/.test(file) ? file : 'file://' + file)
      await t.loaded()
    },
    // the page in a new document, by way of an empty one (nothing of the old one is left)
    async anew(file = t.file) {
      await open('about:blank')
      await t.go(file)
    },
    async reload() {
      await again()
      await t.loaded()
    },
    // a key of the keyboard; mods: 1 ⌥, 2 ⌃, 4 ⌘, 8 ⇧
    async key(k, mods = 0) {
      const code = KEYS[k]?.[0] || (/^[a-z]$/i.test(k) ? 'Key' + k.toUpperCase() : /^\d$/.test(k) ? 'Digit' + k : k)
      if (mods & 8 && /^[1-9]$/.test(k)) k = '!"§$%&/()'[k - 1] // ⇧ and a number on a German keyboard
      const windowsVirtualKeyCode = KEYS[k]?.[1] || k.toUpperCase().charCodeAt(0)
      const types = !(mods & 6) && k.length === 1
      for (const type of ['keyDown', 'keyUp'])
        await t.cdp('Input.dispatchKeyEvent', { type, key: k, code, text: type === 'keyDown' && types ? k : undefined, modifiers: mods, windowsVirtualKeyCode })
      await t.frames()
    },
    // ⌥ pressed for a while and let go
    async alt(ms) {
      const press = (type, modifiers) => t.cdp('Input.dispatchKeyEvent', { type, key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18, modifiers })
      await press('rawKeyDown', 1)
      await t.sleep(ms)
      await press('keyUp', 0)
    },
    async point(x, y, modifiers = 0) {
      await mouse('mouseMoved', x, y, { modifiers })
    },
    async press(x, y, count = 1) {
      for (const type of ['mousePressed', 'mouseReleased']) await mouse(type, x, y, { button: 'left', clickCount: count })
    },
    async doubleClick(x, y) {
      await t.press(x, y, 1)
      await t.press(x, y, 2)
    },
    mouse,
    // a tap of a finger, or two together (waiting for the answer in between made them two single taps on a slow machine). Safari's engine on a Mac has no touch
    // events: there the mouse presses, and a check of what only a finger does asks can('touch', …)
    async tap(x, y, count = 1) {
      if (WEBKIT) return void (await t.press(x, y))
      const one = () => [
        t.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }),
        t.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      ]
      await Promise.all(Array.from({ length: count }, one).flat())
    },
    async touch(on) {
      await t.cdp('Emulation.setTouchEmulationEnabled', on ? { enabled: true, maxTouchPoints: 5 } : { enabled: false })
    },
    // the page as it is on paper (true), or on the screen again; the page's own preparation (beforeprint, PRN.prepare) is the test's
    async paper(on) {
      await t.cdp('Emulation.setEmulatedMedia', { media: on ? 'print' : '' })
      await t.when((on) => matchMedia('print').matches === on, on)
      await t.frames()
    },
    // one pixel of the screen -> [r, g, b] (a 1 × 1 PNG: the row's filter byte, then the pixel)
    async pixel(x, y) {
      const clip = { x, y, width: 1, height: 1, scale: 1 }
      const png = Buffer.from((await t.cdp('Page.captureScreenshot', { format: 'png', clip })).result.data, 'base64')
      const data = []
      for (let at = 8; at < png.length;) {
        const size = png.readUInt32BE(at)
        if (png.toString('ascii', at + 4, at + 8) === 'IDAT') data.push(png.subarray(at + 8, at + 8 + size))
        at += 12 + size
      }
      return [...inflateSync(Buffer.concat(data)).subarray(1, 4)]
    },
    async shot(name) {
      if (!SHOTS) return
      const png = (await t.cdp('Page.captureScreenshot', { format: 'png' })).result.data
      writeFileSync(join(SHOTS, name + '.png'), Buffer.from(png, 'base64'))
    }
  })
  await t.view()
  await t.go(file)
  return t
}
const KEYS = {
  Escape: ['Escape', 27],
  Enter: ['Enter', 13],
  ArrowDown: ['ArrowDown', 40],
  ArrowRight: ['ArrowRight', 39],
  ArrowLeft: ['ArrowLeft', 37],
  '+': ['BracketRight', 43]
}

// -- the checks

export const errors = [] // the errors of the page nothing caught
const passed = []
const failed = []
const right = (got, want) => {
  try {
    return typeof want === 'function' ? want(got) === true : JSON.stringify(got) === JSON.stringify(want)
  } catch {
    return false // the value has not the form the condition reads
  }
}
// name: short, for the list of checks; sentence: what is true when it passes; want: the value, or a function that says whether a value is right
export function check(name, sentence, got, want) {
  if (right(got, want)) passed.push(name)
  else failed.push({ name, sentence, expected: typeof want === 'function' ? String(want) : JSON.stringify(want), got: JSON.stringify(got) ?? 'undefined' })
}
// a check of a state that comes a moment after an action: f runs in the page again and again until its value is right
export async function checkSoon(t, name, sentence, f, want, ...values) {
  check(name, sentence, await t.soon(f, want, ...values), want)
}

// -- what several tests do on the page

// the middle of a word of the German text, in its n-th paragraph, for a click
export const wordAt = (word, n = 0) => {
  const walk = document.createTreeWalker(document.querySelector(`main .v[data-v="de"] p[data-p="${n}"]`), NodeFilter.SHOW_TEXT)
  for (let node; (node = walk.nextNode());) {
    const i = node.nodeValue.indexOf(word)
    if (i < 0) continue
    const r = document.createRange()
    r.setStart(node, i)
    r.setEnd(node, i + word.length)
    const b = r.getBoundingClientRect()
    return [b.left + b.width / 2, b.top + b.height / 2]
  }
  return null
}
export const readText = () => document.querySelector('main').innerText
// opens the word's box at that place, as the page does, and waits until it has its place
export async function openWord(t, word, n = 0) {
  const at = await t.run(wordAt, word, n)
  await t.run(async (at) => {
    WM.close()
    WM.open(at[0], at[1], document.elementFromPoint(at[0], at[1]))
    await WM.placed?.()
  }, at)
  await t.when(() => WM.isOpen())
}

// fills this browser's storage to the last byte, and empties it again: nothing more can be kept in between. (In pieces of their own: one growing text went to
// the other tab again and again, 85 MB, and that tab was seconds behind)
export const fillStorage = () => {
  let text = 'x'.repeat(1 << 20)
  for (let n = 0; text;) {
    try {
      localStorage.setItem('~full' + n, text)
      n++
    } catch {
      text = text.slice(0, text.length >> 1)
    }
  }
}
export const emptyStorage = () =>
  Object.keys(localStorage)
    .filter((k) => k.startsWith('~full'))
    .forEach((k) => localStorage.removeItem(k))
// Corrections: with Edit Text on, opens the first sentence of a paragraph (key: a0-0:0), and saves a new text for it
export const editText = async (key) => {
  TC.mode('edit')
  const e = paraOf(key, LANGS[0])
  ;(sp(e)[0] || e).click()
  await waitFor(() => !!document.querySelector('.tc-dlg[open] #tc-text'))
  return !!document.querySelector('.tc-dlg[open] #tc-text')
}
export const saveEdit = async (text) => {
  const window_ = document.querySelector('.tc-dlg[open]')
  byId('tc-text').value = text
  window_.querySelector('[data-do=save]').click()
  await waitFor(() => !window_.open)
}
// writes a sticky note at the n-th element of the selector and waits until it is kept
export async function addNote(t, text, selector = 'main [data-tl=main] [data-p]', n = 0) {
  await t.run((selector, n) => void NOTES.addAt(document.querySelectorAll(selector)[n]), selector, n)
  await t.when(() => !!document.querySelector('dialog.pnt-dlg[open] textarea'))
  await t.run((text) => {
    const box = document.querySelector('dialog.pnt-dlg textarea')
    box.value = text
    box.dispatchEvent(new Event('input', { bubbles: true }))
    document.querySelector('.pnt-done').click()
  }, text)
  await t.when((text) => !document.querySelector('dialog.pnt-dlg[open]') && NOTES.notes().some((n) => n.text === text), text)
}

const cut = (s, n = 700) => (s.length > n ? s.slice(0, n) + ' …' : s)
// where the two values part, for long ones
function parting(f) {
  let i = 0
  while (i < f.got.length && f.got[i] === f.expected[i]) i++
  return f.got.length > 120 && !f.expected.includes('=>')
    ? `\n    they part at: … ${f.expected.slice(Math.max(0, i - 20), i + 60)} | … ${f.got.slice(Math.max(0, i - 20), i + 60)}`
    : ''
}
// the end of a test: each failed check with its sentence, the expected and the given value; the last line is for the programs that read the result
export function done() {
  if (!passed.length && !failed.length) failed.push({ name: 'none', sentence: 'the test makes at least one check', expected: '1 or more', got: '0' })
  check('errors', 'no error of the page that nothing caught', errors.slice(0, 3), [])
  for (const f of failed) console.log(`✗ ${f.name}: ${f.sentence}\n    expected ${cut(f.expected)}\n    got      ${cut(f.got)}${parting(f)}`)
  console.log(JSON.stringify({ ok: !failed.length, failed: failed.map((f) => f.name), ...(leftOut.length ? { leftOut } : {}), passed }))
  process.exit(0)
}
function stop(why) {
  console.log(JSON.stringify({ ok: false, failed: [why] }))
  process.exit(1)
}
