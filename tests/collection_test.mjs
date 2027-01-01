// collection_test.mjs - a reading file of many pages (collection/build_collection.py): a small collected course with two modules, two pages, two videos with
// their transcripts and two items without text. What only such a page has: the contents from materials.json, a transcript cut at the same sentences in every
// language, the language of one text and of all, Find across the texts, and items without text. Usage: node collection_test.mjs <repo>   -> page_test.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { check, done, FOLDER, openPage, python, READER } from './page_test.mjs'

const COURSE = join(FOLDER, 'course')
const write = (file, text) => {
  mkdirSync(dirname(join(COURSE, file)), { recursive: true })
  writeFileSync(join(COURSE, file), typeof text === 'string' ? text : JSON.stringify(text))
}
const item = (module, lesson, title, file) => ({ module, lesson, title, type: file?.startsWith('t') ? 'lecture' : 'supplement', status: file ? 'ok' : 'locked', file })
write('materials.json', {
  title: 'Baking',
  lang: 'en',
  modules: { 1: 'Bread', 2: 'Cake' },
  items: [
    item(1, 'The start', 'The oven', 'pages/oven.md'),
    item(1, 'The start', 'First test'),
    item(1, 'The dough', 'A visit', 'transcripts/visit.md'),
    item(2, 'The cream', 'Sugar', 'pages/sugar.md'),
    item(2, 'The cream', 'Second test'),
    item(2, 'The cream', 'Farewell', 'transcripts/farewell.md')
  ]
})
const filler = (word, n = 12) => Array.from({ length: n }, (_, i) => `${word} ${i + 1}.`).join(' ')
write('pages/oven.md', `# The oven\n\n## Heat\n\nThe oven is warm. ${filler('We wait')}\n\nThen we bake.\n`)
write('pages/sugar.md', `# Sugar\n\n## Sweet\n\nSugar is white. ${filler('We stir')}\n`)
// the transcripts have no paragraphs; the agent's translation decides where they are cut, and "Dr.", "am 16. Mai" end no sentence
write('transcripts/visit.md', `# A visit\n\nDr. Bell comes on Monday. He tastes the bread. He likes it. ${filler('He eats')}\n`)
write('transcripts/translated/de/visit.md', `# A visit\n\nDr. Bell kommt am 16. Mai. Er probiert das Brot.\n\nEs schmeckt ihm. ${filler('Er isst Stück')}\n`)
write('transcripts/translated/tr/visit.md', `# A visit\n\nDr. Bell 16 Mayıs’ta gelir. Ekmeğin tadına bakar.\n\nBeğenir. ${filler('Dilim yer')}\n`)
write('transcripts/farewell.md', `# Farewell\n\nWe say goodbye. ${filler('We wave')}\n`)
write('transcripts/translated/de/farewell.md', `# Farewell\n\nWir verabschieden uns. ${filler('Wir winken')}\n`)
write('transcripts/translated/tr/farewell.md', `# Farewell\n\nVedalaşıyoruz. ${filler('El sallıyoruz')}\n`)
write('transcripts/tr/farewell.md', '# Farewell\n\nHoşça kalın diyoruz.\n') // the site's own subtitles

const tool = join(READER, 'collection/build_collection.py')
const build = (...args) => python('-B', tool, COURSE, ...args)
build('--export')
const blocks = (page) => JSON.parse(readFileSync(join(COURSE, `pages/blocks/${page}.json`), 'utf8'))
const translate = (page, lang, texts, source = blocks(page).source) => write(`pages/${lang}/${page}.json`, { source, blocks: texts })
translate('oven', 'de', ['Hitze', `Der Ofen ist warm. ${filler('Wir warten')}`, 'Dann backen wir.'])
translate('oven', 'tr', ['Isı', `Fırın sıcak. ${filler('Bekliyoruz')}`, 'Sonra pişiriyoruz.'])
translate('sugar', 'de', ['Süß', `Zucker ist weiß. ${filler('Wir rühren')}`])
translate('sugar', 'tr', ['Tatlı', 'Şeker beyazdır.'], 'another text') // the English page was changed after this translation
const old = build('--check')
check('stale', 'a translation of an earlier text is named and ends the check with an error', [old.status, /translation_stale=1\b/.test(old.stdout)], [1, true])
build('--out-dir', FOLDER, '--name', 'baking')
const t = await openPage({ file: join(FOLDER, 'baking.html') })
await t.run(() => {
  // the second language off: each text shows one
  TL.set({ second: null })
  window.text = (title) => [...document.querySelectorAll('main article')].find((a) => a.querySelector('h3').textContent.includes(title))
  window.shown = () => [...document.querySelectorAll('main article:not(.empty)')].map((a) => a.querySelector('[data-tl=main]').dataset.v)
  // the rows of Contents; the links to the next and the previous text are a nav too
  window.rows = () => [...document.querySelectorAll('nav:not([data-rv]) a')]
  window.words = (e) => e.textContent.replace(/\s+/g, ' ').trim()
  // the text's heading just above the reading line, a third of the way down
  window.read = (title) => {
    const top = document.querySelector('header').getBoundingClientRect().bottom
    scrollBy(0, text(title).querySelector('h3').getBoundingClientRect().top - (top + (innerHeight - top) / 3 - 8))
  }
})
// -- what the builder made of the course
const made = await t.run(() => ({
  tabs: [...document.querySelectorAll('main article')].map((a) => [...a.querySelectorAll('.tl-m button')].map((b) => b.dataset.l).join()),
  contents: rows().map(words).filter((x) => !/^(Sticky Notes|Scratchpad)$/.test(x)),
  headings: [...document.querySelectorAll('main h1,main h2.lesson')].map(words),
  cut: [...text('A visit').querySelectorAll('.v')].map((v) => [...v.querySelectorAll('p[data-p]')].map((p) => words(p).split(' ').slice(0, 2).join(' ')))
}))
const TABS = ['en,de,tr', '', 'en,de,tr', 'en,de', '', 'en,de,tr,tr-sub']
check('tabs', 'every text has the languages it has: none of an earlier text, the subtitles of the site as one more', made.tabs, TABS)
const CONTENTS = ['Bread', 'Reading The oven', 'Video A visit', 'Cake', 'Reading Sugar', 'Video Farewell']
check('contents', 'the contents list the modules and the texts in the order of materials.json, no item without text', made.contents, CONTENTS)
check('headings', 'modules and lessons are headings on the page', made.headings, ['Bread', 'The start', 'The dough', 'Cake', 'The cream'])
check('cut', 'a transcript is cut at the same sentence in every language', made.cut, [['Dr. Bell', 'He likes'], ['Dr. Bell', 'Es schmeckt'], ['Dr. Bell', 'Beğenir. Dilim']])

// -- the language: its number changes every text that has it, and the line being read stays where it is
const headingAt = () => Math.round(text('A visit').querySelector('h3').getBoundingClientRect().top)
const number = async (l) => t.key(await t.run((l) => String(TL.languages().indexOf(l) + 1), l))
await t.run(() => read('A visit'))
const place = await t.still(headingAt)
await number('tr')
const moved = Math.abs((await t.still(headingAt)) - place)
check('language', 'the number of Turkish shows it in every text that has it', await t.run(() => shown()), ['tr', 'tr', 'en', 'tr'])
check('place', 'the text at the reading line stays there, although the one above it is shorter or longer now', moved, (px) => px <= 3)
await number('en')

// a click in the contents, then on a tab of that text
const press = async (find, ...values) => {
  await t.run((find, values) => void new Function('return ' + find)()(...values).scrollIntoView({ block: 'center' }), String(find), values)
  const at = await t.still((find, values) => {
    const r = new Function('return ' + find)()(...values).getBoundingClientRect()
    return [r.x + r.width / 2, r.y + r.height / 2]
  }, String(find), values)
  await t.press(...at)
  await t.frames()
}
if (await t.run(() => !rows()[0].checkVisibility())) await t.key('c')
await press(() => rows().find((a) => a.textContent.includes('Farewell')))
await t.still(() => scrollY)
const inView = await t.run(() => {
  const h = text('Farewell').querySelector('h3').getBoundingClientRect()
  return h.top >= document.querySelector('header').getBoundingClientRect().bottom && h.bottom < innerHeight
})
check('jump', 'a click in the contents brings the text, its heading below the top bar', inView, true)
await press(() => text('Farewell').querySelector('.tl-m button[data-l="tr-sub"]'))
const subtitles = await t.run(() => [shown(), words(text('Farewell').querySelector('[data-tl=main] p'))])
check('subtitles', 'a click on a tab changes this text only', subtitles, [['en', 'en', 'en', 'tr-sub'], 'Hoşça kalın diyoruz.'])
await number('de')
await number('en')
check('together again', 'a language chosen for all changes this text too', await t.run(() => shown()), ['en', 'en', 'en', 'en'])

// -- Find: the language shown, in every text
const type = async (word) => {
  await t.run(() => {
    FIND.close()
    document.activeElement.blur()
  })
  await t.key('/')
  await t.when(() => FIND.isOpen() && document.activeElement.matches('[role=search] input'))
  for (const k of word) await t.key(k)
  await t.when((word) => FIND.query() === word, word)
}
// each place found, one after another: the title of its text, the language, the words marked, and whether it is on the screen
const found = async (n) => {
  const all = []
  await t.soon(() => FIND.hits(), n)
  for (let i = 0; i < (await t.run(() => FIND.hits())); i++) {
    if (i) await t.key('Enter')
    await t.still(() => scrollY)
    all.push(
      await t.run(() => {
        const r = FIND.currentRange()
        const e = r.startContainer.parentElement
        const b = r.getBoundingClientRect()
        const seen = b.height > 0 && b.top >= document.querySelector('header').getBoundingClientRect().bottom && b.bottom <= innerHeight
        const title = words(e.closest('article')?.querySelector('h3') || e).replace(/^(Reading|Video) /, '')
        return [title, e.closest('.v')?.dataset.v || '', r.toString(), seen]
      })
    )
  }
  return all
}
await type('ted')
check('typing', 'letters typed into Find are no shortcuts: every text keeps its language', await t.run(() => [FIND.query(), shown()]), ['ted', ['en', 'en', 'en', 'en']])
await type('brot')
check('other language', 'a word of a language that is not shown is not found', [await found(0), await t.run(() => FIND.hits())], [[], 0])
await type('bread')
check('find', 'a word is found where it stands, in the heading of a module and in a text', await found(2), [['Bread', '', 'Bread', true], ['A visit', 'en', 'bread', true]])
await t.run(() => {
  FIND.close()
  document.activeElement.blur()
})
await number('de')
await type('brot')
check('find German', 'the same with another language shown, capitals do not matter', await found(1), [['A visit', 'de', 'Brot', true]])
await type('ist w')
const both = (await found(2)).sort() // the first is the one after the place being read
check('every text', 'Enter goes on to the next text with the words', both, [['Sugar', 'de', 'ist w', true], ['The oven', 'de', 'ist w', true]])

// -- items without text
const empties = () => {
  const name = words(more('empty')) // the command in ⋯ More
  MORE.close()
  return [[...document.querySelectorAll('article.empty')].filter((a) => a.checkVisibility()).length, name]
}
await t.run(() => FIND.close())
const before = await t.run(empties)
await t.run(() => more('empty').click())
const hidden = await t.run(empties)
await type('brot')
await found(1)
await t.run(() => FIND.close())
const after = await t.run(empties)
check('empty', 'Hide Empty Items hides the items without text, and a search does not bring them back', [before, hidden, after], [[2, 'Hide Empty Items'], [0, 'Show Empty Items'], [0, 'Show Empty Items']])
await t.run(() => {
  document.activeElement.blur()
  text('The oven').scrollIntoView({ block: 'start' })
})
const at = () => {
  const line = document.querySelector('header').offsetHeight - 12
  const far = (a) => Math.abs(a.getBoundingClientRect().top - line)
  return words([...document.querySelectorAll('main article')].filter((a) => a.checkVisibility()).sort((a, b) => far(a) - far(b))[0].querySelector('h3'))
}
const way = []
for (const k of ['n', 'n', 'p']) {
  await t.key(k)
  await t.still(() => scrollY)
  way.push(await t.run(at))
}
check('next', 'N and P go from text to text past the hidden items', way, ['Video A visit', 'Reading Sugar', 'Video A visit'])
await t.run(() => more('empty').click())
check('shown again', 'Show Empty Items brings them back', await t.run(empties), [2, 'Hide Empty Items'])
done()
