// word_box_open_test.mjs - the word's box: how it opens (a double-click or double tap; the pointer that rests; ⌥) and closes (Esc, a click outside, leaving it),
// where it stands (under the sentence, above the word, a sheet at the bottom of a narrow window), and that the first click outside only closes what is open.
// Usage: node word_box_open_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { TWO_WORDS, check, checkSoon, done, openPage, openWord, wordAt } from './page_test.mjs'

const t = await openPage({ source: TWO_WORDS, name: 'a.txt', words: true, args: ['--level', 'B1', '--word-show', 'dblclick'], width: 1100, height: 800 })
const isOpen = () => WM.isOpen()
const openedWord = () => [WM.isOpen(), WM.part('w').textContent]

check('defaultOn', 'Look Up Words is on from the start', await t.run(() => LOOKUP === true && byId('lookup').checked), true)
await t.shot('word-meanings-note')
const hint = await t.run(() => {
  const b = document.querySelector('.wm-tip')
  const said = b.textContent.includes('Words with a dotted underline')
  b.querySelector('button').click()
  return [said, b.isConnected, store.get('wordsTip')]
})
check('tip', 'the first page with meanings says once what the dotted underline is; closed, it is remembered', hint, [true, false, '1'])
const inHelp = () => howHtml().includes('A double-click') && keyGroups().some((g) => g.rows.some((r) => r[0] === 'Word box'))
check('help', 'How This Page Works names the double-click, Keyboard Shortcuts the word box', await t.run(inHelp), true)

// -- a click reads, a double-click opens
await t.run(() => {
  setTts(true)
  CP.close() // the panel would cover the text
})
await t.when(() => CP.state() === '')
const word = await t.still(wordAt, 'Geduld')
await t.press(...word)
await checkSoon(t, 'singleReads', 'one click on a word reads the sentence aloud', () => !!speakingEl, true)
check('singleClosed', 'one click does not open the box', await t.run(isOpen), false)
await t.run(() => {
  stopSpeak()
  ttsHi(null)
})
await t.frames()
await t.doubleClick(...word)
await checkSoon(
  t,
  'pop',
  'a double-click opens the box with the word and the focus in it; the mock has no meaning for it and no translated sentence; a marked word has its meaning',
  () => [
    WM.isOpen(),
    WM.part('w').textContent,
    WM.part('m').textContent,
    WM.part('t').textContent,
    document.activeElement === WM.box(),
    meaningOf('schwierige', document.querySelector('main .v[data-v="de"] p[data-p="0"]'))?.m
  ],
  [true, 'Geduld', '', '', true, 'schwierige']
)
await t.sleep(400) // a click would have begun to read by now
check('dblNoRead', 'a double-click does not read aloud', await t.run(() => !speakingEl), true)

// -- closing
await t.key('Escape')
const close = [await t.soon(isOpen, false), await t.run(() => !!document.activeElement?.closest('main [data-p]'))]
await openWord(t, 'schwierige')
close.push(
  await t.run(() => {
    const press = { bubbles: true, isPrimary: true, button: 0 }
    for (const type of ['pointerdown', 'pointerup']) document.querySelector('header').dispatchEvent(new PointerEvent(type, press))
    return [WM.isOpen(), !!WM.part('close')]
  })
)
check('close', 'Esc closes the box and the focus is back in the sentence; a press outside closes it; it has a × for touch', close, [false, true, [false, true]])

// a double tap: the taps are sent together (waiting for the answer in between made them two single taps on a slow machine)
const tap = () => [
  t.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: word[0], y: word[1] }] }),
  t.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
]
await Promise.all([...tap(), ...tap()])
await checkSoon(t, 'tap', 'a double tap opens the box', openedWord, [true, 'Geduld'])

// -- Show meaning: hover (WCAG 1.4.13): opens after the pointer rests 500 ms on a marked word, takes no focus, stays while the pointer moves into the box, closes
// after it left both or with Esc
const AWAY = [5, 700]
await t.run(() => {
  WM.close()
  WORDS.show = 'hover'
  scrollTo(0, 0)
})
const first = await t.still(wordAt, 'schwierige')
const second = await t.still(wordAt, 'gemeinsam', 1)
await t.point(...first)
await t.sleep(200) // the pointer has not rested long enough
const hover = { 'after 200 ms': await t.run(isOpen) }
hover.rested = await t.soon(() => [...[WM.isOpen(), WM.part('w').textContent], document.activeElement === WM.box()], [true, 'schwierige', false])
const box = await t.still(() => {
  const b = WM.box().getBoundingClientRect()
  return [b.left + b.width / 2, b.top + b.height / 2]
})
await t.point(...box)
await t.sleep(500) // longer than it takes to close
hover['in the box'] = await t.run(isOpen)
await t.point(...AWAY)
hover.left = await t.soon(isOpen, false)
await t.point(...first)
hover['back again'] = await t.soon(isOpen, true)
await t.key('Escape')
hover.Esc = await t.soon(isOpen, false)
check('hover', 'hover: opens when the pointer has rested, without the focus; stays while the pointer is in the box; closes when it leaves or with Esc', hover, {
  'after 200 ms': false,
  rested: [true, 'schwierige', false],
  'in the box': true,
  left: false,
  'back again': true,
  Esc: false
})

// ⌥: only while it is held
await t.point(...AWAY)
await t.run(() => void (WORDS.show = 'alt'))
await t.point(...first)
await t.sleep(700) // longer than a resting pointer needs in the other mode
const alt = [await t.run(isOpen)]
await t.point(first[0] + 1, first[1], 1)
alt.push(await t.soon(isOpen, true))
check('alt', 'hover with ⌥: the resting pointer opens nothing, with ⌥ held the box opens', alt, [false, true])

// another marked word while a box is open: the old one closes at once, the new one opens without waiting
await t.point(...AWAY)
await t.run(() => {
  WM.close()
  WORDS.show = 'hover'
})
await t.point(...second)
const swap = [await t.soon(openedWord, [true, 'gemeinsam'])]
await t.point(...first)
await t.sleep(80) // far less than the 500 ms of a first box
swap.push(await t.run(openedWord))
check('swap', 'from one open box to another marked word: that one opens without waiting', swap, [
  [true, 'gemeinsam'],
  [true, 'schwierige']
])
await t.point(...AWAY)
await t.when(() => !WM.isOpen())

// -- keys, settings
const keysOn = (sel) => {
  const b = document.querySelector(sel)
  b.focus()
  b.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }))
  return CP.view()
}
await t.run(() => void CP.show('toc'))
const keys = [await t.run(keysOn, '.rv-skip')]
await t.run(() => {
  CP.show('toc')
  SET.open('general')
})
await t.when(() => !!document.querySelector('.spm-panel .spm-x')?.offsetParent)
keys.push(await t.run(keysOn, '.spm-panel .spm-x'))
await t.run(() => {
  SET.close()
  CP.show('toc')
  CP.close()
  document.activeElement?.blur()
})
check('keysBtn', 'a single-key shortcut works with the focus on a link (? opens Keyboard Shortcuts) and waits while Settings is open', keys, ['keys', 'toc'])
const showMeaning = await t.run(() => {
  SET.open('words')
  SET.close()
  const s = byId('wshow')
  const before = [!byId('wshowrow').hidden, s.value === wShow()]
  s.value = 'alt'
  s.dispatchEvent(new Event('change'))
  const chosen = [store.get('wordShow'), wShow()]
  store.set('wordShow', '')
  return [...before, ...chosen, wShow()]
})
check('wshow', 'Show Meaning in Settings shows the choice in use; the reader’s own comes before the file’s', showMeaning, [true, true, 'alt', 'alt', 'hover'])
check(
  'noteInert',
  'a closed notice leaves the page (it is not in the tab order)',
  await t.run(() => {
    const n = note('x')
    n.close()
    return n.el.isConnected
  }),
  false
)

// -- where it stands. WM.placed() waits for the last placing (Floating UI, before the next frame)
const position = await t.run(async () => {
  WM.close()
  const word = document.querySelector('main .v[data-v="de"] p[data-p="0"] .wm')
  const sentence = word.closest('.s[data-s]') || word.closest('[data-p]')
  const open = async () => {
    const b = word.getBoundingClientRect()
    WM.open(b.left + b.width / 2, b.top + b.height / 2, word, true)
    await WM.placed?.()
    return [WM.box().getBoundingClientRect(), b]
  }
  const [under] = await open()
  const auto = { below: Math.round(under.top - sentence.getBoundingClientRect().bottom), example: WM.part('x').textContent }
  WM.close()
  const choice = byId('wpos')
  choice.value = 'above'
  choice.dispatchEvent(new Event('change'))
  const room = document.createElement('div') // above the word: the box keeps clear of the toolbar
  room.style.height = '400px'
  document.querySelector('main').prepend(room)
  scrollTo(0, 0)
  await drawn()
  const [over, b] = await open()
  const above = { above: Math.round(b.top - over.bottom), kept: store.get('wordPos'), row: !byId('wposrow').hidden, side: WM.box().dataset.side }
  above.notch = getComputedStyle(WM.box(), '::before').display
  WM.close()
  room.remove()
  store.set('wordPos', '')
  return { auto, above }
})
const near = (x) => x >= 6 && x <= 10
check(
  'pos',
  'the box stands 8 px under the sentence; with Word box position Above the Word 8 px over the word, with its notch; it shows the engine’s example',
  position,
  ({ auto, above }) =>
    near(auto.below) &&
    auto.example.startsWith('Beispiel mit schwierige hier.') &&
    near(above.above) &&
    above.kept === 'above' &&
    above.row &&
    above.side === 'above' &&
    above.notch === 'block'
)
await t.view(600, 800)
await t.when(() => innerWidth === 600)
const sheet = await t.run(async () => {
  WM.close()
  const word = document.querySelector('main .v[data-v="de"] .wm')
  const open = async () => {
    const b = word.getBoundingClientRect()
    WM.open(b.left + 2, b.top + b.height / 2, word)
    await WM.placed?.()
    return [WM.box().getBoundingClientRect(), b]
  }
  word.scrollIntoView({ block: 'center', behavior: 'instant' })
  const [low] = await open()
  const player = document.body.classList.contains('player') ? byId('player').offsetHeight : 0
  const bottom = [Math.abs(innerHeight - 8 - player - low.bottom) < 2, Math.round(low.left), !!WM.box().dataset.side]
  WM.close()
  // a word low in the window: the box stands at the top, not over the word
  const room = document.createElement('div')
  room.style.height = '900px'
  document.querySelector('main').prepend(room)
  scrollBy({ top: word.getBoundingClientRect().top - innerHeight * 0.8, behavior: 'instant' })
  const [high, b] = await open()
  const top = [WM.box().dataset.sheet, high.bottom < b.top && high.top >= 8]
  WM.close()
  room.remove()
  return [bottom, top]
})
check(
  'sheet',
  'in a window up to 600 px the box is a sheet: 8 px from the sides above the player, without the notch; at the top when the word stands low',
  sheet,
  [
    [true, 8, false],
    ['top', true]
  ]
)
await t.view()

// -- light dismiss (ui-template.md §10.8): with ⋯ More, ⚙ Settings or the box open, the first click on the text only closes it (the page gets no click: no reading
// starts); the next click is the page's again
await t.run(() => {
  WM.close()
  window.CLICKS = 0
  document.addEventListener('click', (e) => void (CLICKS += !!e.target.closest('main')))
  scrollTo(0, 0)
})
const clickOn = async (sel) => {
  const at = await t.still((sel) => {
    const b = document.querySelector(sel).getBoundingClientRect()
    return [b.left + 6, b.top + Math.min(10, b.height / 2)]
  }, sel)
  await t.press(...at)
}
const TEXT = 'main .v[data-v="de"] [data-p]'
const clicks = () => t.run(() => CLICKS)
const dismiss = {}
await t.run(() => byId('morebtn').click())
const more = () => !byId('moremenu').hidden
dismiss.more = [await t.soon(more, true)]
await clickOn(TEXT)
dismiss.more.push(await t.soon(more, false), await clicks())
await t.run(() => byId('menubtn').click())
dismiss.settings = [await t.soon(() => SET.isOpen(), true)]
await clickOn(TEXT)
dismiss.settings.push(await t.soon(() => SET.isOpen(), false), await clicks())
await openWord(t, 'schwierige')
await clickOn('h1, header .ttl, main article h2')
dismiss.box = [await t.soon(isOpen, false), await clicks()]
await clickOn(TEXT)
dismiss.next = await t.soon(() => CLICKS, 1)
check('dismiss', 'the first click on the text only closes the open menu, Settings or box; the next one is the page’s', dismiss, {
  more: [true, false, 0],
  settings: [true, false, 0],
  box: [false, 0],
  next: 1
})
done()
