// word_lists_test.mjs - the word lists at the end of a reading file: Words and its off-list with their edits (move, reorder, remove, Undo), the rows, the jump to
// the sentence, printing; a word that stands in the text several times is one entry with several marks.
// Usage: node word_lists_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { TWO_WORDS, check, checkSoon, done, makePage, openPage } from './page_test.mjs'

const t = await openPage({ source: TWO_WORDS, name: 'a.txt', words: true, args: ['--level', 'B1', '--word-show', 'dblclick'], width: 1100, height: 800 })
await t.run(() => {
  CP.close()
  window.openList = (sel) => {
    const b = document.querySelector(sel)
    if (b.getAttribute('aria-expanded') !== 'true') b.click()
  }
  window.ids = () => [...byId('wall-word-l').children].map((x) => x.dataset.id)
  window.marks = () => document.querySelectorAll('main .wm[data-k="word"]').length
})
const HARD = 'a0-0:0|schwierige'
const TOGETHER = 'a0-0:1|gemeinsam'

// -- Words ↔ Off-list words: ↓ in Words takes an entry out at once (its mark goes) and the off-list appears with it; the edits (order, removed, count) are what the
// lists' one Apply in Bilingual Reader sends
const moved = await t.run(() => {
  openList('.wallbtn[data-list="word"]')
  const move = () => document.querySelector('#wl-word-p .wmv').click()
  move()
  move()
  openList('.wallbtn[data-kind="word"]')
  return [ids(), marks(), !!document.querySelector('.wallbtn[data-list="word"]'), sent().payload.words.count, document.querySelectorAll('.wall .wallapp').length]
})
check('wall', '↓ moves both words to the off-list: their marks go, Words goes, one Apply sends the count 0', moved, [
  [TOGETHER, HARD],
  0,
  false,
  { word: 0 },
  1
])
const reordered = await t.run(() => {
  const first = byId('wall-word-l').children[0]
  first.focus()
  first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }))
  return [ids(), document.activeElement.dataset.id]
})
check('wallKey', '⌥ ↓ moves the row down, the focus goes with it', reordered, [[HARD, TOGETHER], TOGETHER])
await t.run(() => byId('wall-word-l').scrollIntoView({ block: 'center' }))
const cross = await t.still(() => {
  const b = byId('wall-word-l').children[0].querySelector('.wdel').getBoundingClientRect()
  return [b.left + b.width / 2, b.top + b.height / 2]
})
await t.press(...cross)
await checkSoon(t, 'wallDel', 'a click on × removes the row, and Undo is offered', () => [ids().length, WM.ed.removed.slice(), !byId('wall-word-u').hidden], [
  1,
  [HARD],
  true
])
await t.shot('off-list-words')
await t.run(() => byId('wall-word-u').click())
await checkSoon(t, 'wallUndo', 'Undo brings it back to its place', () => [ids(), WM.ed.removed.length], [[HARD, TOGETHER], 0])
const dragged = await t.run(() => {
  const [a, b] = byId('wall-word-l').children
  const data = { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() }
  const r = a.getBoundingClientRect()
  b.dispatchEvent(new DragEvent('dragstart', data))
  a.dispatchEvent(new DragEvent('dragover', { ...data, clientX: r.left + 5, clientY: r.top + 2 }))
  b.dispatchEvent(new DragEvent('dragend', data))
  return ids()
})
check('wallDrag', 'a row dragged by ≡ over the first one stands before it', dragged, [TOGETHER, HARD])
const undone = await t.run(
  (hard, together) => {
    const list = () => byId('wall-word-l')
    const undo = () => byId('wall-word-u')
    const start = ids().join()
    list().querySelector(`[data-id="${together}"] .wdel`).click()
    const label = undo().textContent
    list().dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, ctrlKey: true, bubbles: true, cancelable: true }))
    const back = ids().join() === start
    list().querySelector(`[data-id="${hard}"] .wmv`).click()
    const again = [marks(), undo().textContent.startsWith('Undo Move of “')]
    undo().click()
    return [label, back, ...again, marks()]
  },
  HARD,
  TOGETHER
)
check('undo', 'Undo names the change it takes back; ⌘ Z in the list undoes too; ↑ marks the word again, Undo takes the mark off', undone, [
  'Undo Removal of “gemeinsam”',
  true,
  1,
  true,
  0
])
const cleared = await t.run(() => {
  store.set(FK('wordEdits'), '')
  RESET.forEach((f) => {
    try {
      f(true)
    } catch {}
  })
  return [!!document.querySelector('.wallbtn[data-list="word"]'), !!document.querySelector('.wallbtn[data-kind="word"]'), marks()]
})
check('reset', 'Clear This File’s Browser Data…: the lists and the marks are the file’s again at once', cleared, [true, false, 2])
const inGerman = await t.run(() => {
  openList('.wallbtn[data-list="word"]')
  setUIL('de')
  const name = document.querySelector('#wl-word-p .wmv')?.getAttribute('aria-label')
  setUIL('en')
  return name
})
check('relang', 'another display language draws an open list again', inGerman, '„schwierige“ aus der Liste nehmen')
await t.run(() => {
  store.set(FK('wordEdits'), '')
  WM.reloadEdits()
})

// -- the rows
await t.run(() => void CP.show('toc'))
const columns = await t.run(() => {
  openList('.wallbtn[data-list="word"]')
  const box = byId('wl-word-p')
  const list = box.querySelector('ul')
  const lefts = new Set([...list.children].map((li) => Math.round(li.getBoundingClientRect().left)))
  const at = (width) => {
    box.style.width = width
    return getComputedStyle(list).gridTemplateColumns.split(' ').length
  }
  const one = list.children.length > 0 && lefts.size === 1 && getComputedStyle(list).columnCount === 'auto'
  const out = [one, at('1000px'), at('700px'), [...box.querySelector('li .wlt').children].map((c) => c.classList[0]).join()]
  at('')
  return out
})
check('wcols', 'the list is one column at every width, each row the word and its body', columns, [true, 1, 1, 'whw,wbd'])
const rows = await t.run(() => {
  const box = byId('wl-word-p')
  return {
    open: !box.hidden,
    rows: [...box.querySelectorAll('li .wlt')].map((x) => x.querySelector('.whw').textContent + ' | ' + x.querySelector('.wmn').textContent),
    examples: [...box.querySelectorAll('li .wex span:first-child')].map((x) => x.textContent + '|' + x.lang),
    'in the contents': !!document.querySelector('.cpm-panel [data-id="wl-word"]'),
    text: box.closest('article')?.id
  }
})
check('wlist', 'Words opens with a row for each word: meaning and example; it is listed in the contents and stands in the last text', rows, {
  open: true,
  rows: ['schwierige | schwierige', 'gemeinsam | gemeinsam'],
  examples: ['Beispiel mit schwierige hier.|de', 'Beispiel mit gemeinsam hier.|de'],
  'in the contents': true,
  text: 'a0-0'
})
const example = await t.run(() => document.querySelector('.wrows .wex')?.textContent)
check('wlex', 'the example is followed by its translation', example, 'Beispiel mit schwierige hier.örnek: schwierige')
const abbreviation = await t.run(() => {
  const e = { w: 'IEDM', k: 'abbr', al: 'en', e: 'International Electron Devices Meeting', m: 'Langform', t: 'uzun biçim' }
  const row = WM.row(e, false, 'de')
  const word = row.querySelector('.whw')
  const was = WORDS.kinds
  WORDS.kinds = ['abbr', 'term', 'word']
  WORDS.items['a0-0:0'].push(e)
  const out = {
    abbreviations: WM.marked('abbr').length,
    'among the words': WM.marked('word').filter((x) => x.e.k === 'abbr').length,
    word: word.textContent + '|' + word.lang,
    meanings: [...row.querySelectorAll('.wmn span')].map((x) => x.lang + ':' + x.textContent),
    'language codes': /\((en|de|tr)\)/.test(row.textContent)
  }
  WORDS.items['a0-0:0'].pop()
  WORDS.kinds = was
  return out
})
check('abbr', 'an abbreviation has the same row in a list of its own and is never counted in Words', abbreviation, {
  abbreviations: 1,
  'among the words': 0,
  word: 'IEDM|en',
  meanings: ['en:International Electron Devices Meeting', 'de:Langform', 'tr:uzun biçim'],
  'language codes': false
})
const jump = await t.run(() => {
  document.querySelectorAll('#wl-word-p .wgo')[1].click()
  const p = paraOf('a0-0:1', LANGS[0])
  return p.classList.contains('flash') || !!p.querySelector('.flash')
})
check('wgo', '↩ marks the word’s sentence', jump, true)
const card = await t.run(() => {
  document.querySelector('#wl-word-p .wract').click()
  const c = CARDS.find((x) => x.w === 'schwierige')
  return c && [c.m, c.s]
})
check('wplus', '+ adds the word to Word Cards with its meaning and its sentence', card, ['schwierige', 'Heute lernen wir eine schwierige Sprache.'])
await t.run(() => {
  SET.set('uiLang', 'de')
  CP.open('peek')
})
await checkSoon(
  t,
  'wlang',
  'the list’s name follows the display language, on its button and in the contents',
  () => ['.wallbtn[data-list="word"]', '#wl-word-p .whw', '.cpm-panel [data-id="wl-word"] .cpm-t'].map((s) => document.querySelector(s)?.textContent),
  ['Wörter (2)', 'schwierige', 'Wörter']
)
await t.run(() => {
  SET.set('uiLang', 'en')
  CP.close()
})

// -- printing: a closed list is printed; one left out in Print… is not (the print window itself is not opened here)
await t.run(() => {
  window.PRINTED = 0
  window.print = () => void window.PRINTED++
})
const tickAndPrint = async () => {
  const before = await t.run(() => PRINTED)
  await t.run(() => void PRN.open())
  await t.when(() => !!document.querySelector('dialog[open] input[data-id="words-wl-word"]'))
  await t.run(() => {
    document.querySelector('dialog[open] input[data-id="words-wl-word"]').click()
    document.querySelector('dialog[open] .prn-go').click()
  })
  await t.when((before) => PRINTED > before, before)
}
const onPaper = () =>
  t.run(() => {
    const box = byId('wl-word-p')
    dispatchEvent(new Event('beforeprint'))
    const shown = !box.hidden
    dispatchEvent(new Event('afterprint'))
    return [shown, !box.hidden]
  })
await t.run(() => void (byId('wl-word-p').hidden = true))
const print = [await onPaper()]
await tickAndPrint()
print.push(await onPaper())
await tickAndPrint()
check('wprint', 'a closed list is printed and closed again after it; one left out in Print… is not printed (on paper, on the screen after it)', print, [
  [true, false],
  [false, false]
])

// -- a phone
await t.view(390, 800, true)
await t.when(() => innerWidth === 390)
await t.run(() => {
  byId('wl-word-p').hidden = false
  byId('wm-lists').scrollIntoView({ block: 'center' })
})
await t.frames()
await t.shot('words-and-terms-phone')
const stacked = await t.run(() => {
  const row = document.querySelector('.wrows li')
  return [row.querySelector('.wlt').getBoundingClientRect().bottom, row.querySelector('.wlb').getBoundingClientRect().top]
})
check('wphone', 'on a phone the buttons of a row stand under its text', stacked, ([text, buttons]) => buttons >= text - 1)
await t.view()

// -- a word that stands in the text three times (twice in one paragraph)
const often =
  'Heute lernen wir eine schwierige Sprache. Wir spielen gemeinsam im Garten.\n\nDie schwierige Prüfung kommt morgen. Danach fragt niemand nach der schwierige Sache.\n'
await t.go(makePage({ source: often, name: 'b.txt', words: true }))
const every = await t.run(async () => {
  const marks = [...document.querySelectorAll('main .v[data-v="de"] .wm')].filter((x) => x.textContent === 'schwierige')
  const out = [marks.map((x) => +x.matches('.wm1')).join('')]
  for (const m of marks) {
    m.scrollIntoView({ block: 'center', behavior: 'instant' })
    await drawn()
    const b = m.getBoundingClientRect()
    WM.open(b.left + b.width / 2, b.top + b.height / 2, m)
    await WM.placed?.()
    await waitFor(() => !byId('wadd').hidden)
    byId('wadd').click()
    await waitFor(() => WC.items.length === 1)
    out.push([WM.boxPart('w').textContent, WC.items[0].s])
    WM.close()
    WC.clear()
  }
  return out
})
check('every', 'a word is marked at every place, bold only the first in the section, and opens with the sentence it stands in', every, [
  '100',
  ['schwierige', 'Heute lernen wir eine schwierige Sprache.'],
  ['schwierige', 'Die schwierige Prüfung kommt morgen.'],
  ['schwierige', 'Danach fragt niemand nach der schwierige Sache.']
])
const once = await t.run(() => {
  const b = document.querySelector('.wallbtn[data-list="word"]')
  if (b.getAttribute('aria-expanded') !== 'true') b.click()
  const rows = [...document.querySelectorAll('#wl-word-p li .whw')].map((x) => x.textContent)
  return {
    rows: rows.filter((x) => x === 'schwierige').length,
    counts: [rows.length, +b.textContent.replace(/\D/g, ''), WM.marked('word').length],
    said: howHtml().includes('opens at each of these places')
  }
})
check(
  'once',
  'the list, its number and the count have the word once, and How This Page Works says so',
  once,
  (v) => v.rows === 1 && new Set(v.counts).size === 1 && v.said === true
)
// "Words per 1000 words" shows the entries, not the marks, and a smaller number takes a word away with all its marks
const inText = () => [WM.marked('word').length, new Set([...document.querySelectorAll('main .wm')].map((x) => x.dataset.id)).size]
await t.run(() => void SET.open('words'))
await t.when(() => !!byId('wper-word')?.checkVisibility())
const per = [await t.run(() => +byId('wper-word').value === Math.round(2000 / WM.wordCount())), await t.run(inText)]
await t.run(() => {
  const i = byId('wper-word')
  i.value = Math.round(1000 / WM.wordCount())
  for (const type of ['input', 'change']) i.dispatchEvent(new Event(type, { bubbles: true }))
})
per.push(await t.soon(inText, [1, 1]))
check('per', 'Words per 1000 words counts entries; a smaller number takes a word away with all its marks', per, [true, [2, 2], [1, 1]])
done()
