// word_box_modes_test.mjs - what opens over a word: ⌥ opens one box only (the note's preview, the word's box or Ask AI), a word without a meaning opens only with
// a double-click, a word written again opens with its own sentence, and the first word hint is a strip on a phone.
// Usage: node word_box_modes_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { GERMAN, addNote, check, done, openPage } from './page_test.mjs'

const t = await openPage({ source: GERMAN, name: 'a.txt', words: true })
const PARAGRAPHS = 'main .v[data-v="de"] [data-p]'
// what is open over the text, by its kind: word (the word's box), note (a sticky note's preview), ai (a window), bar (Ask AI's buttons)
const opened = () => {
  const kind = (e) => (/wpop/.test(e.className) ? 'word' : /pnt-peek/.test(e.className) ? 'note' : 'other')
  const boxes = [...document.querySelectorAll('[popover]:popover-open')].map(kind)
  const windows = [...document.querySelectorAll('dialog[open]')].map((e) => (/aib/.test(e.className) ? 'ai' : 'window'))
  const bars = [...document.querySelectorAll('.aib-bar')].filter((b) => !b.hidden).map(() => 'bar')
  return { over: [...boxes, ...windows].join('+'), bars: bars.length }
}
const over = async () => (await t.run(opened)).over
const closeAll = () =>
  t.run(() => {
    PC.popover.close('host')
    document.querySelectorAll('dialog[open]').forEach((d) => d.close())
  })

// the first word hint on a phone: a strip at the bottom, from edge to edge, with ×
await t.view(390, 844)
await t.reload()
await t.when(() => !!document.querySelector('.wm-tip'))
const strip = await t.run(async () => {
  await settled()
  const b = document.querySelector('.wm-tip')
  const r = b.getBoundingClientRect()
  const x = b.querySelector('button')
  return [Math.round(r.left), Math.round(document.documentElement.clientWidth - r.right), r.height <= 56, x.textContent, x.getAttribute('aria-label')]
})
check('tip', 'the first word hint on a phone: a strip from edge to edge, one line high, with × to close it', strip, [0, 0, true, '×', 'Close'])
await t.shot('word-hint-390')
await t.view()

// ⌥ with text marked (Note Preview and Show meaning on "Hover with ⌥"): over a sticky note only its preview, over a word with a meaning only its box,
// over the marked text and anywhere else only Ask AI; a short press too
await t.run(() => {
  localStorage.clear()
  store.set('wordShow', 'alt')
  SET.set('notePreviewOpen', 'alt')
})
await t.reload()
await addNote(t, 'Notiz', PARAGRAPHS, 1)
await t.when(() => !!document.querySelector('.pnt-mark'))
const overWithAlt = async (sel, hold) => {
  const middle = (sel, all) => {
    const marked = [...document.querySelectorAll(all)].pop()
    getSelection().selectAllChildren(marked)
    document.activeElement.blur()
    const b = (sel ? document.querySelector(sel) : marked).getBoundingClientRect()
    return [b.left + Math.min(b.width / 2, 30), b.top + b.height / 2]
  }
  const at = await t.run(middle, sel, PARAGRAPHS)
  await t.point(3, 400)
  await t.point(...at)
  await t.frames()
  await t.alt(hold)
  await t.soon(opened, (v) => v.over !== '')
  await t.sleep(150) // nothing else opens after it
  const open = await over()
  await closeAll()
  await t.frames()
  return open
}
const MARK = '.pnt-mark'
const WORD = 'main .v[data-v="de"] .wm'
const option = {}
for (const [name, sel, hold] of [
  ['note', MARK, 300],
  ['note, short', MARK, 25],
  ['word', WORD, 300],
  ['word, short', WORD, 25],
  ['marked text', '', 300],
  ['heading', 'main h2,main h1', 300]
])
  option[name] = await overWithAlt(sel, hold)
check('option', '⌥ with text marked opens one box only: the note’s preview over a note, the word’s box over a word, Ask AI elsewhere', option, {
  note: 'note',
  'note, short': 'note',
  word: 'word',
  'word, short': 'word',
  'marked text': 'ai',
  heading: 'ai'
})

// a word without a meaning, in each Show meaning mode: the resting pointer and ⌥ open nothing, a double-click its box; the word stays marked, and nothing of
// Ask AI shows on it (no buttons, no window with ⌥); with a paragraph marked ⌥ over such a word is Ask AI
const plainWord = (all) => {
  const walk = document.createTreeWalker(document.querySelector(all), NodeFilter.SHOW_TEXT)
  for (let n; (n = walk.nextNode());) {
    const i = n.nodeValue.indexOf('lernen')
    if (i < 0) continue
    const r = document.createRange()
    r.setStart(n, i)
    r.setEnd(n, i + 6)
    const b = r.getBoundingClientRect()
    return [b.left + b.width / 2, b.top + b.height / 2]
  }
}
const lastLine = (all) => {
  const r = document.createRange()
  r.selectNodeContents([...document.querySelectorAll(all)].pop())
  const b = r.getClientRects()[0]
  return [b.left + 2, b.top + b.height / 2, b.right - 4]
}
const ALT = 150
const nothing = async (ms) => {
  await t.sleep(ms) // longer than the boxes need to open (a pointer that rests 500 ms)
  return t.run(opened)
}
const empty = { over: '', bars: 0 }
const plain = {}
for (const mode of ['hover', 'alt', 'dblclick']) {
  await t.run((mode) => {
    store.set('wordShow', mode)
    getSelection().removeAllRanges()
    document.activeElement.blur()
  }, mode)
  const at = await t.run(plainWord, PARAGRAPHS)
  const pointAgain = async () => {
    await t.point(3, 500)
    await t.point(...at)
  }
  await pointAgain()
  const seen = { rest: await nothing(700) }
  await t.alt(ALT)
  seen.alt = await nothing(350)
  await closeAll()
  await pointAgain()
  await t.doubleClick(...at)
  seen.double = await t.soon(opened, { over: 'word', bars: 0 })
  seen.marked = await t.run(() => String(getSelection()))
  await t.run(() => void PC.popover.close('esc'))
  seen.after = await nothing(1200)
  await t.alt(ALT)
  seen.altAfter = await nothing(350)
  await closeAll()
  await t.run(() => getSelection().removeAllRanges())
  const [x, y, end] = await t.run(lastLine, PARAGRAPHS)
  await t.mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 })
  await t.mouse('mouseMoved', end, y, { button: 'left', buttons: 1, clickCount: 1 })
  await t.mouse('mouseReleased', end, y, { button: 'left', buttons: 0, clickCount: 1 })
  await t.when(() => String(getSelection()).length > 5)
  await t.frames()
  await pointAgain()
  await t.frames()
  await t.alt(ALT)
  seen.withText = (await t.soon(opened, (v) => v.over !== '')).over
  await closeAll()
  await t.frames()
  plain[mode] = seen
}
const wanted = { rest: empty, alt: empty, double: { over: 'word', bars: 0 }, marked: 'lernen', after: empty, altAfter: empty, withText: 'ai' }
check(
  'plain',
  'a word without a meaning opens only with a double-click, in each Show meaning mode, and stays marked; Ask AI opens there only for marked text',
  plain,
  {
    hover: wanted,
    alt: wanted,
    dblclick: wanted
  }
)

// a marked word written once more in the last paragraph: opened there, its card carries that sentence
await t.run(() => {
  store.set('wordShow', '')
  getSelection().removeAllRanges()
  CP.close()
  WC.clear()
  setLookup(true)
})
const again = async (all) => {
  const p = [...document.querySelectorAll(all)].pop()
  const first = document.querySelector('main .v[data-v="de"] .wm')
  const word = first.textContent
  const entry = WM.entry(word, first)
  const was = WM.entry
  WM.entry = (x, h) => (x === word ? entry : was(x, h)) // the lists know the word only in the first paragraph
  ;(p.querySelector('.s[data-s]:last-of-type') || p).append(' ' + word + ' hilft.')
  p.scrollIntoView({ block: 'center' })
  await drawn()
  const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT)
  let node
  while ((node = walk.nextNode()) && !node.nodeValue.includes(word)) {}
  const r = document.createRange()
  r.setStart(node, node.nodeValue.indexOf(word) + 1)
  r.setEnd(node, node.nodeValue.indexOf(word) + 2)
  const b = r.getBoundingClientRect()
  const open = async () => {
    WM.open(b.left + 1, b.top + b.height / 2, node.parentElement, false, null)
    await waitFor(() => WM.isOpen())
    await drawn()
  }
  const add = () => byId('wadd')
  await open()
  const offered = !add().hidden
  add().click()
  await waitFor(() => !WM.isOpen())
  const card = WC.items[0]?.s || ''
  const out = { offered, cards: WC.items.length, sentence: card.includes(word + ' hilft') && !card.includes('Heute'), open: WM.isOpen() }
  await open()
  out.again = [add().disabled, add().textContent]
  WM.close()
  WM.entry = was
  setLookup(false)
  return out
}
check(
  'pick',
  'a word opened where it stands a second time: its card has that sentence, the box closes, and the word is then In Word Cards',
  await t.run(again, PARAGRAPHS),
  {
    offered: true,
    cards: 1,
    sentence: true,
    open: false,
    again: [true, 'In Word Cards']
  }
)
done()
