// page_print_test.mjs - Print… on the reading page: from ⋯ More and ⌘ P, its one list of parts, Cancel and Print…, a dark theme printed light, nothing
// fixed on paper, and the range This Text / All Texts / Selected Texts… of a file with several texts.
// Usage: node page_print_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { GERMAN, addNote, check, checkSoon, done, makePage, openPage } from './page_test.mjs'

const t = await openPage({ source: GERMAN, name: 'a.txt', words: true })
const cancel = async () => {
  await t.run(() => void PRN.close())
  await t.frames() // its close event has come: a window opened again before it would take the event for its own
}
const LIST = 'dialog[open] input[data-id="words-wl-word"]' // the words' list in Include in print

await t.run(() => {
  window.print = () => void (window.PRINTED = (window.PRINTED || 0) + 1) // the print window itself is not opened here
  byId('morebtn').click()
  byId('mPrint').click()
})
const pageBlock = () => PRN.isOpen() && !!document.querySelector('dialog[open] #brprint')
await checkSoon(t, 'printMenu', 'Print… in ⋯ More opens the print module with the page’s own block', pageBlock, true)
await cancel()

// Cancel keeps the stored choice of the word lists, Print… keeps the new one
await t.key('p', 4)
const printKey = [await t.soon(() => PRN.isOpen(), true)]
const untick = (sel) => {
  const box = document.querySelector(sel)
  const was = !!box && box.checked
  if (was) box.click()
  return [!!box, was]
}
await t.when((sel) => !!document.querySelector(sel), LIST)
printKey.push(...(await t.run(untick, LIST)))
await cancel()
printKey.push(await t.run(() => WM.printKinds().includes('word')))
await t.run(() => void PRN.open())
await t.when((sel) => !!document.querySelector(sel), LIST)
await t.run(untick, LIST)
await t.run(() => document.querySelector('dialog[open] .prn-go').click())
printKey.push(await t.soon(() => [!WM.printKinds().includes('word'), window.PRINTED], [true, 1]))
check('printKey', '⌘ P opens Print…; Cancel keeps the stored choice, Print… keeps the new one and prints once', printKey, [true, true, true, true, [true, 1]])
check(
  'beforePrint',
  'a word list left out is hidden on paper',
  await t.run(() => {
    const p = byId('wl-word-p')
    dispatchEvent(new Event('beforeprint'))
    const hidden = getComputedStyle(p).display === 'none' || p.hidden || p.classList.contains('prn-off')
    dispatchEvent(new Event('afterprint'))
    PRN.set('words-wl-word', true)
    return hidden
  }),
  true
)
await t.run(() => void PRN.open())
await t.when((sel) => !!document.querySelector(sel), LIST)
const partLists = (sel) => [
  [...document.querySelectorAll('dialog[open] fieldset')].map((f) => f.querySelector('legend').textContent),
  !!document.querySelector(sel)
]
check('printOne', 'one list of parts, Include in print, and the word lists stand in it', await t.run(partLists, LIST), [['Include in print'], true])
await t.run(() => void PRN.close())

// from a dark theme the reader edited, at the first use (the word hint still open), with a notice, a sentence picked for editing and the player
await t.run(() => {
  Object.keys(localStorage)
    .filter((k) => /wordsTip/.test(k))
    .forEach((k) => localStorage.removeItem(k))
  localStorage.setItem('reading-page.theme', JSON.stringify({ mode: 'dark', light: 'sepia', dark: 'night' }))
  const own = { night: { t: { paper: '#101418', ink: '#f0e0d0', 'g-de': '#99e6a7' } }, sepia: { t: { paper: '#fff6e0' } } }
  localStorage.setItem('reading-page.themes', JSON.stringify(own))
})
await t.reload()
const theme = () => {
  const r = document.documentElement
  const own = (k) => r.style.getPropertyValue(k)
  return [r.dataset.theme, getComputedStyle(r).getPropertyValue('--paper').trim(), own('--ink'), own('--g-de'), r.style.length]
}
const dark = await t.run(theme)
await t.run(() => {
  WM.firstNote()
  PC.notify('x', { stay: true })
  byId('edsel').hidden = false
  TMR.start({ mode: 'down', min: 5 })
  dispatchEvent(new Event('beforeprint'))
})
await t.paper(true)
const light = (v) => JSON.stringify(v.slice(0, 4)) === JSON.stringify(['sepia', '#fff6e0', '', ''])
const onPaper = await t.soon(theme, light)
const textAndLists = () => [document.querySelector('.rows').getBoundingClientRect().bottom, document.querySelector('#wm-lists').getBoundingClientRect().top]
check('printOrder', 'side by side: the text ends above the word lists', await t.run(textAndLists), ([bottom, top]) => bottom <= top + 1)
await t.shot('print-from-night')
const fixedOrButton = () =>
  [...document.querySelectorAll('body *')]
    .filter((e) => {
      if (!e.getClientRects().length) return false
      const c = getComputedStyle(e)
      return c.visibility !== 'hidden' && (c.position === 'fixed' || c.position === 'sticky' || (e.localName === 'button' && !e.closest('.wm')))
    })
    .map((e) => e.id || e.className || e.localName)
const fixed = await t.soon(fixedOrButton, [])
await t.paper(false)
await t.run(() => void dispatchEvent(new Event('afterprint')))
const after = await t.soon(theme, dark)
check(
  'printDark',
  'a page in Night prints in the reader’s light theme with its own edit, nothing of the dark one; after it Night is back',
  [dark.slice(0, 2), onPaper.slice(0, 4), JSON.stringify(after) === JSON.stringify(dark)],
  [['night', '#101418'], ['sepia', '#fff6e0', '', ''], true]
)
const hint = await t.run(() => !!document.querySelector('.wm-tip'))
check('printFixed', 'no fixed element and no button of the page on paper; the word hint is still there after it', [fixed, hint], [[], true])

// -- a file with several texts, as a page of a collection: two modules, a lesson in the first
const range = [await t.run(() => PRN.rangeValue())] // one text: no range
const several = makePage({
  name: 'm.md',
  words: true,
  source:
    '# Eins\n\nHeute lernen wir eine neue Sprache.\n\nWir spielen im Garten.\n\n# Zwei\n\nDie Kinder malen Bilder.\n\n# Drei\n\nMorgen fahren wir ans Meer.\n'
})
const at = (n) => `<article class="item" id="a0-${n}">`
const block = (i, title) => `<section class="module" id="s${i}"><h2 class="modh">${title}</h2>`
writeFileSync(
  several,
  readFileSync(several, 'utf8')
    .replace(at(0), () => block(0, 'Block A') + at(0))
    .replace(at(1), () => '<h2 class="lesson">Lektion 2</h2>' + at(1))
    .replace(at(2), () => '</section>' + block(1, 'Block B') + at(2))
    .replace(/(<article class="item" id="a0-2">[^]*?<\/article>)/, '$1</section>')
)
await t.go(several)
range.push(
  await t.run(() => {
    const all = PRN.rangeValue()
    setView('single')
    const one = PRN.rangeValue() // until a choice it follows View
    setView('seamless')
    localStorage.setItem(FK('pdfwhat'), 'this') // the choice of an earlier version
    return [all, one]
  })
)
await t.reload()
const carried = await t.run(() => [PRN.rangeValue(), localStorage.getItem(FK('pdfwhat'))])
for (const i of [0, 1]) await addNote(t, 'Notiz ' + i, `#${await t.run((i) => TEXTS[i].id, i)} .v.on [data-p]`)
await t.run(() => void PRN.open())
await t.when(() => !!document.querySelector('.prn-dlg [data-range]'))
carried.push(
  ...(await t.run(() => {
    const name = (b) => b.textContent.replace('✓ ', '') + (b.getAttribute('aria-checked') === 'true' ? '*' : '')
    const names = [...document.querySelectorAll('.prn-dlg [data-range]')].map(name)
    return [names.join(), document.querySelectorAll('.prn-dlg select').length]
  }))
)
range.push(carried)
await cancel()
const read = async (n) => {
  await t.run((n) => void showText(TEXTS[n], true, true), n)
  await t.when((n) => SP.cur === TEXTS[n] && TEXTS.every((a) => a === SP.cur || !a.checkVisibility()), n)
  await t.sleep(200) // the notes look for their places again a moment after the text changes, and no state of the page says that they have: printed at once, the note of
  // the text before stood on the paper with its text (1 run of 20 on a slow machine)
}
await t.run(() => void setView('single'))
await read(1)
// reads something of the page as it is on paper
const printed = async (f, ...values) => {
  await t.run(() => void PRN.prepare())
  await t.paper(true)
  const v = await t.run(f, ...values)
  await t.paper(false)
  await t.run(() => void PRN.restore())
  return v
}
const has = (...words) => words.map((w) => +document.querySelector('main').innerText.includes(w)).join('')
const inPrint = () => printed(has, 'Sprache.', 'malen', 'Meer', 'Notiz 0', 'Notiz 1')
const withLists = () => printed(() => !!byId('wm-lists') && byId('wm-lists').checkVisibility() && /Meer/.test(document.querySelector('main').innerText))
range.push(await inPrint())
await read(2)
const lists = [await t.run(() => !!byId('wm-lists').querySelector('.wpan')), await withLists()]
await t.run(() => void PRN.setRange('all'))
lists.push(await withLists())
range.push(lists)
await read(1)
range.push(await inPrint(), await t.run(() => [SP.cur === TEXTS[1], document.querySelectorAll('.prn-off').length]))
check(
  'range',
  'the range of an earlier version is carried over once; This Text prints the text being read with its own note, All Texts everything, and the page is as before',
  range,
  [null, ['all', 'this'], ['this', null, 'This Text*,All Texts,Selected Texts…', 2], '01001', [true, false, true], '11111', [true, 0]]
)

// Selected Texts…: the texts in a list under their module and lesson titles, the one being read checked
await t.run(() => {
  window.PRINTED = 0
  window.print = () => void window.PRINTED++
  PRN.open()
})
await t.when(() => !!document.querySelector('[data-range=some]'))
await t.run(() => document.querySelector('[data-range=some]').click())
await t.when(() => !!document.querySelector('.prn-list input'))
const ticks = () =>
  [...document.querySelectorAll('.prn-list input')].map((c) => c.closest('label').textContent.trim() + (c.indeterminate ? '~' : c.checked ? '*' : '')).join()
const chosen = [await t.run(ticks)]
await t.run(() => {
  for (const title of ['Zwei', 'Eins', 'Drei']) [...document.querySelectorAll('.prn-list label')].find((l) => l.textContent.trim() === title).click()
})
chosen.push(await t.run(ticks))
await t.run(() => document.querySelector('.prn-go').click())
await t.when(() => window.PRINTED === 1) // the window's own printing is over
await t.frames()
chosen.push(await t.run(() => localStorage.getItem(PRN.rangeKey)))
check(
  'texts',
  'two texts chosen in the list print with the titles they stand under, their notes and their words',
  [chosen, await inPrint(), await printed(has, 'Block A', 'Eins', 'Lektion 2', 'Zwei', 'Block B', 'Drei')],
  [['Block A~,Eins,Lektion 2*,Zwei*,Block B,Drei', 'Block A~,Eins*,Lektion 2,Zwei,Block B*,Drei*', '["a0-0","s1"]'], '10110', '110011']
)
done()
