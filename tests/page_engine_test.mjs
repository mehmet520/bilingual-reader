// page_engine_test.mjs - the reading page once through, in one browser and one size: it opens, its three layouts, the word's box, a note, a correction, reading
// aloud, Print…; nothing wider than the window, every window of the page inside it, on a touch screen (TOUCH=1) every control answers in 44 px. Made for the
// engine of Safari (ENGINE=webkit, the group webkit of test_all.sh), where the reader has the page on an iPhone; each part has a test of its own that says more.
// Not here, because a Mac has no touch events: a double tap on a word, a swipe to the next text, a long press, the phone's keyboard.
// Usage: [ENGINE=webkit] [SIZE=390,844 TOUCH=1] node page_engine_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { AREAS, GERMAN, HEIGHT, TOUCH, WEBKIT, WIDTH, addNote, can, check, checkSoon, done, editText, openPage, openWord, readText, saveEdit, wordAt } from './page_test.mjs'

const t = await openPage({ source: GERMAN, name: 'a.txt', words: true, width: WIDTH, height: HEIGHT, scale: 2 })
if (TOUCH) {
  await t.touch(true)
  await t.view(WIDTH, HEIGHT, true, 2)
  await t.reload()
}
const settle = () => t.run(async () => void (await settled()))
const shot = (name) => t.shot(`${WEBKIT ? 'webkit' : 'chromium'}-${WIDTH}-${name}`)
// a real click, or a tap, at the middle of an element
const press = async (sel) => {
  const [x, y] = await t.still((sel) => {
    const b = document.querySelector(sel).getBoundingClientRect()
    return [b.x + b.width / 2, b.y + b.height / 2]
  }, sel)
  await (TOUCH ? t.tap(x, y) : t.press(x, y))
  await t.frames()
}
// how far the page, and the element, stand out of the window (px)
const outside = (sel) => {
  const page = document.documentElement.scrollWidth - innerWidth
  const e = sel && [...document.querySelectorAll(sel)].find((x) => x.checkVisibility())
  if (sel && !e) return 'not there'
  const b = e?.getBoundingClientRect()
  return Math.round(Math.max(0, page, ...(b ? [-b.left, b.right - innerWidth, -b.top, b.bottom - innerHeight] : [])))
}
const areas = {} // where a control answers in less than 44 px
const measure = async (name, root) => {
  if (!TOUCH) return
  const bad = await t.js(AREAS(root))
  if (JSON.stringify(bad) !== '[]') areas[name] = bad
}

// -- the page, and its layouts: both languages are there, side by side or one under the other
const first = await t.run(readText)
await shot('page')
check('open', 'the page shows its text and is not wider than the window', [/schwierige Sprache/.test(first), await t.run(outside)], [true, 0])
await measure('toolbar', 'header')
const layouts = {}
for (const layout of ['side', 'paragraph', 'sentence']) {
  await t.run((layout) => void TL.set({ layout }), layout)
  await settle()
  layouts[layout] = await t.run(() => {
    const [a, b] = ['de', 'tr'].map((l) => [...document.querySelectorAll(`main [lang="${l}"]`)].find((e) => e.checkVisibility() && e.getClientRects().length && e.textContent.trim()))
    return [TL.get().shown, !!a && !!b]
  })
  layouts[layout].push(await t.run(outside))
  await shot(layout)
}
check('layouts', 'Side by side, Under each paragraph, Under each sentence: both languages are shown, nothing stands out of the window', layouts, (v) =>
  Object.entries(v).every(([name, [is, both, out]]) => (is === name || (WIDTH < 600 && name === 'side')) && both && out === 0)
)
await t.run(() => void TL.set({ layout: 'paragraph' }))
await settle()

// -- the word's box
if (!TOUCH) {
  await t.run(() => scrollTo(0, 0))
  await t.doubleClick(...(await t.still(wordAt, 'schwierige')))
} else if (can('touch', 'a double tap opens the word’s box')) await t.tap(...(await t.still(wordAt, 'schwierige')), 2)
else await openWord(t, 'schwierige')
await checkSoon(t, 'word', 'a double-click or double tap opens the word’s box with its meaning', () => [WM.isOpen(), WM.boxPart('w')?.textContent], [true, 'schwierige'])
await settle()
await shot('word')
check('wordInside', 'the box stands inside the window', await t.run((f) => (0, eval)(f)('[data-wm-box], .wm-box, .wm'), `(${outside})`), (v) => v === 0 || v === 'not there')
await t.run(() => WM.close())

// -- a note and a correction; both are there after a reload
await addNote(t, 'Eine Notiz')
if (TOUCH) {
  // a tap chooses the text, the bar at the bottom opens it
  await t.run(() => {
    TC.mode('edit')
    paraOf('a0-0:1', LANGS[0]).scrollIntoView({ block: 'center', behavior: 'instant' })
  })
  await press('[data-tl=main] [data-p="1"]')
  await measure('the bar of Edit Text', '.tc-bar')
  await press('.tc-bar [data-b=go]')
  await t.when(() => !!document.querySelector('.tc-dlg[open] #tc-text'))
} else await t.run(editText, 'a0-0:1')
await settle()
await shot('correction')
const window_ = await t.run(outside, '.tc-dlg[open]')
await measure('correction', '.tc-dlg[open]')
await t.run(saveEdit, 'Wir spielen heute drinnen.')
await t.run(() => void TC.mode(null))
await t.reload()
const kept = () => [NOTES.notes().map((n) => n.text), /Wir spielen heute drinnen/.test(document.querySelector('main').textContent)]
check('kept', 'a note and a corrected sentence are there after a reload; the correction’s window stands inside the page’s', [window_, await t.soon(kept, [['Eine Notiz'], true])], [
  0,
  [['Eine Notiz'], true]
])

// -- reading aloud: the player, its button, the frame around the sentence
await t.run(() => void readOn(document.querySelector('[data-tl=main] p[data-p] span.s')))
await t.when(() => RA.state().status === 'playing')
await settle()
await shot('reading')
const player = [await t.run(outside, '.ra-bar'), await t.run(() => !!document.querySelector('.ra-over .ra-line1'))]
await measure('player', '.ra-bar')
await press('.ra-bar .ra-play')
player.push(await t.soon(() => RA.state().status, 'paused'))
await press('.ra-bar .ra-play')
player.push(await t.soon(() => RA.state().status, 'playing'))
check('aloud', 'the player stands inside the window, the sentence has its frame, ▶ pauses and goes on', player, [0, true, 'paused', 'playing'])
await t.run(() => RA.close())

// -- Print…
await t.run(() => {
  window.print = () => void (window.PRINTED = (window.PRINTED || 0) + 1) // the print window itself is not opened here
  more('print').click()
})
await t.when(() => PRN.isOpen())
await settle()
await shot('print')
const printed = [await t.run(outside, 'dialog[open]')]
await measure('print', 'dialog[open]')
await press('dialog[open] .prn-go')
printed.push(await t.soon(() => [PRN.isOpen(), window.PRINTED], [false, 1]))
await t.paper(true)
printed.push(await t.run(() => [document.querySelector('header').checkVisibility(), document.querySelector('main').checkVisibility()]))
await t.paper(false)
check('print', 'Print… opens inside the window and prints once; on paper there is the text without the toolbar', printed, [0, [false, 1], [false, true]])
if (TOUCH) check('areas', 'on a touch screen every control of the toolbar, the correction, the player and Print… answers in 44 px', areas, {})
done()
