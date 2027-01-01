// print_range_test.mjs - a range in print (This Text, Selected Texts, All Texts) as the PDF's own text shows it (pdftotext): the chosen texts are there in each
// language shown, once, and no paragraph of the others, though the last text carries the word lists; in every layout, with and without the lists.
// Usage: node print_range_test.mjs <repo>   -> page_test.mjs
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { FOLDER, check, done, makePage, openPage } from './page_test.mjs'

// three texts; a word of its own finds each of their paragraphs in a PDF (the mock translation carries the original's words)
const source =
  '# Erster\n\nHeute lernen wir Alphawort und eine schwierige Sprache.\n\n# Zweiter\n\nWir spielen gemeinsam Betawort im Garten.\n\n# Dritter\n\nDie Arbeit mit Gammawort kommt danach.\n\nDie Frage nach Deltawort ist schwierig.\n'
const WORDS_OF = ['Alphawort', 'Betawort', 'Gammawort', 'Deltawort']
const TEXT = [
  [1, 0, 0, 0],
  [0, 1, 0, 0],
  [0, 0, 1, 1]
]
const both = makePage({ source, name: 'two.md', langs: 'tr', words: true })
const single = makePage({ source, name: 'one.md', langs: 'de', words: true }) // the source only
const t = await openPage({ file: both, width: 1280, height: 900 })
let printed = 0
const pdfText = async () => {
  const file = join(FOLDER, `range${++printed}.pdf`)
  writeFileSync(file, Buffer.from((await t.cdp('Page.printToPDF', { printBackground: true })).result.data, 'base64'))
  return spawnSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' }).stdout || ''
}
const wrong = []
for (const [page, two, layouts] of [
  [both, true, ['side', 'paragraph', 'sentence']],
  [both, false, ['paragraph']],
  [single, false, ['paragraph']]
]) {
  await t.go(page)
  await t.run((two) => {
    SET.set('uiLang', 'en')
    document.querySelector('.wm-tip button')?.click()
    if (LANGS.length > 1 && two !== !!SET.get('two')) SET.set('two', two)
  }, two)
  const ids = await t.run(() => TEXTS.map((a) => a.id))
  const ranges = { this: 'this', first: [ids[0]], last: [ids[2]], two: [ids[0], ids[1]], all: 'all' }
  for (const layout of layouts)
    for (const lists of [true, false])
      for (const [name, range] of Object.entries(ranges)) {
        const choose = (layout, lists, range) => {
          if (LANGS.length > 1) SET.set('layout', layout)
          PRN.parts().forEach((p) => p.id.startsWith('words') && PRN.set(p.id, lists))
          PRN.setRange(range)
        }
        await t.run(choose, layout, lists, range)
        await t.frames()
        const here = await t.run(() => TEXTS.indexOf(textNow()))
        const wanted = { this: TEXT[here], first: TEXT[0], last: TEXT[2], two: [1, 1, 0, 0], all: [1, 1, 1, 1] }[name]
        const text = await pdfText()
        const found = WORDS_OF.map((w) => text.split(w).length - 1)
        const languages = two ? 2 : 1
        if (found.some((n, i) => (wanted[i] ? n < languages : n > 0)))
          wrong.push([page === both ? 'two' : 'one', languages + ' shown', layout, lists ? 'with lists' : 'no lists', name, found.join()].join(' '))
      }
}
check(
  'range',
  'every range has its own texts in the PDF and no other (PDFs printed, the wrong ones with how often each text’s word stands in them)',
  [printed, wrong],
  [50, []]
)
done()
