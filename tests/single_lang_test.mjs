// single_lang_test.mjs - a reading file with one language only: no error, what asks for a second language is harmless, colours, reading aloud (with a stand-in
// for the browser's voice), text size, Find, ⚑, no horizontal overflow, text in the PDF.
// Usage: [PAGE=<file with one language>] [SIZE=414,900] node single_lang_test.mjs <repo>   -> page_test.mjs
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { FOLDER, HEIGHT, WIDTH, check, done, errors, makePage, openPage } from './page_test.mjs'

const source =
  'Heute lernen wir eine neue Sprache. Das braucht vor allem Geduld.\n\nWir spielen gemeinsam im Garten.\n\nDie Kinder malen Bilder. Sie zeigen sie den Eltern.\n'
const t = await openPage({ file: process.env.PAGE || makePage({ source, langs: '' }), width: WIDTH, height: HEIGHT, switches: ['--incognito'] })
await t.run(() => localStorage.clear())
await t.reload()

const state = () => {
  const count = (sel) => document.querySelectorAll(sel).length
  return {
    langs: LANGS,
    shown: TL.get().main,
    source: document.documentElement.lang,
    'texts, shown ones': [count('article'), count('article [data-tl=main]')],
    'second language': [TL.get().second || '', !!document.querySelector('.tl-bar'), count('[data-tl=second]'), count('.tl-sub,.tl-under')],
    words: (document.querySelector('main').innerText.match(/\w{2,}/g) || []).length
  }
}
const first = await t.run(state)
const NO_SECOND = JSON.stringify(['', false, 0, 0])
const whole = (v) => {
  const [texts, shown] = v['texts, shown ones']
  return v.langs.length === 1 && v.shown === v.source && texts > 0 && shown === texts && v.words > 10 && JSON.stringify(v['second language']) === NO_SECOND
}
check('page', 'the page has one language and every text is shown', first, whole)
check('no errors on load', 'no error while the page starts', errors.slice(), [])

// V and X are the second language's keys, 1 to 3 and the letters choose a language (S and A are the sticky note's and Ask AI's: left out)
for (const k of ['v', 'x', '2', '3', 't', 'd', 'e', 'i', 'l', '1']) await t.key(k)
await t.run(() => byId('two').click())
for (const layout of ['sentence', 'paragraph', 'side']) {
  await t.run((layout) => void TL.set({ layout }), layout)
  await t.frames()
}
const after = [await t.run(state), await t.run(() => !!document.querySelector('dialog[open]')), errors.length]
check('second-language keys', 'the keys and the switch of a second language change nothing and open nothing', after, [
  { ...first, langs: first.langs },
  false,
  0
])

const colors = await t.run(() => {
  const ground = (sel) => {
    const e = document.querySelector(sel)
    return e && getComputedStyle(e).backgroundColor
  }
  setCol('s')
  const sentence = ground('main [data-tl=main] .s')
  setCol('p')
  const paragraph = ground('main [data-tl=main] p[data-p]')
  setCol('')
  // a paragraph of one sentence is not split: sentence colours need one with more
  const several = [...document.querySelectorAll('main [data-tl=main] p[data-p]')].some((p) => PC.sentences.cut(p.innerText, TL.get().main).length >= 2)
  return { several, sentence, paragraph }
})
const colored = (c) => !!c && c !== 'rgba(0, 0, 0, 0)'
check('colours', 'sentences and paragraphs get their colours', colors, (v) => (!v.several || colored(v.sentence)) && colored(v.paragraph))

// reading aloud: the browser's voice is a stand-in that keeps what it is given; finish() ends the sentence it is at
const Escape = () => t.key('Escape')
const spoken = () => [SPOKEN.length, SPOKEN.at(-1)?.text]
const two = await t.run(() => {
  window.SPOKEN = []
  speechSynthesis.speak = (u) => {
    SPOKEN.push(u)
    setTimeout(() => u.onstart?.({}))
  }
  speechSynthesis.cancel = () => {}
  SET.set('readAloud', true)
  SET.set('continuous', true)
  // the first two sentences in the order of the text (in one paragraph or two); a paragraph of one sentence is read as it is
  const sentences = [...document.querySelectorAll('main [data-tl=main] p[data-p], main [data-tl=main] li[data-p]')].flatMap((p) => (sp(p).length ? sp(p) : [p]))
  sentences[0].scrollIntoView({ block: 'center' })
  sentences[0].click() // it reads after the time of a double-click
  return sentences.slice(0, 2).map(cleanText)
})
const aloud = [await t.soon(spoken, [1, two[0]]), await t.run((lang) => SPOKEN[0]?.lang.startsWith(lang), first.shown)]
await t.run(() => void SPOKEN.at(-1)?.onend?.({}))
aloud.push(await t.soon(spoken, [2, two[1]]))
await Escape()
aloud.push(await t.soon(() => RA.state().status, 'idle'))
await t.run(() => void SET.set('readAloud', false))
check('read aloud', 'a click reads the sentence in the page’s language, then the next one; Esc stops', aloud, [[1, two[0]], true, [2, two[1]], 'idle'])

const textSize = () => parseFloat(getComputedStyle(document.querySelector('main [data-tl=main] p[data-p]')).fontSize)
const size = [await t.run(textSize)]
await t.run(() => void fontStep(1))
size.push(await t.soon(textSize, (v) => v > size[0]))
await t.run(() => void fontStep(-1))
check('text size', 'A+ makes the text larger', size, ([before, now]) => now > before)
const word = await t.run(() => document.querySelector('main [data-tl=main] p[data-p]').innerText.match(/\p{L}{5,}/u)[0])
await t.run((word) => void FIND.search(word), word)
const found = await t.soon(
  () => [FIND.isOpen(), FIND.hits(), document.querySelector('.fnd-bar [role=status]')?.textContent],
  ([open, n]) => open && n > 0
)
await t.run(() => void FIND.close())
check('search', `Find finds a word of the text (“${word}”)`, found, ([open, n]) => open && n > 0)

// the paragraph is chosen by marking it (on a short page the line being read can fall on a heading)
const mark = () => {
  const p = document.querySelector('main [data-tl=main] p[data-p]')
  p.scrollIntoView({ block: 'center' })
  getSelection().selectAllChildren(p)
}
const flagged = () => [document.querySelectorAll('.tc-mark').length, (correctionsText().match(/ \(source\): /g) || []).length]
await t.run(mark)
await t.key('f')
const flag = [await t.soon(flagged, [1, 1])]
await t.run(mark)
await t.key('f')
flag.push((await t.soon(flagged, ([n]) => n === 0))[0])
await t.run(() => getSelection().removeAllRanges())
check('flag', 'F flags the paragraph, the list to copy has its source line, F again takes the flag off', flag, [[1, 1], 0])

const width = await t.run(() => [document.documentElement.scrollWidth, innerWidth])
check('no horizontal overflow', 'the page is not wider than the window', width, ([page, screen]) => page <= screen)
const file = join(FOLDER, 'page.pdf')
const pdf = await t.cdp('Page.printToPDF', { printBackground: true, paperWidth: 8.27, paperHeight: 11.69 })
writeFileSync(file, Buffer.from(pdf.result?.data || '', 'base64'))
const inPdf = (spawnSync('pdftotext', [file, '-'], { encoding: 'utf8' }).stdout.match(/\p{L}{2,}/gu) || []).length
check('print to PDF', 'the PDF has the text (words in it, on the page)', [inPdf, first.words], ([paper, page]) => paper >= Math.min(20, page * 0.5))
done()
