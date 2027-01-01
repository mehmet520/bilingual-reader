// window_language_test.mjs - the display language changes while a window is open (also from another tab): the window then shows what it shows when it is opened
// in that language. Ten windows. Usage: node window_language_test.mjs <repo>   -> page_test.mjs
import { check, done, openPage } from './page_test.mjs'

const source =
  '# Bericht\n\nHeute lernen wir eine schwierige Sprache. Das braucht vor allem Geduld.\n\nWir spielen gemeinsam im Garten. Die Arbeit kommt danach.\n'
const t = await openPage({ source, words: true, args: ['--level', 'B1'], width: 1280, height: 900 })
const line = () => document.querySelector('main [data-tl=main] [data-p]')
const LINE = `(${line})()`
const WINDOWS = {
  ask: [`AI.ask('save',{el:${LINE},text:'Heute'})`, 'dialog[open]'],
  print: ['PRN.open()', 'dialog[open]'],
  note: [`NOTES.addAt(${LINE})`, 'dialog[open]'],
  folder: ['AI.chooseFolder()', 'dialog[open]'],
  copy: [`saveCopy('a.html','x')`, 'dialog[open]'],
  edit: [`TC.edit(document.querySelector('main .v[data-v="de"] [data-p="0"]'))`, '.tc-dlg'],
  timer: ['TMR.open()', '.ptm-panel,.ptm'],
  settings: [`SET.open('general')`, '.spm-panel'],
  word: [`document.querySelector('main [data-tl=main] .wm').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`, '.wpop,.pc-pop'],
  how: [`CP.show('how')`, '.cpm-panel']
}
// the window's own texts (not the reader's text in it): what stands there and the names for a screen reader
const texts = (sel) => {
  const box = [...document.querySelectorAll(sel)].filter((e) => e.open || e.getClientRects().length).pop()
  if (!box) return null
  const out = []
  const walk = document.createTreeWalker(box, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
  for (let n; (n = walk.nextNode());) {
    if (n.nodeType === 3) {
      const own = n.nodeValue.trim() && n.parentElement.getClientRects().length
      if (own && !n.parentElement.closest('.v,textarea,pre,blockquote,option,[translate=no]')) out.push(n.nodeValue.trim())
    } else if (n.getClientRects().length) for (const a of ['title', 'aria-label', 'placeholder']) if (n.getAttribute(a)) out.push(a + ': ' + n.getAttribute(a))
  }
  return out.map((x) => x.replace(/\d{1,2}:\d{2}/g, '[time]')) // a note's time: the minute may change between the two looks
}
const open = async ([command, sel]) => {
  await t.js(`void (${command})`)
  await t.soon(texts, (v) => v?.length > 0, sel)
  return t.still(texts, sel)
}
await t.run(() => void SET.set('uiLang', 'en'))
const faults = {}
for (const [name, window_] of Object.entries(WINDOWS)) {
  await t.run(() => void SET.set('uiLang', 'en'))
  await t.reload()
  const english = await open(window_)
  await t.run(() => void SET.set('uiLang', 'de'))
  const changed = await t.soon(texts, (v) => JSON.stringify(v) !== JSON.stringify(english), window_[1])
  const live = changed && (await t.still(texts, window_[1]))
  await t.reload()
  const german = new Set(await open(window_))
  if (!english || !german.size) faults[name] = 'not opened'
  else if (JSON.stringify(live) === JSON.stringify(english)) faults[name] = 'still in English'
  else if (english.every((x) => german.has(x))) faults[name] = 'the same in both languages'
  else if (live.some((x) => !german.has(x))) faults[name] = live.filter((x) => !german.has(x)).slice(0, 8)
}
check(
  'lang',
  'ten open windows show after a change what they show when they are opened in that language (the texts that differ)',
  [Object.keys(WINDOWS).length, faults],
  [10, {}]
)
done()
